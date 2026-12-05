-- Census measures per territorial authority (docs/SPEC.md section 67): Stats NZ's own territory figures from the same census
-- tables as the SA2 measures (2023 census tables, territory codes), for every territory, so territory views have census values
-- everywhere, not only where suburbs are loaded. Public aggregate data: viewers read; the worker writes.
create table if not exists public.ta_census (
  ta_code text not null, year int not null, households numeric, pct_separate numeric, pct_joined numeric,
  bedrooms_mean_all numeric, bedrooms_mean_separate numeric, bedrooms_mean_joined numeric,
  pct_owner_all numeric, pct_owner_separate numeric, pct_owner_joined numeric, hh_size_mean numeric, income_median numeric,
  fetched_at timestamptz not null default now(), primary key (ta_code, year));
alter table public.ta_census enable row level security;
create policy "viewers read" on public.ta_census for select to authenticated using (public.has_role('viewer'));
create policy "worker rw" on public.ta_census for all to worker using (true) with check (true);
grant select on public.ta_census to authenticated;
grant select, insert, update on public.ta_census to worker;
notify pgrst, 'reload schema';
