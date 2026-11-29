-- Export fixes (docs/SPEC.md section 40).
-- (1) household_rows timed out (57014): each household probed pool_candidates by section_id with no index (a full scan per row).
set local statement_timeout = '20min';
create index if not exists pool_candidates_section_idx on public.pool_candidates (section_id);
create index if not exists sections_region_parcel_idx on public.sections (region_id, parcel_id);
-- (2) median section size and shared-section share were only published for sections with imagery results, so regions without
-- imagery had none: fill them from all residential sections (the worker's publish now does the same).
update public.suburb_metrics m set lot_size = a.lot, shared_pct = a.shared, sections = coalesce(m.sections, a.n)
from (select suburb_id, count(*) n, round(percentile_cont(0.5) within group (order by polygon_m2)::numeric) lot,
             round(100.0 * count(*) filter (where coalesce(n_titles, 1) > 1) / count(*), 1) shared
      from public.sections where suburb_id is not null group by suburb_id) a
where m.linz_id = a.suburb_id and (m.lot_size is null or m.shared_pct is null);
