-- Water charges are drinking water only (docs/SPEC.md section 36): fixed, per-m³ and property-value figures exclude wastewater
-- and stormwater. A threshold says which side the per-m³ charge applies to and what it is:
--   threshold_rule 'above': the fixed charge includes an allowance; water used above it is charged per m³
--   threshold_rule 'below': the per-m³ rate applies up to the threshold (a different rate or none beyond it)
--   threshold_meaning: plain description of the threshold (e.g. "Allowance of 225 m³ a year included in the fixed charge")
-- water_only marks rows confirmed as water only (the researched rows); others are the original tool's figures and may not be.
alter table public.water_rates
  add column if not exists threshold_rule text check (threshold_rule in ('above', 'below')),
  add column if not exists threshold_meaning text,
  add column if not exists water_only boolean not null default false;
comment on column public.water_rates.fixed_pa is 'Drinking water fixed charge, NZD a year (water only where water_only)';
comment on column public.water_rates.volumetric_pa is 'Drinking water charge, NZD per m³ of water (water only where water_only)';
comment on column public.water_rates.value_rate is 'Drinking water charge, NZD per NZD of value_basis (water only where water_only)';
comment on column public.water_rates.threshold_lpd is 'Threshold in litres a day; threshold_rule says whether the per-m³ charge applies above or below it';
