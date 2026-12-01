-- Region map pools and gardens in pages (docs/SPEC.md section 46): one statement over a large region's gardens still hit the
-- statement timeout. Keyset pages by id (p_after, p_limit up to 5,000): each page is a short indexed query. Gardens aggregate the
-- vegetated area per section first, then take each section's centroid.
create or replace function public.region_pools_page(p_region text, p_after bigint default 0, p_limit int default 5000) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_array(x.id, round(st_x(x.geom)::numeric, 1), round(st_y(x.geom)::numeric, 1), round(x.area_m2)) order by x.id), '[]'::jsonb)
  from (select p.id, p.geom, p.area_m2 from public.sections s join public.pool_candidates p on p.section_id = s.parcel_id
        where s.region_id = p_region and coalesce(p.model_pool, p.tool_pool) and p.geom is not null and p.id > p_after
        order by p.id limit least(greatest(p_limit, 1), 5000)) x
$$;
create or replace function public.region_gardens_page(p_region text, p_after bigint default 0, p_limit int default 5000) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  with v as (select s.parcel_id id, max(si.veg_m2) veg
             from public.sections s join public.section_imagery si on si.section_id = s.parcel_id
             where s.region_id = p_region and s.parcel_id > p_after and si.veg_m2 > 0
             group by s.parcel_id order by s.parcel_id limit least(greatest(p_limit, 1), 5000))
  select coalesce(jsonb_agg(jsonb_build_array(v.id, round(st_x(c)::numeric, 1), round(st_y(c)::numeric, 1), round(v.veg)) order by v.id), '[]'::jsonb)
  from v join public.sections s on s.parcel_id = v.id cross join lateral (select st_centroid(s.geom) c) cc
$$;
revoke execute on function public.region_pools_page(text, bigint, int) from public, anon;
revoke execute on function public.region_gardens_page(text, bigint, int) from public, anon;
grant execute on function public.region_pools_page(text, bigint, int) to authenticated;
grant execute on function public.region_gardens_page(text, bigint, int) to authenticated;
notify pgrst, 'reload schema';
