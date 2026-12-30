// ---------------------------------------------------------------- 6 · Context: data explorer (docs/SPEC.md section 43)
// Left: a tree to choose data sources (columns) and sub-samples (territorial authority -> region), or an About tab describing a
// column (origin, date pulled, how it was calculated, with pseudo-code). Right: the suburb table (search, sort, pages, copy) and a
// chart of the selected column(s): a Lorenz curve for one, a scatter for two, one point per suburb coloured by region.
"use strict";
const CX = { cols: new Set(jget("cx-cols", [])), sel: jget("cx-sel", []), off: new Set(jget("cx-off", [])), sort: jget("cx-sort", null), q: "", page: 0,
  pane: "nav", about: null, extra: new Set(jget("cx-extra", [])), chart: store.get("cx-chart", "lorenz"), housing: store.get("cx-housing", "1") === "1", open: new Set(jget("cx-open", ["src", "sub"])) };
const cxSave = () => { store.set("cx-cols", JSON.stringify([...CX.cols])); store.set("cx-sel", JSON.stringify(CX.sel)); store.set("cx-off", JSON.stringify([...CX.off]));
  store.set("cx-sort", JSON.stringify(CX.sort)); store.set("cx-chart", CX.chart); store.set("cx-housing", CX.housing ? "1" : "0"); store.set("cx-open", JSON.stringify([...CX.open])); store.set("cx-extra", JSON.stringify([...CX.extra])); };
