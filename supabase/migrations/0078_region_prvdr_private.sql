-- PRVDR per user (docs/SPEC.md section 52). The water provider chosen for a region in a study configuration is that user's
-- choice: it was stored on the shared region (regions.prvdr, overwritten by whoever queued a batch last), copied into the
-- published suburb figures (suburb_metrics.prvdr) and into M_SUBURB rows (m_suburbs.prvdr), so every user saw it. It now lives
-- in region_prvdr, one row per region and user, readable and writable only by that user (row-level security; no admin
-- exception). Published figures carry only the territory's own provider (public reference data: territorial_authorities).
create table if not exists public.region_prvdr (
  region_id text not null references public.regions on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  prvdr text not null references public.providers,
  config_id bigint references public.batch_configs on delete set null,
  updated_at timestamptz not null default now(),
  primary key (region_id, user_id));
alter table public.region_prvdr enable row level security;
create policy "own prvdr read" on public.region_prvdr for select to authenticated using (user_id = (select auth.uid()));
create policy "own prvdr insert" on public.region_prvdr for insert to authenticated with check (user_id = (select auth.uid()) and public.has_role('editor'));
create policy "own prvdr update" on public.region_prvdr for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own prvdr delete" on public.region_prvdr for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.region_prvdr from anon;
grant select, insert, update, delete on public.region_prvdr to authenticated;

-- existing choices go to the user who queued the region's batch (unknown owner: dropped; the territory's provider applies)
insert into public.region_prvdr (region_id, user_id, prvdr)
  select r.id, b.created_by, r.prvdr from public.regions r join public.batches b on b.id = r.batch_id
  where r.prvdr is not null and b.created_by is not null
  on conflict (region_id, user_id) do nothing;
alter table public.regions drop column if exists prvdr;

-- published figures: the territory's own provider only
update public.suburb_metrics sm set prvdr = x.p
  from (select r.id, (select p.prvdr from public.providers p where p.prvdr = t.prvdrs[1]) p
        from public.regions r left join public.territorial_authorities t on t.code = r.ta_code) x
  where x.id = sm.region_id and sm.prvdr is distinct from x.p;
-- M_SUBURB rows no longer keep a PRVDR (it isn't read; the user's choice is in region_prvdr and their configuration)
update public.m_suburbs set prvdr = null where prvdr is not null;
notify pgrst, 'reload schema';
