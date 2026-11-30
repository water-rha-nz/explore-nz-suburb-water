-- Labelling chips (docs/SPEC.md section 41): the imagery tiles of an item's capture that cover its chip, nearest first.
-- Used when the item's own tile can't be read or the chip crosses a tile edge. Runs with the caller's rights, so
-- imagery_tiles' row-level security applies (labellers and above, regions they can see).
create or replace function public.item_tiles(p_item bigint)
returns table (cog_url text)
language sql stable security invoker set search_path = public, extensions as $$
  select u.cog_url from (
    select distinct on (t.cog_url) t.cog_url, st_distance(t.geom, st_setsrid(st_makepoint(i.x, i.y), 2193)) as d
    from public.validation_items i
    join public.imagery_tiles t on t.capture_id = i.capture_id and (i.region_id is null or t.region_id = i.region_id)
    where i.id = p_item and i.x is not null
      and st_intersects(t.geom, st_expand(st_setsrid(st_makepoint(i.x, i.y), 2193), 80))
    order by t.cog_url, d) u
  order by u.d, u.cog_url
  limit 4
$$;
revoke execute on function public.item_tiles(bigint) from public, anon;
grant execute on function public.item_tiles(bigint) to authenticated;
create index if not exists imagery_tiles_capture_region on public.imagery_tiles (capture_id, region_id);
