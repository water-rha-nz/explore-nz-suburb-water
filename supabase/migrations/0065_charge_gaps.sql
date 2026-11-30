-- Charge years for study timelines (docs/SPEC.md section 36): every financial year (1 July to 30 June) that a timeline
-- covers, the climate dates on a region (3 · Load) or a study's territory (2 · Configure), per territory, and whether a charge
-- period starting in that year is recorded in water_rates. A blank start means the climate backfill start (2013-01-01); a blank
-- end means today. Only territory codes, years and counts: no study or region names. Editors (app) and the worker (run log).
create or replace function public.charge_gaps_all()
returns table (ta_code text, ta_name text, fy_start date, covered boolean, timelines int)
language sql stable security definer set search_path = public, extensions as $$
  with raw as (
    select r.ta_code, r.timeline->>'climate_start' s, r.timeline->>'climate_end' e from public.regions r
    where r.ta_code is not null and jsonb_typeof(r.timeline) = 'object'
    union all
    select t.k, t.v->>'climate_start', t.v->>'climate_end' from public.batch_configs b, jsonb_each(case when jsonb_typeof(b.timelines) = 'object' then b.timelines else '{}'::jsonb end) t(k, v)
    where t.k ~ '^\d{3}$' and jsonb_typeof(t.v) = 'object'),
  tl as (
    select ta_code, case when s ~ '^\d{4}-\d{2}-\d{2}' then left(s, 10)::date end s, case when e ~ '^\d{4}-\d{2}-\d{2}' then left(e, 10)::date end e
    from raw where coalesce(s, '') <> '' or coalesce(e, '') <> ''),
  w as (select ta_code, coalesce(s, date '2013-01-01') s, least(coalesce(e, current_date), current_date) e from tl),
  fy as (select w.ta_code, g::date fy from w,
           generate_series(make_date(extract(year from w.s)::int - case when extract(month from w.s) < 7 then 1 else 0 end, 7, 1)::timestamp, w.e::timestamp, interval '1 year') g
         where w.s <= w.e)
  select f.ta_code, ta.name, f.fy,
         exists (select 1 from public.water_rates x where x.ta_code = f.ta_code and x.valid_from >= f.fy and x.valid_from < (f.fy + interval '1 year')::date),
         count(*)::int
  from fy f left join public.territorial_authorities ta on ta.code = f.ta_code
  group by f.ta_code, ta.name, f.fy
  order by f.ta_code, f.fy
$$;
revoke execute on function public.charge_gaps_all() from public, anon, authenticated;
grant execute on function public.charge_gaps_all() to worker;
-- the app's version: editors only
create or replace function public.charge_gaps()
returns table (ta_code text, ta_name text, fy_start date, covered boolean, timelines int)
language sql stable security definer set search_path = public, extensions as $$
  select * from public.charge_gaps_all() where public.has_role('editor')
$$;
revoke execute on function public.charge_gaps() from public, anon;
grant execute on function public.charge_gaps() to authenticated;
