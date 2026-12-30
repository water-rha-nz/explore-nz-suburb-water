-- Household count = titles on built residential sections (docs/SPEC.md section 122): the closest loaded measure to residential
-- household meter connections. A connection serves a property with a home on it, lived in or not: this leaves out vacant lots
-- (titles alone count them) and keeps empty and holiday homes (the census count of occupied dwellings leaves them out); units
-- with their own title count once each. Built = at least 40 m² of LINZ building outline on the section (a lone shed or a sliver of
-- a neighbour's roof is not a home). Titles per section count at least 1.
set local statement_timeout = '20min';
alter table public.sections add column if not exists building_m2 numeric;
alter table public.suburb_metrics add column if not exists hh_count int, add column if not exists built_sections int;

-- a region's building area per section: from the stored outlines while the region still has them, else the roof area kept per
-- section from imagery (section_imagery), else what was stored before
create or replace function public.section_buildings(p_region text) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  if exists (select 1 from regions where id = p_region and buildings_dropped_at is null) then
    update sections s set building_m2 = coalesce((select sum(st_area(st_intersection(s.geom, b.geom))) from buildings b
                                                  where b.geom && s.geom and st_intersects(s.geom, b.geom)), 0)
    where s.region_id = p_region;
  else
    update sections s set building_m2 = coalesce((select max(si.building_m2) from section_imagery si where si.section_id = s.parcel_id), s.building_m2, 0)
    where s.region_id = p_region;
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- the household count per suburb of a region: titles (at least 1 per section) on sections with at least 40 m² of building
create or replace function public.suburb_hh_counts(p_region text) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  update suburb_metrics m set hh_count = coalesce(a.hh, 0), built_sections = a.b
  from (select suburb_id, sum(greatest(coalesce(n_titles, 0), 1)) filter (where building_m2 >= 40) hh, count(*) filter (where building_m2 >= 40) b
        from sections where region_id = p_region and suburb_id is not null group by suburb_id) a
  where m.linz_id = a.suburb_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.section_buildings(text) from public, anon, authenticated;
revoke all on function public.suburb_hh_counts(text) from public, anon, authenticated;
grant execute on function public.section_buildings(text), public.suburb_hh_counts(text) to worker;

-- outlines are dropped after review (0038): building areas are now kept per section first, so the count survives the drop
create or replace function public.drop_region_buildings(p_region text) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  if not exists (select 1 from imagery_tiles where region_id = p_region)
     or exists (select 1 from imagery_tiles where region_id = p_region and processed_at is null)
     or exists (select 1 from regions where id = p_region and buildings_dropped_at is not null) then return 0; end if;
  -- the blind review must be complete
  if not exists (select 1 from review_chips c join validation_items v on v.id = c.item_id where v.region_id = p_region)
     or exists (select 1 from review_chips c join validation_items v on v.id = c.item_id where v.region_id = p_region
                and not exists (select 1 from review_labels l where l.token = c.token and l.reviewer = 'second-reviewer')) then return 0; end if;
  perform section_buildings(p_region);
  delete from buildings b
  where exists (select 1 from sections s where s.region_id = p_region and s.geom && b.geom and st_intersects(s.geom, b.geom))
    and not exists (select 1 from sections s2 join regions r on r.id = s2.region_id
                    where s2.region_id <> p_region and r.buildings_dropped_at is null and s2.geom && b.geom and st_intersects(s2.geom, b.geom));
  get diagnostics n = row_count;
  update regions set buildings_dropped_at = now() where id = p_region;
  return n;
end $$;

-- every region with sections: building areas, then household counts
do $$ declare r record; begin
  for r in select distinct region_id id from public.sections where region_id is not null loop
    perform public.section_buildings(r.id); perform public.suburb_hh_counts(r.id);
  end loop; end $$;

notify pgrst, 'reload schema';
