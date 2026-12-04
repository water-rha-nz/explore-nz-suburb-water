-- Claude review packs (docs/SPEC.md section 60). A review pack holds image crops of validated pool candidates under pack numbers
-- only; this table maps the numbers back to candidates. The worker only (no access for signed-in users): the pack and the
-- reviewer never see candidate ids or coordinates. ai_reviews keeps the reviewer's verdicts once applied, apart from people's
-- labels (they don't train the learned check or count as validation).
create table if not exists public.review_pack_items (
  pack_id text not null, num int not null, candidate_id bigint not null references public.pool_candidates on delete cascade,
  created_at timestamptz not null default now(), primary key (pack_id, num));
alter table public.review_pack_items enable row level security;
create policy "worker rw" on public.review_pack_items for all to worker using (true) with check (true);
revoke all on public.review_pack_items from anon, authenticated;
grant select, insert, delete on public.review_pack_items to worker;

create table if not exists public.ai_reviews (
  id bigserial primary key, candidate_id bigint not null references public.pool_candidates on delete cascade,
  reviewer text not null, layer text not null check (layer in ('coarse', 'targeted')), verdict text not null check (verdict in ('pool', 'not_pool', 'unsure')),
  confidence text, reason text, pack_id text, created_at timestamptz not null default now(), unique (candidate_id, reviewer, layer));
alter table public.ai_reviews enable row level security;
create policy "editors read" on public.ai_reviews for select to authenticated using (public.has_role('editor'));
create policy "worker rw" on public.ai_reviews for all to worker using (true) with check (true);
grant select on public.ai_reviews to authenticated;
grant select, insert, update on public.ai_reviews to worker;
notify pgrst, 'reload schema';
