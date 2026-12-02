-- Pools added by hand (docs/SPEC.md section 51). A labeller clicks "Add pool" on the region map and then the spot: the point is
-- saved as a pool tag and a job (pool_tags -> model -> publish) re-analyses the imagery around it: first with the capture's rules,
-- then with rules tuned to the region's verified pools, then with loose rules. A water body found there becomes a pool candidate
-- (a new one, or the existing one it matches) and a validation item (grp 'tag': trains the learned check, kept out of its
-- held-back test); the tagger then verifies it in the item pane. "Find more pools like these" (editors) re-scans the region for
-- pools only, with rules tuned to its verified pools (pool_retune -> imagery -> model -> publish).
create table if not exists public.pool_tags (
  id bigserial primary key, region_id text not null references public.regions on delete cascade,
  x double precision not null, y double precision not null,                   -- NZTM 2000 (EPSG:2193)
  status text not null default 'queued' check (status in ('queued', 'found', 'matched', 'not_found', 'no_imagery')),
  candidate_id bigint references public.pool_candidates on delete set null, note text,
  created_by uuid default auth.uid() references auth.users on delete set null, created_at timestamptz default now(), processed_at timestamptz);
create index if not exists pool_tags_region on public.pool_tags (region_id, status);
alter table public.pool_tags enable row level security;
create policy "labellers read" on public.pool_tags for select to authenticated using (public.has_role('labeller'));
create policy "worker rw" on public.pool_tags for all to worker using (true) with check (true);
grant select on public.pool_tags to authenticated;
grant select, update on public.pool_tags to worker;
-- tiles re-scanned for pools only (section tallies kept as they are; candidates near an existing one are skipped)
alter table public.imagery_tiles add column if not exists pools_only boolean not null default false;
-- detection rules tuned to the region's verified pools (pool_retune); merged over the capture's rules when the region is analysed
alter table public.regions add column if not exists pool_calibration jsonb;

-- tag a pool at (x, y) and queue its re-analysis (labellers and above). One unfinished pool_tags job per region at a time.
create or replace function public.tag_pool(p_region text, p_x double precision, p_y double precision) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare tid bigint; pt geometry := st_setsrid(st_makepoint(p_x, p_y), 2193); queued boolean := false;
begin
  if not public.has_role('labeller') then raise exception 'labellers only'; end if;
  if not exists (select 1 from regions where id = p_region) then raise exception 'unknown region %', p_region; end if;
  if not exists (select 1 from imagery_tiles t where t.region_id = p_region and t.geom && pt and st_intersects(t.geom, pt)) then
    raise exception 'no imagery tile here: request the region''s imagery first'; end if;
  if (select count(*) from pool_tags where created_by = auth.uid() and created_at > now() - interval '1 hour') >= 200 then
    raise exception 'at most 200 pools tagged an hour'; end if;
  if exists (select 1 from pool_tags where region_id = p_region and status = 'queued' and abs(x - p_x) < 2 and abs(y - p_y) < 2) then
    raise exception 'already tagged here: waiting for analysis'; end if;
  insert into pool_tags (region_id, x, y) values (p_region, p_x, p_y) returning id into tid;
  -- a job that hasn't started its pool_tags step yet picks this tag up; otherwise (none, or it is past that step) a new one is queued
  if not exists (select 1 from jobs j where j.region_id = p_region and j.status in ('queued', 'scheduled', 'running', 'paused_quota')
                 and coalesce(j.params -> 'steps', '[]'::jsonb) ? 'pool_tags'
                 and not exists (select 1 from job_runs r where r.job_id = j.id and r.step = 'pool_tags')) then
    insert into jobs (type, region_id, params, status) values ('pool_tags', p_region, '{"steps": ["pool_tags", "model", "publish"]}'::jsonb, 'queued');
    queued := true;
  end if;
  return jsonb_build_object('id', tid, 'job_queued', queued);
end $$;

-- the region's tags (labellers): where, status, and the candidate found
create or replace function public.region_pool_tags(p_region text) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'x', round(t.x::numeric, 2), 'y', round(t.y::numeric, 2), 'status', t.status, 'note', t.note,
           'candidate_id', t.candidate_id, 'area', round(p.area_m2::numeric, 1), 'mine', t.created_by = auth.uid(), 'created_at', t.created_at,
           'verified', exists (select 1 from validation_items v join validation_labels l on l.item_id = v.id where v.candidate_id = t.candidate_id))
         order by t.id), '[]'::jsonb)
  from pool_tags t left join pool_candidates p on p.id = t.candidate_id where t.region_id = p_region
$$;

-- remove a tag (its author, or editors); the candidate it found stays (it is labelled like any other)
create or replace function public.delete_pool_tag(p_id bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from pool_tags where id = p_id and (created_by = auth.uid() or public.has_role('editor'));
end $$;

-- "Find more pools like these" (editors): needs 5 or more pools verified in the region
create or replace function public.retune_pools(p_region text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if not public.has_role('editor') then raise exception 'editors only'; end if;
  select count(distinct v.candidate_id) into n from validation_items v join validation_labels l on l.item_id = v.id
    where v.region_id = p_region and v.task = 'pool' and l.label = 'pool';
  if n < 5 then raise exception 'verify at least 5 pools in this region first (% so far)', n; end if;
  if exists (select 1 from jobs where region_id = p_region and status in ('queued', 'scheduled', 'running', 'paused_quota')
             and coalesce(params -> 'steps', '[]'::jsonb) ? 'pool_retune') then raise exception 'already queued for this region'; end if;
  insert into jobs (type, region_id, params, status) values ('pool_retune', p_region, '{"steps": ["pool_retune", "imagery", "model", "publish"]}'::jsonb, 'queued');
  return jsonb_build_object('verified_pools', n);
end $$;

revoke execute on function public.tag_pool(text, double precision, double precision) from public, anon;
revoke execute on function public.region_pool_tags(text) from public, anon;
revoke execute on function public.delete_pool_tag(bigint) from public, anon;
revoke execute on function public.retune_pools(text) from public, anon;
grant execute on function public.tag_pool(text, double precision, double precision) to authenticated;
grant execute on function public.region_pool_tags(text) to authenticated;
grant execute on function public.delete_pool_tag(bigint) to authenticated;
grant execute on function public.retune_pools(text) to authenticated;
notify pgrst, 'reload schema';
