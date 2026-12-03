// ---------------------------------------------------------------- every table on DTable (docs/SPEC.md section 50)
"use strict";
// statistics the tables and the comparison chart share (Explore's extra ones included)
const SUB_STATS = { sections: { id: "sections", label: "Residential sections", d: 0, src: "LINZ", get: (s) => s.sections }, pools: { id: "pools", label: "Pools detected", d: 0, src: "Imagery", get: (s) => s.pools } };
Object.assign(M, RG_EXTRA, SUB_STATS);
const statCols = (ids) => ids.map((id) => M[id]).filter(Boolean).map((m) => ({ id: m.id, label: m.label, num: true, d: m.d, get: (r) => { const v = m.get(r.s || r); return v == null || !isFinite(v) ? null : +v; } }));

// ---- Explore → Region detail → Suburb metadata: sort, filter, group (colours the region map), Ctrl+click columns / rows → Add to chart
const SM = { sel: jget("sm-sel", []) };
const SM_STATS = ["sections", "pools", "PoolDensity", "PoolsPer100", "PercPool", "PoolArea", "LotSize", "Footprint", "Unbuilt", "GardSize", "GardPct", "ImperviousProxy", "HhSize", "Income", "Owner", "BRooms", "PctDetached", "PctJoined", "Rain", "ET0", "Temp"];
M.PoolArea = M.PoolArea || { id: "PoolArea", label: "Median pool m²", d: 1, src: "Imagery", get: (s) => s.PoolArea };
M.Unbuilt = M.Unbuilt || { id: "Unbuilt", label: "Median unbuilt m²", d: 0, src: "LINZ", get: (s) => s.Unbuilt };
function subMetaSpec() {
  const g = D.regions[region] || { suburbs: [] };
  return { cols: [{ id: "name", label: "Suburb", naming: true, get: (s) => mName(s), html: (s) => `<b>${esc(mName(s))}</b>` }, { id: "ta", label: "Territory", naming: true, get: (s) => s.ta || g.ta || "" },
      ...SM_STATS.map((id) => M[id]).filter(Boolean).map((m) => ({ id: m.id, label: m.label, num: true, d: m.d, get: (s) => { const v = m.get(s); return v == null || !isFinite(v) ? null : +v; } }))],
    rows: g.suburbs.filter(resident),
    opts: { rowId: (s) => s.linz_id, rowAttrs: (s) => `data-rgloc="${s.linz_id}" style="cursor:pointer" title="Click: show on the region map; Ctrl+click: select for the chart"`, copy: true, maxHeight: 520,
      selectable: true, sel: SM.sel, onSel: (ids) => { SM.sel = ids; store.set("sm-sel", JSON.stringify(ids)); },
      onChart: (cols, rows) => chartFromTable(cols, rows.map((s) => s.linz_id)),
      onChange: () => { const c = $("#rgmap"); if (c) c.outerHTML = rgnMapHTML(); } } };
}
// selected columns become the chart's x then y; selected rows (or group members) become the suburbs shown
function chartFromTable(cols, ids) {
  const nums = cols.filter((id) => M[id]); if (nums[0]) EXS.x = nums[0]; if (nums[1]) EXS.y = nums[1]; store.set("sx", EXS.x); store.set("sy", EXS.y);
  EXS.only = ids.length ? new Set(ids) : null; SELV.tab = "compare"; store.set("ex-tab", "compare");
  const c = $("#ex-compare"); if (c) { c.outerHTML = exScatterHTML(); const n = $("#ex-compare"); if (n && n.scrollIntoView) n.scrollIntoView({ behavior: "smooth", block: "center" }); }
  toastMsg(`Chart: ${M[EXS.x] ? M[EXS.x].label : EXS.x} × ${M[EXS.y] ? M[EXS.y].label : EXS.y}${ids.length ? `, ${ids.length} suburb${ids.length === 1 ? "" : "s"}` : ""}`);
}
// (the Suburb metadata table is merged into Summary tables → Suburbs: docs/SPEC.md section 57)
// the comparison chart: the statistics the tables offer, limited to chosen suburbs when the table sent some
{ const _x = exScatterHTML; exScatterHTML = function () {
    const keep = METRICS.slice(); METRICS.push(...[...Object.values(RG_EXTRA), ...Object.values(SUB_STATS)].filter((m) => !keep.includes(m)));
    let h; try { h = _x(); } finally { METRICS.splice(0, METRICS.length, ...keep); }
    if (!EXS.only) return h;
    // the table's selected suburbs: ringed and on top; the others faded
    h = h.replace(/<circle ([^>]*?)data-ex-id="(\d+)">/g, (m, a, id) => EXS.only.has(+id) ? `<circle ${a.replace(/fill-opacity="[^"]*"/, 'fill-opacity="1"').replace(/stroke="[^"]*"/, 'stroke="var(--ink)"').replace(/stroke-width="[^"]*"/, 'stroke-width="2.5"')}data-ex-id="${id}">` : `<circle ${a.replace(/fill-opacity="[^"]*"/, 'fill-opacity=".18"')}data-ex-id="${id}">`);
    return h.replace(/(<\/svg>)/, `$1<p class="small" style="margin:4px 0 0">${EXS.only.size} suburb${EXS.only.size === 1 ? "" : "s"} selected in the table (ringed) · <button type="button" class="btn" data-ex-all style="padding:0 6px">Clear selection</button></p>`); }; }
