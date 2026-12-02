-- Validated pools count (docs/SPEC.md section 56). A candidate's verdict is now: the people who validated it (majority of their
-- labels: labellers, map labels, added pools, blind review), else the learned check where it applies, else the fixed rules.
-- pool_candidates.human_pool holds the people's verdict (null: no labels or a tie) and is kept current by triggers on the label
-- tables, so a validation shows on the map at once and in the published counts at the next publish. Every function that
-- decided "is it a pool" with coalesce(model_pool, tool_pool) now uses coalesce(human_pool, model_pool, tool_pool).
alter table public.pool_candidates add column if not exists human_pool boolean;

create or replace function public.refresh_human_pool(p_candidate bigint) returns void
language sql volatile security definer set search_path = public as $$
  update pool_candidates p set human_pool = (
    select case when sum(v) > 0 then true when sum(v) < 0 then false end
    from (select case when l.label = 'pool' then 1 when l.label in ('not_pool', 'water') then -1 else 0 end v
          from validation_items i join (select item_id, label from validation_labels
                                        union all select c.item_id, r.label from review_chips c join review_labels r on r.token = c.token) l on l.item_id = i.id
          where i.task = 'pool' and i.candidate_id = p_candidate) x)
  where p.id = p_candidate;
$$;
revoke execute on function public.refresh_human_pool(bigint) from public, anon, authenticated;

create or replace function public.trg_human_pool_labels() returns trigger
language plpgsql security definer set search_path = public as $$
declare c bigint;
begin
  select i.candidate_id into c from validation_items i where i.id = coalesce(new.item_id, old.item_id) and i.task = 'pool';
  if c is not null then perform public.refresh_human_pool(c); end if;
  if tg_op = 'UPDATE' and old.item_id is distinct from new.item_id then
    select i.candidate_id into c from validation_items i where i.id = old.item_id and i.task = 'pool';
    if c is not null then perform public.refresh_human_pool(c); end if;
  end if;
  return null;
end $$;
create or replace function public.trg_human_pool_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare c bigint;
begin
  select i.candidate_id into c from review_chips rc join validation_items i on i.id = rc.item_id
    where rc.token = coalesce(new.token, old.token) and i.task = 'pool';
  if c is not null then perform public.refresh_human_pool(c); end if;
  return null;
end $$;
revoke execute on function public.trg_human_pool_labels() from public, anon, authenticated;
revoke execute on function public.trg_human_pool_review() from public, anon, authenticated;
drop trigger if exists human_pool_labels on public.validation_labels;
create trigger human_pool_labels after insert or update or delete on public.validation_labels for each row execute function public.trg_human_pool_labels();
drop trigger if exists human_pool_review on public.review_labels;
create trigger human_pool_review after insert or update or delete on public.review_labels for each row execute function public.trg_human_pool_review();

-- existing labels
update public.pool_candidates p set human_pool = x.h
  from (select i.candidate_id id, case when sum(v) > 0 then true when sum(v) < 0 then false end h
        from validation_items i join (select item_id, case when label = 'pool' then 1 when label in ('not_pool', 'water') then -1 else 0 end v from validation_labels
                                      union all select c.item_id, case when r.label = 'pool' then 1 when r.label in ('not_pool', 'water') then -1 else 0 end
                                      from review_chips c join review_labels r on r.token = c.token) l on l.item_id = i.id
        where i.task = 'pool' and i.candidate_id is not null group by 1) x
  where x.id = p.id;

create or replace function public.household_rows(p_region text, p_after integer default null, p_limit integer default 1000)
returns table (parcel_id integer, suburb_id integer, sa2_code text, parcel_intent text, polygon_m2 numeric, n_titles integer,
               x numeric, y numeric, lon numeric, lat numeric, perimeter_m numeric, compactness numeric,
               capture_id text, roof_m2 numeric, unbuilt_m2 numeric, garden_m2 numeric, valid_m2 numeric, pools integer, pool_m2 numeric)
language sql stable security invoker set search_path = public, extensions as $$
  select s.parcel_id, s.suburb_id, s.sa2_code, s.parcel_intent, s.polygon_m2, coalesce(s.n_titles, 1),
         round(st_x(c.p)::numeric, 1), round(st_y(c.p)::numeric, 1),
         round(st_x(st_transform(c.p, 4326))::numeric, 6), round(st_y(st_transform(c.p, 4326))::numeric, 6),
         round(st_perimeter(s.geom)::numeric, 1),
         round((4 * pi() * st_area(s.geom) / nullif(st_perimeter(s.geom) ^ 2, 0))::numeric, 3),
         si.capture_id, si.building_m2, si.unbuilt_m2, si.veg_m2, si.valid_m2, pc.n, pc.m2
  from sections s
  cross join lateral (select st_pointonsurface(s.geom) p) c
  left join lateral (select x.capture_id, x.building_m2, x.unbuilt_m2, x.veg_m2, x.valid_m2 from section_imagery x
                     where x.section_id = s.parcel_id order by x.valid_m2 desc nulls last limit 1) si on true
  left join lateral (select count(*)::int n, round(sum(p.area_m2), 1) m2 from pool_candidates p
                     where p.section_id = s.parcel_id and coalesce(p.human_pool, p.model_pool, p.tool_pool)) pc on si.capture_id is not null
  where s.region_id = p_region and (p_after is null or s.parcel_id > p_after)
  order by s.parcel_id limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