// region colours: a validated categorical palette (light / dark), assigned in the study's fixed region order; a 9th region and
// beyond share a neutral "other" grey (identity never relies on colour alone: legend, tooltip and table carry the name)
const CX_PAL = { light: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"], dark: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c", "#9085e9", "#e66767"] };
const cxDark = () => document.documentElement.dataset.theme === "dark" || (document.documentElement.dataset.theme !== "light" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
const cxColour = (i) => i < 8 ? CX_PAL[cxDark() ? "dark" : "light"][i] : "#8a8f94";

// ---- column catalogue: source group, year, how to read a suburb's value, and what to say about it
const C = (y, f) => (s) => { const c = (s.census || {})[y]; return c ? (c[f] == null ? null : +c[f]) : null; };
const seasMean = (f) => (s) => { const v = (s.climate_seasonal || []).map((r) => r[f]).filter((x) => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const num = (f) => (s) => s[f] == null || s[f] === "" ? null : +s[f];
const CENSUS_FIELDS = [["hh_size_mean", "Household size", 2, "mean"], ["income_median", "Median household income $", 0, "mean"], ["pct_owner_all", "Owner-occupied %", 1, "share"],
  ["bedrooms_mean_all", "Mean bedrooms", 2, "mean"], ["pct_separate", "Separate houses %", 1, "share"], ["pct_joined", "Joined dwellings %", 1, "share"],
  ["households", "Occupied private dwellings", 0, "count"]];
const CENSUS_SRC = { hh_size_mean: "cen_fhh038", income_median: "cen_hou001", pct_owner_all: "cen_hou020", bedrooms_mean_all: "cen_hou020", pct_separate: "cen_hou020", pct_joined: "cen_hou020", households: "cen_hou020" };
const CENSUS_PSEUDO = `for each residential section s in the suburb:
    a = the SA2 that contains s
    take a's census value for the year (Stats NZ table, by SA2)
suburb value = mean of those values over the suburb's sections
             (a section-weighted mean of SA2 figures; a median income
              becomes a weighted mean of SA2 medians)`;
// a count is shared out, not averaged: the suburb's part of each SA2's count, by titles (units count for their units)
const CENSUS_COUNT_PSEUDO = `for each residential section s in the suburb:
    a = the SA2 that contains s
    w = max(1, titles on s)
    share = a's occupied private dwellings * w / (sum of w over a's stored sections)
suburb value = sum of share over the suburb's sections
             (suburbs add up to the SA2's count when all its sections are loaded)`;
const CX_COLS = [
  ...["2013", "2018", "2023"].flatMap((y) => CENSUS_FIELDS.map(([f, l, d, kind]) => ({ id: `c${y}_${f}`, group: "census", sub: y, label: `${l} (${y})`, short: l, d, kind, get: C(y, f), src: [CENSUS_SRC[f], "sa2"],
    calc: kind === "count" ? `Census ${y} occupied private dwellings for each SA2 (statistical area 2), shared out to suburbs by titles: each residential section (weight = its titles, at least 1) carries its share of its SA2's count, and the suburb sums its sections. Compared with the household count (titles on built sections) on the About page.`
      : `Census ${y} figure for each SA2 (statistical area 2), shared out to suburbs by residential sections: every section takes the value of the SA2 it lies in, and the suburb gets the mean over its sections.`, pseudo: kind === "count" ? CENSUS_COUNT_PSEUDO : CENSUS_PSEUDO }))),
  { id: "rain", group: "climate", sub: "Annual", label: "Annual rain mm (2008–2025)", short: "Annual rain mm", d: 0, kind: "mean", get: (s) => s.climate_annual ? s.climate_annual.rain_mm : null, src: ["openmeteo"],
    calc: "Daily Open-Meteo (ERA5 reanalysis) rain for the suburb's climate grid cell, summed by month, then averaged per calendar year over 2008–2025. Suburbs in the same cell share the value.",
    pseudo: "cell = the climate grid cell nearest the suburb\nmonthly = sum(daily rain) per month\nvalue = sum(monthly, 2008..2025) / number of years" },
  { id: "et0", group: "climate", sub: "Annual", label: "Annual ET₀ mm (2008–2025)", short: "Annual ET₀ mm", d: 0, kind: "mean", get: (s) => s.climate_annual ? s.climate_annual.et0_mm : null, src: ["openmeteo"],
    calc: "Reference evapotranspiration (FAO-56 ET₀) from Open-Meteo for the suburb's grid cell, summed by month and averaged per year over 2008–2025.", pseudo: "value = sum(monthly ET0, 2008..2025) / number of years" },
  { id: "temp", group: "climate", sub: "Annual", label: "Mean temperature °C (2008–2025)", short: "Mean temperature °C", d: 1, kind: "mean", get: (s) => s.climate_annual ? s.climate_annual.tmean_c : null, src: ["openmeteo"],
    calc: "Mean of monthly mean temperatures for the suburb's grid cell over 2008–2025.", pseudo: "value = mean(monthly mean temperature, 2008..2025)" },
  { id: "febdef", group: "climate", sub: "Seasonal", label: "February deficit mm (mean)", short: "Feb deficit mm", d: 0, kind: "mean", get: seasMean("deficit_mm_summer_feb"), src: ["openmeteo"],
    calc: "February (summer) water deficit = ET₀ − rain for the month, averaged over the stored years. Positive means outdoor watering pressure.", pseudo: "for each year: deficit = ET0(Feb) - rain(Feb)\nvalue = mean(deficit over stored years)" },
  { id: "febrain", group: "climate", sub: "Seasonal", label: "February rain mm (mean)", short: "Feb rain mm", d: 0, kind: "mean", get: seasMean("rain_mm_summer_feb"), src: ["openmeteo"],
    calc: "February rain for the suburb's grid cell, averaged over the stored years.", pseudo: "value = mean(rain(Feb) over stored years)" },
  { id: "junrain", group: "climate", sub: "Seasonal", label: "June rain mm (mean)", short: "Jun rain mm", d: 0, kind: "mean", get: seasMean("rain_mm_winter_jun"), src: ["openmeteo"],
    calc: "June (winter) rain for the suburb's grid cell, averaged over the stored years.", pseudo: "value = mean(rain(Jun) over stored years)" },
  { id: "sections", group: "linz", sub: "Parcels and titles", label: "Residential sections", short: "Sections", d: 0, kind: "count", get: num("sections"), src: ["linz_parcels", "linz_suburbs"],
    calc: "LINZ primary parcels inside the suburb that hold residential titles (roads, reserves and untitled parcels left out).", pseudo: "value = count(primary parcels in suburb where residential title)" },
  { id: "titles", group: "linz", sub: "Parcels and titles", label: "Titles", short: "Titles", d: 0, kind: "count", get: num("titles"), src: ["linz_titles"],
    calc: "LINZ property titles on the suburb's residential parcels, built or not.", pseudo: "value = count(titles on residential parcels in suburb)" },
  { id: "hhcount", group: "linz", sub: "Parcels and titles", label: "Households (titles on built sections)", short: "Households", d: 0, kind: "count", get: num("hh_count_proxy"), src: ["linz_titles", "linz_buildings"],
    calc: "The household count: titles on residential sections with at least 40 m² of building (each section at least 1), the closest to residential household meter connections. All titles until the region is published again.",
    pseudo: "for each residential section s in the suburb:\n    if building area on s >= 40 m²: add max(1, titles on s)\nvalue = that sum" },
  { id: "built", group: "linz", sub: "Parcels and titles", label: "Built sections", short: "Built sections", d: 0, kind: "count", get: num("built_sections"), src: ["linz_parcels", "linz_buildings"],
    calc: "Residential sections with at least 40 m² of LINZ building outline.", pseudo: "value = count(sections where building area >= 40 m²)" },
  { id: "density", group: "linz", sub: "Parcels and titles", label: "Titles per km²", short: "Titles per km²", d: 0, kind: "mean", get: num("density_per_km2"), src: ["linz_titles", "linz_suburbs"],
    calc: "Titles divided by the suburb's land area.", pseudo: "value = titles / area_km2" },
  { id: "lot", group: "linz", sub: "Parcels and titles", label: "Median section m²", short: "Median section m²", d: 0, kind: "mean", get: num("LotSize"), src: ["linz_parcels"],
    calc: "Median area of the suburb's residential sections (LINZ primary parcels).", pseudo: "value = median(parcel area m² over residential sections)" },
  { id: "shared", group: "linz", sub: "Parcels and titles", label: "Shared sections %", short: "Shared sections %", d: 1, kind: "share", get: num("SharedPct"), src: ["linz_titles"],
    calc: "Share of residential sections carrying more than one title (units, cross-leases).", pseudo: "value = 100 * count(sections with >1 title) / count(sections)" },
  { id: "roof", group: "linz", sub: "Buildings", label: "Median roof footprint m²", short: "Median roof m²", d: 0, kind: "mean", get: num("Footprint"), src: ["linz_buildings"],
    calc: "Median area of LINZ building outlines on each residential section, per suburb.", pseudo: "per section: roof = sum(building outline area on section)\nvalue = median(roof over sections)" },
  { id: "pools", group: "imagery", sub: "Pools", label: "Pools detected", short: "Pools", d: 0, kind: "count", get: num("pools"), src: ["imagery"],
    calc: "Swimming pools found in RGB + near-infrared aerial imagery on residential sections (size, shape and colour tests, calibrated per capture; validated against hand labels).", pseudo: "value = count(pool candidates accepted on analysed sections)" },
  { id: "percpool", group: "imagery", sub: "Pools", label: "Sections with a pool %", short: "With pool %", d: 1, kind: "share", get: num("PercPool"), src: ["imagery"],
    calc: "Pools as a share of the suburb's analysed residential sections.", pseudo: "value = 100 * sections with a pool / analysed sections" },
  { id: "poolarea", group: "imagery", sub: "Pools", label: "Median pool m²", short: "Median pool m²", d: 1, kind: "mean", get: num("PoolArea"), src: ["imagery"],
    calc: "Median area of the detected pools.", pseudo: "value = median(pool area m² over detected pools)" },
  { id: "garden", group: "imagery", sub: "Gardens", label: "Median garden m²", short: "Median garden m²", d: 0, kind: "mean", get: num("GardSize"), src: ["imagery", "linz_buildings"],
    calc: "Vegetated area per section from the imagery (NDVI above the capture's threshold with enough near-infrared), roofs excluded; median over sections.", pseudo: "per section: veg = area where NDVI > t and NIR >= n, outside buildings\nvalue = median(veg over sections)" },
  { id: "gardpct", group: "imagery", sub: "Gardens", label: "Median % vegetated", short: "% vegetated", d: 1, kind: "share", get: num("GardPct"), src: ["imagery"],
    calc: "Vegetated share of each section's valid (imaged) area, median over sections.", pseudo: "value = median(100 * veg / valid area over sections)" },
  { id: "unbuilt", group: "imagery", sub: "Gardens", label: "Median unbuilt m²", short: "Median unbuilt m²", d: 0, kind: "mean", get: num("Unbuilt"), src: ["linz_parcels", "linz_buildings"],
    calc: "Section area minus building outlines, median over sections.", pseudo: "value = median(parcel area - roof area over sections)" },
  { id: "imperv", group: "imagery", sub: "Gardens", label: "Impervious proxy m²", short: "Impervious proxy m²", d: 0, kind: "mean", get: num("ImperviousProxy"), src: ["linz_parcels", "linz_buildings", "imagery"],
    calc: "Median unbuilt area minus median garden area: paving and other non-vegetated open ground, approximately.", pseudo: "value = median unbuilt m² - median garden m²" },
];
const CX_BY = Object.fromEntries(CX_COLS.map((c) => [c.id, c]));
const CX_GROUPS = [["census", "Stats NZ Census"], ["climate", "Climate (Open-Meteo)"], ["linz", "LINZ parcels, titles, buildings"], ["imagery", "Aerial imagery"]];
// naming columns: always shown, always copied
const CX_NAME = [
  { id: "_sub", label: "Suburb", text: (x) => mName(x.s), html: (x) => `<b>${esc(mName(x.s))}</b>` },
  { id: "_ta", label: "Territorial authority", text: (x) => x.s.ta || x.g.ta || "", html: (x) => esc(x.s.ta || x.g.ta || "–") },
  { id: "_reg", label: "Region", text: (x) => regLabel(x.k, x.g.label), html: (x) => `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${x.col};margin-right:5px"></span>${esc(regLabel(x.k, x.g.label))}` },
];

// ---- sub-sample: the study's loaded regions, grouped by territorial authority; unticked regions are left out
// the study's regions, then regions added from the database tree (once loaded); colours follow this fixed order
function cxRegions() {
  const base = studyRegions(), have = new Set(base.map(([k]) => k));
  const extra = [...CX.extra].filter((id) => D.regions[id] && !have.has(id)).map((id) => [id, D.regions[id]]);
  return [...base, ...extra].map(([k, g], i) => ({ k, g, i, col: cxColour(i), added: !have.has(k) }));
}
// every region in the database, by territorial authority, to add to (or remove from) this view; added regions load in the background
function cxAddTreeHTML(det) {
  const st = studyOf_ && studyOf_(), inStudy = new Set(studyRegions().map(([k]) => k)), byTA = new Map();
  for (const r of D.index || []) { if (st && (st.ta_codes || []).includes(r.ta_code)) continue; if (!st && inStudy.has(r.id)) continue;
    const t = (r.territorial_authorities || [])[0] || "Other"; if (!byTA.has(t)) byTA.set(t, []); byTA.get(t).push(r); }
  if (!byTA.size) return "";
  const btn = (r) => { const on = CX.extra.has(r.id), ok = !!D.regions[r.id], busy = on && !ok && !D.empty[r.id];
    return `<div style="display:flex;justify-content:space-between;gap:6px;align-items:center;margin:2px 0"><span>${esc(regLabel(r.id, r.name))}${D.empty[r.id] ? ' <span class="muted">(no data yet)</span>' : busy ? ' <span class="muted">(loading…)</span>' : ""}</span>
      <button type="button" class="btn" style="padding:0 6px;font-size:.75rem" data-cx-add="${esc(r.id)}" ${D.empty[r.id] ? "disabled" : ""}>${on ? "Remove" : "+ Add"}</button></div>`; };
  return det("add", `<b>Add regions</b> <span class="muted">${CX.extra.size ? `${CX.extra.size} added` : "from the database"}</span>`,
    [...byTA].sort((a, b) => a[0].localeCompare(b[0])).map(([ta, rs]) => det("a:" + ta, `${esc(ta)} <span class="muted">(${rs.length})</span>`, rs.map(btn).join(""))).join(""));
}
function cxRows() {
  const out = [];
  for (const { k, g, col } of cxRegions()) { if (CX.off.has(k)) continue;
    for (const s of g.suburbs) { if (CX.housing && !resident(s)) continue; out.push({ k, g, s, col }); } }
  return out;
}
const cxW = (x) => Math.max(1, +x.s.hh_count_proxy || +x.s.titles || +x.s.sections || 1);   // household count (census dwellings, else titles), else sections

// ---- left pane: the hierarchy tree, or About for one column
function cxTreeHTML() {
  const regs = cxRegions(), byTA = new Map();
  for (const r of regs) { const t = r.g.ta || "–"; if (!byTA.has(t)) byTA.set(t, []); byTA.get(t).push(r); }
  const det = (id, summary, body) => `<details ${CX.open.has(id) ? "open" : ""} data-cx-open="${esc(id)}" style="margin:2px 0 2px 0"><summary>${summary}</summary><div style="margin-left:14px">${body}</div></details>`;
  const leaf = (c) => `<label style="display:flex;gap:6px;align-items:flex-start;margin:2px 0"><input type="checkbox" data-cx-col="${c.id}" ${CX.cols.has(c.id) ? "checked" : ""}><span>${esc(c.short)}</span></label>`;
  const src = CX_GROUPS.map(([g, gl]) => { const cs = CX_COLS.filter((c) => c.group === g), subs = [...new Set(cs.map((c) => c.sub))], on = cs.filter((c) => CX.cols.has(c.id)).length;
    return det("g:" + g, `<b>${esc(gl)}</b> <span class="muted">${on ? `${on} on` : ""}</span>`, subs.map((sb) => { const sc = cs.filter((c) => c.sub === sb), son = sc.filter((c) => CX.cols.has(c.id)).length;
      return det(`s:${g}:${sb}`, `${esc(sb)} <button type="button" class="btn" style="padding:0 5px;font-size:.75rem" data-cx-all="${g}|${sb}">${son === sc.length ? "none" : "all"}</button>`, sc.map(leaf).join("")); }).join("")); }).join("");
  const sub = [...byTA].map(([ta, rs]) => { const n = rs.filter((r) => !CX.off.has(r.k)).length;
    return det("t:" + ta, `<label style="display:inline"><input type="checkbox" data-cx-ta="${esc(ta)}" ${n === rs.length ? "checked" : ""} ${n && n < rs.length ? 'data-mixed="1"' : ""}> <b>${esc(ta)}</b></label> <span class="muted">(${rs.reduce((a, r) => a + (subCount(r.k) ?? r.g.suburbs.length), 0)})</span>`,
      rs.map((r) => `<label style="display:flex;gap:6px;align-items:center;margin:2px 0"><input type="checkbox" data-cx-reg="${esc(r.k)}" ${CX.off.has(r.k) ? "" : "checked"}><span style="width:9px;height:9px;border-radius:50%;background:${r.col};flex:none"></span>${esc(regLabel(r.k, r.g.label))}</label>`).join("")); }).join("");
  const st = studyOf_ && studyOf_();
  return `${det("src", "<b>Data sources</b>", src)}
    ${det("sub", `<b>Sub-samples</b> <span class="muted">${esc(st ? st.name : "loaded regions")}</span>`, sub + `<label style="display:flex;gap:6px;margin:6px 0 0"><input type="checkbox" id="cx-housing" ${CX.housing ? "checked" : ""}> Only suburbs with housing</label>`)}
    ${cxAddTreeHTML(det)}
    <p class="small muted" style="margin-top:8px">Tick data to add columns; untick regions to leave them out. Click ${infoI()} on a column for where it comes from.</p>`;
}
function cxAboutHTML() {
  const c = CX_BY[CX.about]; if (!c) return `<p class="small muted">Click ${infoI()} on a column heading to see where its data comes from.</p>`;
  const regs = cxRegions().filter((r) => !CX.off.has(r.k));
  const pulled = regs.map((r) => { const g = r.g, cells = Object.values(g.climate_cells || {}), months = cells.flatMap((x) => x.months || []).sort();
    const when = c.group === "climate" ? (months.length ? `months ${months[0]} to ${months[months.length - 1]}` : "no climate yet")
      : c.group === "census" ? `census ${c.sub}; suburb figures rebuilt ${g.published_at ? g.published_at.slice(0, 10) : "–"}`
      : c.group === "imagery" ? `capture ${g.capture_id || "–"}${g.cap_date ? ` (${g.cap_date})` : ""}; published ${g.published_at ? g.published_at.slice(0, 10) : "–"}`
      : `published ${g.published_at ? g.published_at.slice(0, 10) : "–"}`;
    return `<li>${esc(regLabel(r.k, g.label))}: ${esc(when)}</li>`; }).join("");
  const kind = { count: "a count: totals add up across suburbs", mean: "a level per suburb (median or mean)", share: "a percentage of the suburb" }[c.kind];
  return `<h3 style="margin:0 0 4px">${esc(c.label)}</h3>
    <p class="small"><b>Origin</b><br>${c.src.map((k) => srcLink(k)).filter(Boolean).join("<br>")}</p>
    <p class="small"><b>Date pulled</b></p><ul class="small" style="margin:0 0 8px;padding-left:18px">${pulled || "<li>no regions in the sample</li>"}</ul>
    <p class="small"><b>How it's calculated</b><br>${esc(c.calc)}</p>
    <pre class="small" style="white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:6px;margin:4px 0 8px">${esc(c.pseudo)}</pre>
    <p class="small"><b>Type</b>: ${esc(kind)}. ${c.kind === "count" ? "In the Lorenz curve it is shared out as is." : "In the Lorenz curve each suburb's amount is this value × its households (titles), so the curve shows how the total is spread across households."}</p>
    <p class="small muted">Suburbs sharing a climate grid cell share climate values. Values are suburb aggregates only; no single property is shown.</p>`;
}

// ---- the table: naming columns + chosen columns; search, sort, pages of 100, copy (like Excel)
const CX_PAGE = 100;
function cxCols() { return CX_COLS.filter((c) => CX.cols.has(c.id)); }
function cxSorted(rows) {
  if (!CX.sort) return rows.slice().sort((a, b) => a.g.label.localeCompare(b.g.label) || String(mName(a.s)).localeCompare(String(mName(b.s))));
  const c = CX_BY[CX.sort.id], nm = CX_NAME.find((x) => x.id === CX.sort.id);
  return rows.slice().sort((a, b) => { if (nm) return CX.sort.dir * String(nm.text(a)).localeCompare(String(nm.text(b)));
    const x = c.get(a.s), y = c.get(b.s); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return CX.sort.dir * (x - y); });
}
function cxFiltered() { const q = CX.q.trim().toLowerCase(); const r = cxRows(); return q ? r.filter((x) => String(mName(x.s)).toLowerCase().includes(q) || String(x.s.ta || "").toLowerCase().includes(q) || String(x.g.label).toLowerCase().includes(q)) : r; }
function cxTableHTML() {
  const cols = cxCols(), rows = cxSorted(cxFiltered()), pages = Math.max(1, Math.ceil(rows.length / CX_PAGE)); CX.page = Math.min(CX.page, pages - 1);
  const show = rows.slice(CX.page * CX_PAGE, (CX.page + 1) * CX_PAGE);
  const arrow = (id) => CX.sort && CX.sort.id === id ? (CX.sort.dir > 0 ? " ▲" : " ▼") : "";
  const th = (id, label, extra = "", style = "") => `<th class="l" style="position:sticky;top:0;background:var(--panel);z-index:1;white-space:nowrap;${style}"><span data-cx-sort="${id}" style="cursor:pointer" title="Sort">${esc(label)}${arrow(id)}</span>${extra}</th>`;
  const head = CX_NAME.map((c) => th(c.id, c.label)).join("") + cols.map((c) => { const on = CX.sel.includes(c.id);
    return th(c.id, c.label, ` <button type="button" data-cx-about="${c.id}" title="About this data" style="border:0;background:none;cursor:pointer;color:var(--accent);padding:0 2px">${infoI()}</button><label title="Chart this column (up to two)" style="margin-left:2px"><input type="checkbox" data-cx-sel="${c.id}" ${on ? "checked" : ""}></label>`, on ? "box-shadow:inset 0 -3px 0 var(--accent)" : ""); }).join("");
  const body = show.map((x) => `<tr data-cx-row="${esc(x.k + "|" + x.s.linz_id)}" style="cursor:pointer${CX.det === x.k + "|" + x.s.linz_id ? ";outline:2px solid var(--accent);outline-offset:-2px" : ""}" title="Show this suburb's climate detail">${CX_NAME.map((c) => `<td class="l">${c.html(x)}</td>`).join("")}${cols.map((c) => { const v = c.get(x.s); return `<td${CX.sel.includes(c.id) ? ' style="background:var(--accent-soft)"' : ""}>${v == null || !isFinite(v) ? "–" : fmt(v, c.d)}</td>`; }).join("")}</tr>`).join("");
  return `<div class="row small" style="gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 6px">
      <input type="search" id="cx-q" placeholder="Find a suburb, territory or region…" value="${esc(CX.q)}" style="min-width:240px">
      <span class="muted">${fmt(rows.length)} suburbs${cols.length ? ` · ${cols.length} data column${cols.length === 1 ? "" : "s"}` : ""}</span>
      ${pages > 1 ? `<span><button class="btn" type="button" data-cx-page="-1" ${CX.page ? "" : "disabled"}>◀</button> page ${CX.page + 1} of ${pages} <button class="btn" type="button" data-cx-page="1" ${CX.page < pages - 1 ? "" : "disabled"}>▶</button></span>` : ""}
      <button class="btn" type="button" id="cx-copy" title="Copy all matching rows (every page) like Excel: the naming columns plus the data columns">Copy table</button></div>
    ${cols.length ? "" : `<p class="small muted" style="margin:0 0 6px">No data columns yet: tick data sources on the left.</p>`}
    <div class="card scroll" style="max-height:520px;padding:0"><table id="cx-table"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${3 + cols.length}" class="muted">No suburbs in the sample.</td></tr>`}</tbody></table></div>`;
}

// ---- the chart: Lorenz curve (one column) or scatter (two), one point per suburb, coloured by region, tooltip on hover
function cxChartHTML() {
  const sel = CX.sel.map((id) => CX_BY[id]).filter(Boolean);
  const tabs = `<div class="row small" style="gap:6px;margin-bottom:4px"><span class="muted">Chart</span><button class="btn ${CX.chart === "lorenz" ? "primary" : ""}" type="button" data-cx-chart="lorenz">Lorenz curve</button><button class="btn ${CX.chart === "scatter" ? "primary" : ""}" type="button" data-cx-chart="scatter">Scatter</button></div>`;
  if (!sel.length) return tabs + `<div class="card"><p class="small muted">No column selected. Tick the box in a column heading to chart it: one column draws a Lorenz curve, two columns a scatter (first on x, second on y).</p></div>`;
  const rows = cxFiltered(), regs = cxRegions().filter((r) => !CX.off.has(r.k));
  const legend = `<div class="legend small" style="margin-top:4px">${regs.map((r) => `<span style="margin-right:10px;white-space:nowrap"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${r.col};margin-right:5px;vertical-align:-1px"></span>${esc(regLabel(r.k, r.g.label))}</span>`).join("")}</div>`;
  const W = 640, H = 360, L = 56, R = 26, T = 12, B = 40;
  const pt = (x, y, x0, x1, y0, y1) => [L + (W - L - R) * (x - x0) / ((x1 - x0) || 1), T + (H - T - B) * (1 - (y - y0) / ((y1 - y0) || 1))];
  const ticks = (a, b, n = 4) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(CX.chart === "scatter" && sel.length > 1 ? `Scatter of ${sel[1].label} against ${sel[0].label}` : `Lorenz curve of ${sel[0].label}`)}" id="cx-svg" style="width:100%;height:auto">`;
  const axes = (xs, ys, xl, yl, fx, fy) => { let s = "";
    for (const v of ys) { const [, y] = pt(0, v, 0, 1, ys[0], ys[ys.length - 1]); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fy(v)}</text>`; }
    for (const v of xs) { const [x] = pt(v, 0, xs[0], xs[xs.length - 1], 0, 1); s += `<text x="${x}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--muted)">${fx(v)}</text>`; }
    return s + `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--ink)">${esc(xl)}</text><text x="14" y="${(T + H - B) / 2}" text-anchor="middle" font-size="12" fill="var(--ink)" transform="rotate(-90 14 ${(T + H - B) / 2})">${esc(yl)}</text>`; };
  const dot = (x, y, r, txt) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${r.col}" stroke="var(--panel)" stroke-width="1.5" data-cx-tip="${esc(txt)}"><title>${esc(txt)}</title></circle>`;
  let note = "";
  if (CX.chart === "scatter" && sel.length > 1) {
    const [cx, cy] = sel, v = rows.map((r) => ({ r, x: cx.get(r.s), y: cy.get(r.s) })).filter((p) => p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y));
    if (!v.length) return tabs + `<div class="card"><p class="small muted">No suburb has both values.</p></div>`;
    const nice = (a, b) => { if (a === b) { a -= 1; b += 1; } const pad = (b - a) * 0.05; return [a - pad, b + pad]; };
    const [x0, x1] = nice(Math.min(...v.map((p) => p.x)), Math.max(...v.map((p) => p.x))), [y0, y1] = nice(Math.min(...v.map((p) => p.y)), Math.max(...v.map((p) => p.y)));
    svg += axes(ticks(x0, x1), ticks(y0, y1), cx.label, cy.label, (t) => fmt(t, cx.d), (t) => fmt(t, cy.d));
    for (const p of v) { const [x, y] = pt(p.x, p.y, x0, x1, y0, y1); svg += dot(x, y, p.r, `${mName(p.r.s)} · ${regLabel(p.r.k, p.r.g.label)}\n${cx.short}: ${fmt(p.x, cx.d)}\n${cy.short}: ${fmt(p.y, cy.d)}`); }
    note = `${fmt(v.length)} suburbs with both values.`;
  } else {
    if (CX.chart === "scatter") note = "Scatter needs two columns: tick a second one. Showing the Lorenz curve of the first. ";
    const c = sel[0], v = rows.map((r) => { const val = c.get(r.s), w = cxW(r); return val == null || !isFinite(val) || val < 0 ? null : { r, w, a: c.kind === "count" ? val : val * w, val }; }).filter(Boolean)
      .sort((p, q) => p.a / p.w - q.a / q.w);
    const W0 = v.reduce((t, p) => t + p.w, 0), A0 = v.reduce((t, p) => t + p.a, 0);
    if (!v.length || !A0) return tabs + `<div class="card"><p class="small muted">No values to draw for ${esc(c.label)}.</p></div>`;
    svg += axes(ticks(0, 1), ticks(0, 1), "Cumulative share of households (titles), suburbs ordered by value per household", `Cumulative share of ${c.kind === "count" ? c.short : c.short + " × households"}`, (t) => Math.round(t * 100) + "%", (t) => Math.round(t * 100) + "%");
    const [ex0, ey0] = pt(0, 0, 0, 1, 0, 1), [ex1, ey1] = pt(1, 1, 0, 1, 0, 1);
    svg += `<line x1="${ex0}" y1="${ey0}" x2="${ex1}" y2="${ey1}" stroke="var(--muted)" stroke-dasharray="4 4"><title>Line of equality</title></line>`;
    let cw = 0, ca = 0, gini = 0; const pts = [[0, 0]];
    for (const p of v) { const pw = cw, pa = ca; cw += p.w / W0; ca += p.a / A0; gini += (cw - pw) * (ca + pa); pts.push([cw, ca]); p.cx = cw; p.cy = ca; }
    gini = 1 - gini;
    svg += `<polyline fill="none" stroke="var(--ink)" stroke-width="2" points="${pts.map(([x, y]) => pt(x, y, 0, 1, 0, 1).map((n) => n.toFixed(1)).join(",")).join(" ")}"/>`;
    for (const p of v) { const [x, y] = pt(p.cx, p.cy, 0, 1, 0, 1); svg += dot(x, y, p.r, `${mName(p.r.s)} · ${regLabel(p.r.k, p.r.g.label)}\n${c.short}: ${fmt(p.val, c.d)}\nhouseholds (titles): ${fmt(p.w)}\ncumulative: ${Math.round(p.cx * 100)}% of households, ${Math.round(p.cy * 100)}% of the total`); }
    note += `Gini ${gini.toFixed(3)} over ${fmt(v.length)} suburbs (0 = spread evenly across households, 1 = all in one suburb). The dashed line is perfect equality.`;
  }
  return tabs + `<div class="card" style="position:relative">${svg}</svg><div id="cx-tip" class="small" style="position:absolute;display:none;pointer-events:none;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:4px 8px;white-space:pre;box-shadow:0 2px 8px rgba(0,0,0,.15);z-index:5"></div>${legend}<p class="small muted" style="margin:4px 0 0">${esc(note)}</p></div>`;
}

// ---- suburb detail: climate for any suburb of the sample (click its row); replaces the old single-region section
function cxDetailHTML() {
  const x = CX.det && cxRows().find((r) => r.k + "|" + r.s.linz_id === CX.det);
  if (!x) return `<p class="small muted">Click a suburb in the table to see its climate in detail: monthly averages, daily rain and temperature since July 2024, and February / June values by year.</p>`;
  const s = x.s, cell = (x.g.climate_cells || {})[s.grid], sharing = x.g.suburbs.filter((o) => o.grid && o.grid === s.grid).length;
  const head = `<div class="row" style="justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px"><h3 style="margin:0">${esc(mName(s))} <span class="muted small">${esc(s.ta || x.g.ta || "")} · ${esc(regLabel(x.k, x.g.label))}</span></h3>
    <span class="small muted">${s.grid ? `Climate grid cell ${esc(s.grid)} · shared by ${sharing} suburb${sharing === 1 ? "" : "s"} in this region` : "No climate cell"} · <button class="btn" type="button" data-cx-close style="padding:0 6px">Close</button></span></div>`;
  if (!cell || !cell.months || !cell.months.length) return `<div class="card">${head}<p class="small muted">No climate stored for this suburb yet.</p></div>`;
  const mn = "JFMAMJJASOND".split(""), last = cell.months[cell.months.length - 1].slice(0, 4), first = cell.months[0].slice(0, 4);
  const clim = Array.from({ length: 12 }, (_, m) => { const idx = cell.months.map((d, i) => [d, i]).filter(([d]) => +d.slice(5, 7) === m + 1).map(([, i]) => i);
    const av = (a) => idx.reduce((t, i) => t + (a[i] || 0), 0) / Math.max(1, idx.length); return { rain: av(cell.rain), et0: av(cell.et0) }; });
  const dd = cell.daily || { rain: [], tmax: [], start: "" }, st0 = new Date((dd.start || "2024-07-01") + "T00:00:00"), ticks = [];
  for (let i = 0; i < dd.rain.length; i++) { const d = new Date(st0.getTime() + i * 864e5); if (d.getDate() === 1 && d.getMonth() % 3 === 0) ticks.push([i, d.toLocaleDateString("en-NZ", { month: "short", year: "2-digit" })]); }
  const seas = (s.climate_seasonal || []).slice(-12);
  return `<div class="card">${head}
    <div class="grid g2" style="margin-top:8px">
      <div><h4 style="margin:4px 0">Monthly averages ${esc(first)}–${esc(last)}</h4>${bars(clim.map((c, i) => ({ v: c.rain, label: mn[i] + " rain mm", short: mn[i] })), { label: "Monthly rain with ET0 line", line: clim.map((c) => ({ v: c.et0 })), h: 190 })}
        <div class="legend small"><i style="background:var(--rain)"></i>rain mm <i style="background:var(--et0)"></i>reference evapotranspiration (ET₀) mm</div></div>
      <div>${dd.rain.length ? `<h4 style="margin:4px 0">Daily rain since ${esc(dd.start)}</h4>${line(dd.rain, { label: "Daily rain", color: "var(--rain)", bars: true, ticks, h: 150 })}
        <h4 style="margin:6px 0 4px">Daily maximum temperature °C</h4>${line(dd.tmax, { label: "Daily max temperature", color: "var(--temp)", ticks, h: 120 })}` : '<p class="small muted">No daily values stored.</p>'}</div></div>
    ${seas.length ? `<h4 style="margin:10px 0 4px">February (summer) and June (winter) by year</h4><div class="scroll"><table class="small"><thead><tr><th class="l">Year</th><th>Feb rain mm</th><th>Feb ET₀ mm</th><th>Feb deficit mm</th><th>Feb °C</th><th>Jun rain mm</th><th>Jun ET₀ mm</th><th>Jun °C</th></tr></thead><tbody>
      ${seas.map((r) => `<tr><td class="l">${r.year}</td><td>${fmt(r.rain_mm_summer_feb)}</td><td>${fmt(r.et0_mm_summer_feb)}</td><td>${fmt(r.deficit_mm_summer_feb)}</td><td>${fmt(r.tmean_c_summer_feb, 1)}</td><td>${fmt(r.rain_mm_winter_jun)}</td><td>${fmt(r.et0_mm_winter_jun)}</td><td>${fmt(r.tmean_c_winter_jun, 1)}</td></tr>`).join("")}</tbody></table></div>
      <p class="small muted" style="margin:4px 0 0">Deficit = ET₀ − rain for the month: positive means outdoor watering pressure. Source: Open-Meteo (ERA5), per grid cell.</p>` : ""}</div>`;
}
document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("[data-cx-close]")) { CX.det = null; cxRedraw(["tbl"]); } });
// ---- the tab
const cxCountText = () => { const r = cxRegions(), a = r.filter((x) => x.added).length; return `(${fmt(r.reduce((t, x) => t + (subCount(x.k) ?? x.g.suburbs.length), 0))} suburbs in ${r.length} region${r.length === 1 ? "" : "s"}${a ? `, ${a} added` : ""})`; };
V.context = (...a) => {
  const regs = cxRegions(), st = studyOf_ && studyOf_();
  if (!regs.length) return `<h1>6 · Context</h1><p class="lead">${st ? `No region of the study <b>${esc(st.name)}</b> is loaded yet.` : "No region is loaded yet."} Load regions on <b>1 · Overview</b> to explore their census, climate, LINZ and imagery data here.</p>`;
  return `<h1>6 · Context</h1><p class="lead">Census, climate, LINZ and imagery figures for every suburb in ${st ? `the study <b>${esc(st.name)}</b>` : "the loaded regions"} <span id="cx-count">${cxCountText()}</span>. Choose data and sub-samples on the left; tick a column to chart it.</p>
    <div style="display:grid;grid-template-columns:minmax(220px,270px) minmax(0,1fr);gap:12px;align-items:start">
      <aside class="card" style="position:sticky;top:8px;max-height:calc(100vh - 24px);overflow:auto">
        <div class="row" style="gap:4px;margin-bottom:6px" role="tablist"><button class="btn ${CX.pane === "nav" ? "primary" : ""}" type="button" role="tab" aria-selected="${CX.pane === "nav"}" data-cx-pane="nav">Navigate</button><button class="btn ${CX.pane === "about" ? "primary" : ""}" type="button" role="tab" aria-selected="${CX.pane === "about"}" data-cx-pane="about">About${CX.about ? "" : ""}</button></div>
        <div id="cx-left">${CX.pane === "about" ? cxAboutHTML() : cxTreeHTML()}</div></aside>
      <div style="min-width:0"><div id="cx-chart">${cxChartHTML()}</div><div id="cx-tbl" style="margin-top:12px">${cxTableHTML()}</div><div id="cx-detail" style="margin-top:12px">${cxDetailHTML()}</div></div>
    </div>`;
};
// partial redraws keep the page (and the search box) where it is
function cxRedraw(parts = ["left", "chart", "tbl"]) {
  if (stage !== "context") return;
  if (parts.includes("left")) { const el = $("#cx-left"); if (el) el.innerHTML = CX.pane === "about" ? cxAboutHTML() : cxTreeHTML(); document.querySelectorAll("[data-cx-pane]").forEach((b) => { const on = b.dataset.cxPane === CX.pane; b.classList.toggle("primary", on); b.setAttribute("aria-selected", on); }); }
  if (parts.includes("chart")) { const el = $("#cx-chart"); if (el) el.innerHTML = cxChartHTML(); }
  if (parts.includes("tbl")) { const el = $("#cx-tbl"); if (el) el.innerHTML = cxTableHTML(); }
  if (parts.includes("tbl") || parts.includes("detail")) { const el = $("#cx-detail"); if (el) el.innerHTML = cxDetailHTML(); }
  { const el = $("#cx-count"); if (el) el.textContent = cxCountText(); }
  document.querySelectorAll("[data-mixed]").forEach((i) => { i.indeterminate = true; });
}
document.addEventListener("click", (e) => {
  const t = e.target; if (!t || !t.closest || stage !== "context") return;
  const c = (sel) => t.closest(sel);
  let b;
  if ((b = c("[data-cx-row]")) && !t.closest("a,button,input,label")) { CX.det = CX.det === b.dataset.cxRow ? null : b.dataset.cxRow; cxRedraw(["tbl"]);
    const d = $("#cx-detail"); if (d && CX.det) d.scrollIntoView({ behavior: "smooth", block: "nearest" }); return; }
  if ((b = c("[data-cx-add]"))) { const id = b.dataset.cxAdd;
    if (CX.extra.has(id)) { CX.extra.delete(id); CX.off.delete(id); } else { CX.extra.add(id); ensureRegion(id).then(() => cxRedraw()).catch((err) => toastMsg("Not loaded: " + err.message)); }
    cxSave(); return cxRedraw(); }
  if ((b = c("[data-cx-pane]"))) { CX.pane = b.dataset.cxPane; return cxRedraw(["left"]); }
  if ((b = c("[data-cx-about]"))) { e.preventDefault(); CX.about = b.dataset.cxAbout; CX.pane = "about"; return cxRedraw(["left"]); }
  if ((b = c("[data-cx-sort]"))) { const id = b.dataset.cxSort; CX.sort = CX.sort && CX.sort.id === id ? (CX.sort.dir > 0 ? { id, dir: -1 } : null) : { id, dir: 1 }; CX.page = 0; cxSave(); return cxRedraw(["tbl"]); }
  if ((b = c("[data-cx-page]"))) { CX.page = Math.max(0, CX.page + +b.dataset.cxPage); return cxRedraw(["tbl"]); }
  if ((b = c("[data-cx-chart]"))) { CX.chart = b.dataset.cxChart; cxSave(); return cxRedraw(["chart"]); }
  if ((b = c("[data-cx-all]"))) { e.preventDefault(); const [g, sb] = b.dataset.cxAll.split("|"), cs = CX_COLS.filter((x) => x.group === g && x.sub === sb), all = cs.every((x) => CX.cols.has(x.id));
    for (const x of cs) { if (all) { CX.cols.delete(x.id); CX.sel = CX.sel.filter((s) => s !== x.id); } else CX.cols.add(x.id); } cxSave(); return cxRedraw(); }
  if (t.id === "cx-copy") { const cols = [...CX_NAME, ...cxCols().map((x) => ({ label: x.label, num: true, text: (r) => { const v = x.get(r.s); return v == null || !isFinite(v) ? "" : +(+v).toFixed(x.d); } }))];
    const rows = cxSorted(cxFiltered()), { tsv, html } = bgClip(cols, rows);
    (async () => { let ok = false; try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([tsv], { type: "text/plain" }) })]); ok = true; } catch (_) { try { await navigator.clipboard.writeText(tsv); ok = true; } catch (__) { ok = false; } }
      toastMsg(ok ? `Copied ${rows.length} suburbs × ${cols.length} columns` : "Copy failed: the browser blocked clipboard access"); })();
  }
});
document.addEventListener("toggle", (e) => { const d = e.target; if (d && d.dataset && d.dataset.cxOpen) { if (d.open) CX.open.add(d.dataset.cxOpen); else CX.open.delete(d.dataset.cxOpen); cxSave(); } }, true);
document.addEventListener("change", (e) => {
  const t = e.target; if (!t || stage !== "context" || !t.dataset) return;
  if (t.dataset.cxCol) { const id = t.dataset.cxCol; if (t.checked) CX.cols.add(id); else { CX.cols.delete(id); CX.sel = CX.sel.filter((s) => s !== id); } cxSave(); return cxRedraw(); }
  if (t.dataset.cxSel) { const id = t.dataset.cxSel; CX.sel = t.checked ? [...CX.sel.filter((s) => s !== id), id].slice(-2) : CX.sel.filter((s) => s !== id); if (CX.sel.length === 2 && t.checked) CX.chart = "scatter"; cxSave(); return cxRedraw(["chart", "tbl"]); }
  if (t.dataset.cxReg) { if (t.checked) CX.off.delete(t.dataset.cxReg); else CX.off.add(t.dataset.cxReg); CX.page = 0; cxSave(); return cxRedraw(); }
  if (t.dataset.cxTa) { const ks = cxRegions().filter((r) => (r.g.ta || "–") === t.dataset.cxTa).map((r) => r.k); for (const k of ks) { if (t.checked) CX.off.delete(k); else CX.off.add(k); } CX.page = 0; cxSave(); return cxRedraw(); }
  if (t.id === "cx-housing") { CX.housing = t.checked; CX.page = 0; cxSave(); return cxRedraw(); }
});
document.addEventListener("input", (e) => { if (e.target && e.target.id === "cx-q") { CX.q = e.target.value; CX.page = 0; const pos = e.target.selectionStart; cxRedraw(["chart", "tbl"]); const q = $("#cx-q"); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (_) { /* search inputs */ } } } });
// tooltip: follows the pointer over a point
document.addEventListener("mousemove", (e) => {
  const tip = $("#cx-tip"); if (!tip) return; const p = e.target && e.target.closest && e.target.closest("[data-cx-tip]");
  if (!p) { tip.style.display = "none"; return; }
  const box = tip.parentElement.getBoundingClientRect(); tip.textContent = p.dataset.cxTip; tip.style.display = "block";
  const x = e.clientX - box.left + 12, y = e.clientY - box.top + 12; tip.style.left = Math.min(x, box.width - tip.offsetWidth - 4) + "px"; tip.style.top = y + "px";
});
