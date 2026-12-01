-- Selected map items (docs/SPEC.md section 47): details of a pool or garden picked on the region map, and labelling it from
-- there. Property-level, so details run with the caller's rights (editors; row-level security on pool_candidates and
-- section_imagery). Labels from the map go into validation_labels through a validation item (created with grp 'map' when the
-- pool or garden isn't in the sample yet); the learned check trains on them but keeps them out of its held-back test.

-- map_items: gardens now carry their section id (to select and label them)
create or replace function public.map_items(p_region text, p_x0 float, p_y0 float, p_x1 float, p_y1 float) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  with box as (select st_makeenvelope(p_x0, p_y0, p_x1, p_y1, 2193) g
               where (p_x1 - p_x0) * (p_y1 - p_y0) <= 9e6),
  pools as (select p.id, st_x(p.geom) x, st_y(p.geom) y, round(p.area_m2) area
            from pool_candidates p join sections s on s.parcel_id = p.section_id, box
            where coalesce(p.model_pool, p.tool_pool) and s.region_id = p_region and p.geom && box.g limit 600),
  greens as (select s.parcel_id id, st_x(st_pointonsurface(s.geom)) x, st_y(st_pointonsurface(s.geom)) y, round(max(si.veg_m2)) veg
             from sections s join section_imagery si on si.section_id = s.parcel_id, box
             where s.region_id = p_region and s.geom && box.g and si.veg_m2 > 0 group by s.parcel_id, s.geom limit 1500),
  chips as (select v.id, v.task, v.chip_path, v.tool_verdict,
                   st_x(coalesce(c.geom, st_pointonsurface(s.geom))) x, st_y(coalesce(c.geom, st_pointonsurface(s.geom))) y
            from validation_items v left join pool_candidates c on c.id = v.candidate_id left join sections s on s.parcel_id = v.section_id, box
            where v.chip_path is not null and coalesce(c.geom, st_pointonsurface(s.geom)) && box.g limit 150)
  select jsonb_build_object('pools', coalesce((select jsonb_agg(pools) from pools), '[]'::jsonb),
                            'greens', coalesce((select jsonb_agg(greens) from greens), '[]'::jsonb),
                            'chips', coalesce((select jsonb_agg(chips) from chips), '[]'::jsonb));
$$;

-- details of one pool (p_task 'pool', p_id = candidate id) or garden (p_task 'garden', p_id = section parcel id)
create or replace function public.map_item_info(p_task text, p_id bigint) returns jsonb
language plpgsql stable security invoker set search_path = public, extensions as $$
declare r jsonb;
begin
  if p_task = 'pool' then
    select jsonb_build_object('task', 'pool', 'id', p.id, 'area_m2', round(p.area_m2, 1), 'tool_pool', p.tool_pool, 'model_pool', p.model_pool,
             'p_model', round(p.p_model::numeric, 3), 'capture_id', p.capture_id, 'section_id', s.parcel_id, 'section_m2', round(s.polygon_m2),
             'suburb', sb.name, 'region_id', s.region_id, 'x', st_x(p.geom), 'y', st_y(p.geom),
             'suburb_median_m2', sm.pool_area,
             'region_median_m2', (select round(percentile_cont(0.5) within group (order by q.area_m2)::numeric, 1) from pool_candidates q join sections qs on qs.parcel_id = q.section_id
                                  where qs.region_id = s.region_id and coalesce(q.model_pool, q.tool_pool)),
             'region_pct', (select round(100.0 * count(*) filter (where q.area_m2 <= p.area_m2) / nullif(count(*), 0), 1) from pool_candidates q join sections qs on qs.parcel_id = q.section_id
                            where qs.region_id = s.region_id and coalesce(q.model_pool, q.tool_pool)),
             'region_pools', (select count(*) from pool_candidates q join sections qs on qs.parcel_id = q.section_id where qs.region_id = s.region_id and coalesce(q.model_pool, q.tool_pool)),
             'labels', (select coalesce(jsonb_object_agg(label, n), '{}'::jsonb) from (select l.label, count(*) n from validation_items v join validation_labels l on l.item_id = v.id where v.candidate_id = p.id group by 1) x),
             'my_label', (select l.label from validation_items v join validation_labels l on l.item_id = v.id where v.candidate_id = p.id and l.user_id = auth.uid() limit 1))
      into r from pool_candidates p join sections s on s.parcel_id = p.section_id left join suburbs sb on sb.linz_id = s.suburb_id left join suburb_metrics sm on sm.linz_id = s.suburb_id
      where p.id = p_id;
  elsif p_task = 'garden' then
    select jsonb_build_object('task', 'garden', 'id', s.parcel_id, 'veg_m2', round(si.veg_m2), 'valid_m2', round(si.valid_m2), 'building_m2', round(si.building_m2),
             'unbuilt_m2', round(si.unbuilt_m2), 'section_m2', round(s.polygon_m2), 'veg_pct', round(100 * si.veg_m2 / nullif(si.valid_m2, 0), 1), 'capture_id', si.capture_id,
             'suburb', sb.name, 'region_id', s.region_id, 'x', st_x(st_pointonsurface(s.geom)), 'y', st_y(st_pointonsurface(s.geom)),
             'suburb_median_m2', sm.gard_size,
             'region_median_m2', (select round(percentile_cont(0.5) within group (order by q.veg_m2)::numeric) from section_imagery q join sections qs on qs.parcel_id = q.section_id where qs.region_id = s.region_id),
             'region_pct', (select round(100.0 * count(*) filter (where q.veg_m2 <= si.veg_m2) / nullif(count(*), 0), 1) from section_imagery q join sections qs on qs.parcel_id = q.section_id where qs.region_id = s.region_id),
             'labels', (select coalesce(jsonb_object_agg(label, n), '{}'::jsonb) from (select l.label, count(*) n from validation_items v join validation_labels l on l.item_id = v.id where v.task = 'garden' and v.section_id = s.parcel_id group by 1) x),
             'my_label', (select l.label from validation_items v join validation_labels l on l.item_id = v.id where v.task = 'garden' and v.section_id = s.parcel_id and l.user_id = auth.uid() limit 1))
      into r from sections s join section_imagery si on si.section_id = s.parcel_id left join suburbs sb on sb.linz_id = s.suburb_id left join suburb_metrics sm on sm.linz_id = s.suburb_id
      where s.parcel_id = p_id order by si.veg_m2 desc nulls last limit 1;
  end if;
  return r;
end $$;
revoke execute on function public.map_item_info(text, bigint) from public, anon;
grant execute on function public.map_item_info(text, bigint) to authenticated;

-- label a pool or garden from the map (labellers and above): finds its validation item, or creates one (grp 'map')
create or replace function public.label_map_item(p_task text, p_id bigint, p_label text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare it bigint; reg text; cap text; px float; py float; sec int; verdict text; cog text; outl jsonb;
begin
  if not public.has_role('labeller') then raise exception 'labellers only'; end if;
  if (p_task = 'pool' and p_label not in ('pool', 'not_pool', 'water', 'unknown')) or (p_task = 'garden' and p_label not in ('over', 'about_right', 'under', 'unknown'))
     or p_task not in ('pool', 'garden') then raise exception 'unknown label % for %', p_label, p_task; end if;
  if p_task = 'pool' then
    select v.id into it from validation_items v where v.candidate_id = p_id order by v.id limit 1;
    if it is null then
      select s.region_id, p.capture_id, st_x(p.geom), st_y(p.geom), s.parcel_id, case when coalesce(p.model_pool, p.tool_pool) then 'pool' else 'not_pool' end,
             st_asgeojson(st_simplify(s.geom, 0.5), 1)::jsonb -> 'coordinates'
        into reg, cap, px, py, sec, verdict, outl from pool_candidates p join sections s on s.parcel_id = p.section_id where p.id = p_id;
      if reg is null then raise exception 'no pool %', p_id; end if;
    end if;
  else
    select v.id into it from validation_items v where v.task = 'garden' and v.section_id = p_id order by v.id limit 1;
    if it is null then
      select s.region_id, si.capture_id, st_x(st_pointonsurface(s.geom)), st_y(st_pointonsurface(s.geom)), s.parcel_id, 'measured',
             st_asgeojson(st_simplify(s.geom, 0.5), 1)::jsonb -> 'coordinates'
        into reg, cap, px, py, sec, verdict, outl from sections s join section_imagery si on si.section_id = s.parcel_id where s.parcel_id = p_id order by si.veg_m2 desc nulls last limit 1;
      if reg is null then raise exception 'no garden %', p_id; end if;
    end if;
  end if;
  if it is null then
    select t.cog_url into cog from imagery_tiles t where t.region_id = reg and t.capture_id = cap and st_intersects(t.geom, st_setsrid(st_makepoint(px, py), 2193)) limit 1;
    insert into validation_items (task, capture_id, candidate_id, section_id, grp, tool_verdict, region_id, x, y, cog_url, outline)
      values (p_task, cap, case when p_task = 'pool' then p_id end, sec, 'map', verdict, reg, px, py, cog, outl) returning id into it;
  end if;
  insert into validation_labels (item_id, user_id, label) values (it, auth.uid(), p_label)
    on conflict (item_id, user_id) do update set label = excluded.label;
  return jsonb_build_object('item_id', it, 'label', p_label);
end $$;
revoke execute on function public.label_map_item(text, bigint, text) from public, anon;
grant execute on function public.label_map_item(text, bigint, text) to authenticated;
notify pgrst, 'reload schema';