$$;

create or replace function public.map_presence(p_region text, p_step float) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  with g as (select greatest(coalesce(p_step, 200), 100)::float st),
  ok as (select 1 where public.has_role('viewer') and public.region_visible(p_region)),
  sec as (select s.parcel_id, st_pointonsurface(s.geom) p,
                 (select max(si.veg_m2) from section_imagery si where si.section_id = s.parcel_id) veg
          from sections s, ok where s.region_id = p_region),
  cs as (select floor(st_x(p) / g.st)::bigint cx, floor(st_y(p) / g.st)::bigint cy, count(*) n, sum(coalesce(veg, 0)) green
         from sec, g group by 1, 2),
  cp as (select floor(st_x(pc.geom) / g.st)::bigint cx, floor(st_y(pc.geom) / g.st)::bigint cy, count(*) pools, sum(pc.area_m2) pool_m2
         from pool_candidates pc join sections s on s.parcel_id = pc.section_id, g, ok
         where coalesce(pc.human_pool, pc.model_pool, pc.tool_pool) and s.region_id = p_region group by 1, 2)
  select jsonb_build_object('step', (select st from g), 'cells', coalesce(jsonb_agg(jsonb_build_object(
           'x', (cs.cx + 0.5) * g.st, 'y', (cs.cy + 0.5) * g.st, 'n', cs.n, 'green', round(cs.green),
           'pools', coalesce(cp.pools, 0), 'pool_m2', round(coalesce(cp.pool_m2, 0)))), '[]'::jsonb))
  from cs left join cp using (cx, cy), g where cs.n >= 5;
$$;

create or replace function public.map_items(p_region text, p_x0 float, p_y0 float, p_x1 float, p_y1 float) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  with box as (select st_makeenvelope(p_x0, p_y0, p_x1, p_y1, 2193) g
               where (p_x1 - p_x0) * (p_y1 - p_y0) <= 9e6),
  pools as (select p.id, st_x(p.geom) x, st_y(p.geom) y, round(p.area_m2) area
            from pool_candidates p join sections s on s.parcel_id = p.section_id, box
            where coalesce(p.human_pool, p.model_pool, p.tool_pool) and s.region_id = p_region and p.geom && box.g limit 600),
  greens as (select s.parcel_id id, st_x(st_pointonsurface(s.geom)) x, st_y(st_pointonsurface(s.geom)) y, round(max(si.veg_m2)) veg
             from sections s join section_imagery si on si.section_id = s.parcel_id, box
             where s.region_id = p_region and s.geom && box.g and si.veg_m2 > 0 group by s.parcel_id, s.geom limit 1500),
  chips as (select v.id, v.task, v.chip_path, v.tool_verdict,
                   st_x(coalesce(c.geom, st_pointonsurface(s.geom))) x, st_y(coalesce(c.geom, st_pointonsurface(s.geom))) y
            from validation_items v left join pool_candidates c on c.id = v.candidate_id left join sections s on s.parcel_id = v.section_id, box
            where v.chip_path is not null and coalesce(c.geom, st_pointonsurface(s.geom)) && box.g limit 150)
  select jsonb_build_object('pools', coalesce((select jsonb_agg(pools) from pools), '[]'::jsonb),
                            'greens', coalesce((select jsonb_agg(greens) from greens), '[]'::jsonb),
                            'chips', coalesce((select jsonb_agg(chips) from chips), '[]'::jsonb));
$$;

