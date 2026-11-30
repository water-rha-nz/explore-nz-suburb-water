-- Map pools (docs/SPEC.md section 41): the grouped pool dots use the same pool verdict as the published counts and the single
-- pools at full zoom (the learned check where it applies, else the fixed rules; migration 0039). Otherwise as migration 0021.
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
         where coalesce(pc.model_pool, pc.tool_pool) and s.region_id = p_region group by 1, 2)
  select jsonb_build_object('step', (select st from g), 'cells', coalesce(jsonb_agg(jsonb_build_object(
           'x', (cs.cx + 0.5) * g.st, 'y', (cs.cy + 0.5) * g.st, 'n', cs.n, 'green', round(cs.green),
           'pools', coalesce(cp.pools, 0), 'pool_m2', round(coalesce(cp.pool_m2, 0)))), '[]'::jsonb))
  from cs left join cp using (cx, cy), g where cs.n >= 5;
$$;
revoke execute on function public.map_presence(text, float) from public, anon;
grant execute on function public.map_presence(text, float) to authenticated;