document.addEventListener("click", (e) => { if (!e.target || !e.target.closest || !e.target.closest("[data-ex-all]")) return; EXS.only = null; const c = $("#ex-compare"); if (c) c.outerHTML = exScatterHTML(); });
// the region map takes its colours from the suburb table's grouping when a statistic column is grouped
{ const _r = rgnMapHTML; rgnMapHTML = function () {
    const grp = (DT.st["tbl-sub"] || {}).group, gm = grp && M[grp.id] && grp.method !== "value" ? M[grp.id] : null;
    if (!gm || !D.regions[region]) return _r();
    const keepMetric = store.get("metric", "PercPool"); store.set("metric", gm.id);
    const keepShade = rgShade;
    rgShade = (vals, method, d, theme) => { const e = dtEdges(vals.filter((x) => x != null), grp), n = e.length + 1, cs = getComputedStyle(document.documentElement);
      const base = RG_RAMPS[theme] || [1, 2, 3, 4, 5].map((i) => cs.getPropertyValue(`--s${i}`).trim() || ["#deebf7", "#9ecae1", "#4292c6", "#08519c", "#08306b"][i - 1]);
      const hex = (h2) => (h2.startsWith("#") ? h2 : "#888888").replace("#", "").match(/../g).map((x) => parseInt(x, 16));
      const ramp = Array.from({ length: n }, (_, i) => { const t = n === 1 ? 0.5 : i / (n - 1), p = t * (base.length - 1), a = Math.floor(p), b = Math.min(base.length - 1, a + 1), f2 = p - a, A = hex(base[a]), B = hex(base[b]); return `rgb(${A.map((x, j) => Math.round(x + (B[j] - x) * f2)).join(",")})`; });
      const col = (x) => x == null || !isFinite(x) ? "var(--land)" : ramp[e.filter((t) => x > t).length];
      const lab = (i) => i === 0 ? `≤ ${fmt(e[0], d)}` : i === e.length ? `> ${fmt(e[e.length - 1], d)}` : `${fmt(e[i - 1], d)} – ${fmt(e[i], d)}`;
      return { col, legend: ramp.map((c, i) => `<span class="small" style="white-space:nowrap;margin-right:8px"><i style="display:inline-block;width:12px;height:10px;background:${c};margin-right:3px;vertical-align:-1px"></i>${e.length ? lab(i) : "all"}</span>`).join("") + ` <span class="small muted">(grouped in the Suburbs table: ${esc(gm.label)}, ${esc({ quantile: "percentiles", log: "log-spaced", equal: "equal widths", limits: "set limits" }[grp.method] || grp.method)})</span>` }; };
    try { return _r(); } finally { rgShade = keepShade; store.set("metric", keepMetric); } }; }

// ---- 4 · Imagery: the per-suburb table
imageryTableHTML = function () {
  const g = R(), subs = g.suburbs.filter(resident), sel = subs.find((s) => s.linz_id == store.get("sub-" + region)) || subs[0];
  return dtHTML("imagery", () => ({ cols: ITB_COLS.map(([k, l, d]) => k === "name" ? { id: "name", label: l, naming: true, get: (s) => s.name } : { id: k, label: l, num: true, d: d || 0, get: (s) => s[k] == null || !isFinite(+s[k]) ? null : +s[k] }),
    rows: subs, opts: { rowId: (s) => s.linz_id, rowAttrs: (s) => `data-sel="${s.linz_id}" style="cursor:pointer${s === sel ? ";background:var(--accent-soft)" : ""}"`, copy: true, maxHeight: 560 } }));
};

