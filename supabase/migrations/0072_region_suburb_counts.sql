-- One suburb count per region, the same everywhere in the app (docs/SPEC.md section 45): LINZ suburbs and localities assigned to
-- the region, leaving out features that aren't settlements (bays, islands, lakes, rivers, harbours, inlets, estuaries, beaches,
-- forests, reserves; the same rule as the exports). It doesn't depend on loading, configuration or a study's saved suburb list.
create or replace function public.region_suburb_counts()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(region_id, n), '{}'::jsonb)
  from (select region_id, count(*)::int n from public.suburbs
        where region_id is not null
          and coalesce(lower(trim(type)), '') !~ '^(coastal bay|inland bay|bay|island|lake|river|harbour|inlet|estuary|beach|forest|reserve)$'
        group by region_id) x
  where public.has_role('viewer')
$$;
revoke execute on function public.region_suburb_counts() from public, anon;
grant execute on function public.region_suburb_counts() to authenticated;
