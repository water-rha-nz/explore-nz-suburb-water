-- Garden area re-search (Refresh a region → "Garden area (search again)"): tiles queued for a vegetation-only re-read.
-- The worker resets the region's garden figures (section_imagery valid/open/veg) and re-reads every tile for them only;
-- pool candidates and their reviews are left as they are.
alter table public.imagery_tiles add column if not exists gardens_only boolean not null default false;
notify pgrst, 'reload schema';
