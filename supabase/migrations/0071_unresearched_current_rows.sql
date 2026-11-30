-- Rows still holding the original tool's figures (not water_only) for a territory that now has a researched row for the same
-- start date under another provider code would show twice; none exist today. This marks the original tool's rows so Billing
-- can say plainly that they are unconfirmed (docs/SPEC.md section 36).
update public.water_rates set note = coalesce(note, '') || case when coalesce(note, '') like '%(original tool''s figures; not yet researched)%' then '' else ' (original tool''s figures; not yet researched)' end
where not water_only;