// ---- Explore: summary tables per provider and per suburb
tablesHTML = function () {
  const ms = tblMetrics(), subs = tblSubs(), st = studyOf_ && studyOf_();
  const missing = st ? (D.index || []).filter((r) => (st.ta_codes || []).includes(r.ta_code) && !D.regions[r.id] && r.status === "published") : [];
  const prov = dtHTML("tbl-prov", () => ({ cols: [{ id: "p", label: "Provider", naming: true, get: (r) => providerLegalName(r.p), html: (r) => `<b title="${esc(r.p)}">${esc(providerLegalName(r.p))}</b>` },
      { id: "regions", label: "Regions", naming: true, get: (r) => r.regions.join("; "), html: (r) => `<span class="small">${esc(r.regions.join(", "))}</span>` },
      { id: "n", label: "Suburbs", num: true, d: 0, get: (r) => r.rows.length }, { id: "sections", label: "Sections", num: true, d: 0, get: (r) => r.sections },
      ...ms.map((m) => ({ id: m.id, label: m.label, num: true, d: m.d, get: (r) => { const a = tblAggregate(r.rows, m); return a ? a.mean : null; } }))],
    rows: providerRows(), opts: { copy: true } }));
  // one Suburbs table (the former Suburb metadata table merged in): the chosen statistics, plus the pool and density ones when
  // all statistics are shown; its row selection is the page's suburb selection (click, Ctrl+click), its grouping colours the
  // region map, and Ctrl+click headings + Add to chart plots the selection
  const extra = TBL.type === "all" ? SM_STATS.filter((id) => M[id] && id !== "sections" && !ms.some((m) => m.id === id)).map((id) => M[id]) : [];
  const sub = dtHTML("tbl-sub", () => ({ cols: [{ id: "name", label: "Suburb", naming: true, get: (r) => mName(r.s), html: (r) => `<b>${esc(mName(r.s))}</b>` },
      { id: "region", label: "Region", naming: true, get: (r) => regLabel(r.k, r.g.label) }, { id: "ta", label: "Territory", naming: true, get: (r) => r.s.ta || r.g.label },
      { id: "prov", label: "Provider", naming: true, get: (r) => r.g.provider ? providerLegalName(r.g.provider) : "" }, { id: "sections", label: "Sections", num: true, d: 0, get: (r) => r.s.sections },
      ...[...ms, ...extra].map((m) => ({ id: m.id, label: m.label, num: true, d: m.d, get: (r) => { const v = m.get(r.s); return v == null || !isFinite(v) ? null : +v; } }))],
    rows: subs, opts: { rowId: (r) => String(r.s.linz_id), rowAttrs: (r) => `data-subpick="${r.s.linz_id}" style="cursor:pointer" title="Click: select this suburb (Region detail shows it); Ctrl+click: add or remove"`,
      copy: true, maxHeight: 520, selectable: true, sel: SM.sel, onSel: (ids) => { SM.sel = ids; store.set("sm-sel", JSON.stringify(ids)); },
      onChart: (cols, rows) => chartFromTable(cols, rows.map((r) => r.s.linz_id)),
      onChange: () => { const c = $("#rgmap"); if (c) c.outerHTML = rgnMapHTML(); } } }));
  return `<h2 id="tbl-top">Summary tables</h2>
    <div class="row" style="margin-bottom:8px"><label class="small">Data type <select id="tbl-type"><option value="all" ${TBL.type === "all" ? "selected" : ""}>All statistics</option>${tblGroups().map((g) => `<option value="${esc(g)}" ${TBL.type === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select></label>
      <span class="small muted">${st ? `Study: ${esc(st.name)}` : "All loaded regions"} · ${fmt(subs.length)} suburbs with residential sections</span>
      ${missing.length ? `<button class="btn" type="button" id="tbl-load">Load ${missing.length} more region${missing.length === 1 ? "" : "s"} of the study</button>` : ""}</div>
    ${tblPickerHTML()}
    <h3>Per provider</h3><p class="small muted">Each figure is the mean over the provider's suburbs, weighted by residential sections.</p>${prov}<p><button class="btn" type="button" data-tbl-dl="provider">Download per-provider CSV</button></p>
    <h3>Suburbs</h3><p class="small muted">Click a suburb to select it (Ctrl+click adds or removes): the data map outlines the selection and Region detail shows only those suburbs. ▾ filters and groups (grouping colours the region map); Ctrl+click headings (x, then y), then <b>Add to chart</b>.</p>${sub}<p><button class="btn" type="button" data-tbl-dl="suburb">Download per-suburb CSV</button></p>`;
};

// ---- Explore: Billing
billingTable = function () {
  if (!BILL.rows) return `<p class="small muted">Loading charges…</p>`;
  if (!BILL.rows.length) return `<p class="small muted">${BILL.err ? "Charges unavailable: " + esc(BILL.err) : "No charges recorded for these regions yet."}</p>${chargeGapsHTML()}`;
  const NUMS = new Set(["fixed", "vol", "thr", "value"]);
  const t = dtHTML("bill-" + BG.view, () => ({ cols: BG_COLS[BG.view].map((c) => ({ id: c.id, label: c.label, naming: !!c.naming, num: NUMS.has(c.id), d: c.id === "thr" ? 0 : 2, get: (x) => { const v = c.text(x); return NUMS.has(c.id) ? (v === "" ? null : +v) : v; }, html: c.html })),
    rows: bgRows(), opts: { rowAttrs: (x) => x.cur ? 'style="background:var(--accent-soft)"' : "", copy: true, selectable: true, sel: [...BG.hi], onSel: (ids) => { BG.hi = new Set(ids); bgSave(); }, maxHeight: 560,
      toolbar: `<span>View <select id="bg-view"><option value="full" ${BG.view === "full" ? "selected" : ""}>Full history (every period, per region)</option><option value="latest" ${BG.view === "latest" ? "selected" : ""}>Latest in study (per provider and territory)</option></select></span>
        <label title="By default only the regions shown in Explore"><input type="checkbox" id="bg-all" ${BG.all ? "checked" : ""}> Show all regions</label>`,
      footer: `<p class="small muted">Drinking-water charges only, by territory. Click a heading to sort (adds to the sort), ▾ to filter, group or move a column, Ctrl+click a heading to select it: <b>Copy table</b> copies the naming columns plus the selected ones (all when none is selected). Thresholds: hover ${infoI()} for what the threshold is.</p>` } }));
  return t + chargeGapsHTML() + estimatorHTML();
};

// ---- 6 · Context: the suburb table (Ctrl+click a heading to chart it; ⓘ for About)
cxTableHTML = function () {
  const cols = cxCols();
  return dtHTML("cx", () => ({ cols: [...CX_NAME.map((c) => ({ id: c.id, label: c.label, naming: true, get: c.text, html: c.html })),
      ...cols.map((c) => ({ id: c.id, label: c.label, num: true, d: c.d, get: (x) => { const v = c.get(x.s); return v == null || !isFinite(v) ? null : +v; },
        head: ` <button type="button" data-cx-about="${c.id}" title="About this data" style="border:0;background:none;cursor:pointer;color:var(--accent);padding:0 2px">${infoI()}</button>` }))],
    rows: cxFiltered(), opts: { rowId: (x) => x.k + "|" + x.s.linz_id, rowAttrs: (x) => `data-cx-row="${esc(x.k + "|" + x.s.linz_id)}" style="cursor:pointer${CX.det === x.k + "|" + x.s.linz_id ? ";outline:2px solid var(--accent);outline-offset:-2px" : ""}"`,
      page: 100, copy: true, maxHeight: 520, selectable: true, sel: CX.sel, onSel: (ids, id) => { CX.sel = ids.filter((x) => CX_BY[x]).slice(-2); if (CX.sel.length === 2) CX.chart = "scatter"; cxSave(); cxRedraw(["chart"]); },
      toolbar: `<input type="search" id="cx-q" placeholder="Find a suburb, territory or region…" value="${esc(CX.q)}" style="min-width:220px">`,
      empty: cols.length ? "No suburbs in the sample." : "No suburbs in the sample.",
      footer: cols.length ? "" : `<p class="small muted" style="margin:4px 0 0">No data columns yet: tick data sources on the left. Ctrl+click a data column's heading to chart it (two for a scatter).</p>` } }));
};
