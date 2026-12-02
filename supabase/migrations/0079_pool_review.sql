-- Pool review from the region map (docs/SPEC.md section 53).
-- 1. A pool added by hand is the tagger's assertion that there is a pool: when the worker finds it, it records the tagger's
--    label 'pool' on its validation item (the tagger can change it). The worker may insert those labels only.
-- 2. "Find more pools like these" takes the suburbs chosen on the region map (none: the whole region): the job's params carry
--    them, the re-scan is limited to their tiles, and the new candidates it finds are flagged for review (grp 'retune').
grant insert (item_id, user_id, label) on public.validation_labels to worker;
create policy "worker adds taggers' labels" on public.validation_labels for insert to worker with check (label = 'pool');

drop function if exists public.retune_pools(text);
create or replace function public.retune_pools(p_region text, p_suburbs int[] default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare n int; subs int[] := nullif(p_suburbs, '{}');
begin
  if not public.has_role('editor') then raise exception 'editors only'; end if;
  if subs is not null and exists (select 1 from unnest(subs) s where not exists (select 1 from suburbs su where su.linz_id = s and su.region_id = p_region)) then
    raise exception 'a chosen suburb is not in this region'; end if;
  select count(distinct v.candidate_id) into n from validation_items v join validation_labels l on l.item_id = v.id
    where v.region_id = p_region and v.task = 'pool' and l.label = 'pool';
  if n < 5 then raise exception 'validate at least 5 pools in this region first (% so far)', n; end if;
  if exists (select 1 from jobs where region_id = p_region and status in ('queued', 'scheduled', 'running', 'paused_quota')
             and coalesce(params -> 'steps', '[]'::jsonb) ? 'pool_retune') then raise exception 'already queued for this region'; end if;
  insert into jobs (type, region_id, params, status)
    values ('pool_retune', p_region, jsonb_build_object('steps', jsonb_build_array('pool_retune', 'imagery', 'model', 'retune_review', 'publish'),
                                                        'suburbs', to_jsonb(subs)), 'queued');
  return jsonb_build_object('verified_pools', n, 'suburbs', coalesce(array_length(subs, 1), 0));
end $$;
revoke execute on function public.retune_pools(text, int[]) from public, anon;
grant execute on function public.retune_pools(text, int[]) to authenticated;

-- progress of the region's pool jobs (re-search, added pools) for the region map's progress bar (labellers and above; the
-- latest unfinished or just finished job of each kind, its current step and progress; no log text)
create or replace function public.region_pool_jobs(p_region text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.id), '[]'::jsonb) from (
    select distinct on (j.type) j.id, j.type, j.status, j.created_at, j.finished_at, j.params -> 'steps' steps,
           r.step, r.status run_status, r.progress, left(r.detail, 160) detail, r.updated_at
    from jobs j left join lateral (select step, status, progress, detail, updated_at from job_runs where job_id = j.id order by id desc limit 1) r on true
    where public.has_role('labeller') and j.region_id = p_region and j.type in ('pool_retune', 'pool_tags')
      and (j.status in ('queued', 'scheduled', 'running', 'paused_quota') or j.finished_at > now() - interval '10 minutes')
    order by j.type, j.id desc) x
$$;
revoke execute on function public.region_pool_jobs(text) from public, anon;
grant execute on function public.region_pool_jobs(text) to authenticated;
notify pgrst, 'reload schema';
