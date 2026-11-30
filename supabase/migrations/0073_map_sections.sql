-- Region detail map (docs/SPEC.md section 46): residential section (household parcel) outlines in a small box, for the
-- "household boundaries" layer at close zoom. LINZ primary parcels (public data); runs with the caller's rights so the sections
-- table's row-level security applies. At most 4 km² and 3,000 outlines per call, simplified to 0.5 m, NZTM coordinates.
create or replace function public.map_sections(p_region text, p_x0 float, p_y0 float, p_x1 float, p_y1 float)
returns jsonb language sql stable security invoker set search_path = public, extensions as $$
  with box as (select st_makeenvelope(p_x0, p_y0, p_x1, p_y1, 2193) g where (p_x1 - p_x0) * (p_y1 - p_y0) <= 4e6)
  select coalesce(jsonb_agg(jsonb_build_object('id', s.parcel_id, 'g', st_asgeojson(st_simplify(s.geom, 0.5), 1)::jsonb -> 'coordinates')), '[]'::jsonb)
  from (select s.parcel_id, s.geom from public.sections s, box where s.region_id = p_region and s.geom && box.g limit 3000) s
$$;
revoke execute on function public.map_sections(text, float, float, float, float) from public, anon;
grant execute on function public.map_sections(text, float, float, float, float) to authenticated;
