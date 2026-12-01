-- Region map pools and gardens in one indexed query (docs/SPEC.md section 46): the map loads every pool and garden of a region at
-- once; querying map_items over many boxes timed out (statement timeout) on larger regions. Property-level, so row-level security
-- applies (runs with the caller's rights: editors). Compact arrays: pools [id, x, y, area], gardens [section id, x, y, veg m²].
create index if not exists pool_candidates_geom_idx on public.pool_candidates using gist (geom);

create or replace function public.region_pools(p_region text) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_array(p.id, round(st_x(p.geom)::numeric, 1), round(st_y(p.geom)::numeric, 1), round(p.area_m2))), '[]'::jsonb)
  from public.sections s join public.pool_candidates p on p.section_id = s.parcel_id
  where s.region_id = p_region and coalesce(p.model_pool, p.tool_pool) and p.geom is not null
$$;
create or replace function public.region_gardens(p_region text) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_array(g.id, round(st_x(g.c)::numeric, 1), round(st_y(g.c)::numeric, 1), g.veg)), '[]'::jsonb)
  from (select s.parcel_id id, st_centroid(s.geom) c, round(max(si.veg_m2)) veg
        from public.sections s join public.section_imagery si on si.section_id = s.parcel_id
        where s.region_id = p_region and si.veg_m2 > 0 group by s.parcel_id, s.geom) g
$$;
revoke execute on function public.region_pools(text) from public, anon;
revoke execute on function public.region_gardens(text) from public, anon;
grant execute on function public.region_pools(text) to authenticated;
grant execute on function public.region_gardens(text) to authenticated;
notify pgrst, 'reload schema';
