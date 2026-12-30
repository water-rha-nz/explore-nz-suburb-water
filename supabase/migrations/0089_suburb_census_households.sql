-- Occupied private dwellings per suburb (docs/SPEC.md section 122): the census count (Stats NZ CEN23_HOU_020 total, already held
-- per SA2 in census_metrics.households) shared out to suburbs. A count is shared, not averaged, and by titles: each residential
-- section has weight w = its LINZ titles (at least 1, so a block of units counts for its units), carries its SA2's count x w / the
-- SA2's total w, and a suburb sums its sections. Suburb counts add up to the SA2's count where the SA2's sections are all loaded. The app uses it as the household count (titles are
-- the fallback). Existing suburbs are filled here; new regions get it from the census step.
alter table public.suburb_census add column if not exists households numeric;

with sa2n as (select sa2_code, sum(greatest(coalesce(n_titles, 0), 1))::numeric n from public.sections where sa2_code is not null group by sa2_code),
     x as (select s.suburb_id, m.year, sum(m.households * greatest(coalesce(s.n_titles, 0), 1) / t.n) hh
           from public.sections s join sa2n t on t.sa2_code = s.sa2_code join public.census_metrics m on m.sa2_code = s.sa2_code
           where s.suburb_id is not null group by s.suburb_id, m.year)
update public.suburb_census c set households = x.hh from x where c.linz_id = x.suburb_id and c.year = x.year;

notify pgrst, 'reload schema';