create or replace function public.map_item_info(p_task text, p_id bigint) returns jsonb
language plpgsql stable security invoker set search_path = public, extensions as $$
declare r jsonb;
begin
  if p_task = 'pool' then
    select jsonb_build_object('task', 'pool', 'id', p.id, 'area_m2', round(p.area_m2, 1), 'tool_pool', p.tool_pool, 'model_pool', p.model_pool, 'human_pool', p.human_pool,
             'p_model', round(p.p_model::numeric, 3), 'capture_id', p.capture_id, 'section_id', s.parcel_id, 'section_m2', round(s.polygon_m2),
             'suburb', sb.name, 'region_id', s.region_id, 'x', st_x(p.geom), 'y', st_y(p.geom),
             'suburb_median_m2', sm.pool_area,
             'region_median_m2', (select round(percentile_cont(0.5) within group (order by q.area_m2)::numeric, 1) from pool_candidates q join sections qs on qs.parcel_id = q.section_id
                                  where qs.region_id = s.region_id and coalesce(q.human_pool, q.model_pool, q.tool_pool)),
             'region_pct', (select round(100.0 * count(*) filter (where q.area_m2 <= p.area_m2) / nullif(count(*), 0), 1) from pool_candidates q join sections qs on qs.parcel_id = q.section_id
                            where qs.region_id = s.region_id and coalesce(q.human_pool, q.model_pool, q.tool_pool)),
             'region_pools', (select count(*) from pool_candidates q join sections qs on qs.parcel_id = q.section_id where qs.region_id = s.region_id and coalesce(q.human_pool, q.model_pool, q.tool_pool)),
             'labels', (select coalesce(jsonb_object_agg(label, n), '{}'::jsonb) from (select l.label, count(*) n from validation_items v join validation_labels l on l.item_id = v.id where v.candidate_id = p.id group by 1) x),
             'my_label', (select l.label from validation_items v join validation_labels l on l.item_id = v.id where v.candidate_id = p.id and l.user_id = auth.uid() limit 1))
      into r from pool_candidates p join sections s on s.parcel_id = p.section_id left join suburbs sb on sb.linz_id = s.suburb_id left join suburb_metrics sm on sm.linz_id = s.suburb_id
      where p.id = p_id;
  elsif p_task = 'garden' then
    select jsonb_build_object('task', 'garden', 'id', s.parcel_id, 'veg_m2', round(si.veg_m2), 'valid_m2', round(si.valid_m2), 'building_m2', round(si.building_m2),
             'unbuilt_m2', round(si.unbuilt_m2), 'section_m2', round(s.polygon_m2), 'veg_pct', round(100 * si.veg_m2 / nullif(si.valid_m2, 0), 1), 'capture_id', si.capture_id,
             'suburb', sb.name, 'region_id', s.region_id, 'x', st_x(st_pointonsurface(s.geom)), 'y', st_y(st_pointonsurface(s.geom)),
             'suburb_median_m2', sm.gard_size,
             'region_median_m2', (select round(percentile_cont(0.5) within group (order by q.veg_m2)::numeric) from section_imagery q join sections qs on qs.parcel_id = q.section_id where qs.region_id = s.region_id),
             'region_pct', (select round(100.0 * count(*) filter (where q.veg_m2 <= si.veg_m2) / nullif(count(*), 0), 1) from section_imagery q join sections qs on qs.parcel_id = q.section_id where qs.region_id = s.region_id),
             'labels', (select coalesce(jsonb_object_agg(label, n), '{}'::jsonb) from (select l.label, count(*) n from validation_items v join validation_labels l on l.item_id = v.id where v.task = 'garden' and v.section_id = s.parcel_id group by 1) x),
             'my_label', (select l.label from validation_items v join validation_labels l on l.item_id = v.id where v.task = 'garden' and v.section_id = s.parcel_id and l.user_id = auth.uid() limit 1))
      into r from sections s join section_imagery si on si.section_id = s.parcel_id left join suburbs sb on sb.linz_id = s.suburb_id left join suburb_metrics sm on sm.linz_id = s.suburb_id
      where s.parcel_id = p_id order by si.veg_m2 desc nulls last limit 1;
  end if;
  return r;
end $$;

create or replace function public.region_pools(p_region text) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_array(p.id, round(st_x(p.geom)::numeric, 1), round(st_y(p.geom)::numeric, 1), round(p.area_m2))), '[]'::jsonb)
  from public.sections s join public.pool_candidates p on p.section_id = s.parcel_id
  where s.region_id = p_region and coalesce(p.human_pool, p.model_pool, p.tool_pool) and p.geom is not null
$$;

create or replace function public.region_pools_page(p_region text, p_after bigint default 0, p_limit int default 5000) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_array(x.id, round(st_x(x.geom)::numeric, 1), round(st_y(x.geom)::numeric, 1), round(x.area_m2)) order by x.id), '[]'::jsonb)
  from (select p.id, p.geom, p.area_m2 from public.sections s join public.pool_candidates p on p.section_id = s.parcel_id
        where s.region_id = p_region and coalesce(p.human_pool, p.model_pool, p.tool_pool) and p.geom is not null and p.id > p_after
        order by p.id limit least(greatest(p_limit, 1), 5000)) x
$$;

notify pgrst, 'reload schema';
