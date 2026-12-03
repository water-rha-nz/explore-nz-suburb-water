-- Region names (docs/SPEC.md section 58): a region is named after its territory only. Batches used to store the scoped suburb
-- count in the name ("Taupo District (5 suburbs)"), which the app then counted again ("… (5 suburbs) (5)") and which read like
-- a suburb. The count is no longer stored; existing names lose it (the app shows the count beside the name).
update public.regions set name = regexp_replace(name, '\s*\(\d+ suburbs?\)\s*$', '') where name ~ '\(\d+ suburbs?\)\s*$';
