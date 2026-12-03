// ---------------------------------------------------------------- Explore, streamlined (docs/SPEC.md section 57)
// Sections: Data map & regions (tabs: Data map | Region detail), Billing, Summary tables, Sources.
// One suburb selection for the whole page: click a suburb on the data map, on the region map or in the Suburbs table to select
// it; Ctrl+click (⌘+click) adds or removes. Region detail follows the selection: it zooms to the selected suburbs, draws only
// their pools and gardens, and loads images for them (no suburb list to pick from). Validate's map shares the selection and the
// region caches. Data already in memory is reused rather than downloaded again: the data map's single pools and gardens come
// from the region's lists once Region detail has loaded them, and its aerial imagery from Region detail's tiles; validation
// items are fetched once per region for both labelling and Validate pools; image caches are bounded.
"use strict";

// ---- the selection (suburb LINZ ids as strings; it is also the Suburbs table's row selection)
const SUBSEL = DT.rows["tbl-sub"] = new Set(jget("sub-sel", []).map(String));
const subOf = (id) => { for (const [k, g] of Object.entries(D.regions || {})) { const s = (g.suburbs || []).find((x) => String(x.linz_id) === String(id)); if (s) return { k, g, s }; } return null; };
function subSelIds() {   // selected suburbs, with the members of selected group rows of the Suburbs table
  const out = new Set([...SUBSEL].filter((x) => !String(x).startsWith("g:")));
  if ([...SUBSEL].some((x) => String(x).startsWith("g:")) && DT.cache["tbl-sub"]) for (const r of dtSelectedRows("tbl-sub")) if (r && r.s) out.add(String(r.s.linz_id));
  return [...out];
}
const subSelIn = (k) => new Set(subSelIds().map(Number).filter((id) => (D.regions[k] || { suburbs: [] }).suburbs.some((s) => s.linz_id === id)));
function subSelSet(ids, opts = {}) {
  SUBSEL.clear(); for (const x of ids) SUBSEL.add(String(x));
  subSelChanged(opts);
}
function subSelToggle(id) { id = String(id); if (SUBSEL.has(id)) SUBSEL.delete(id); else SUBSEL.add(id); subSelChanged({}); }
// after a change: the region shown follows the selection, Region detail refocuses, and every view redraws in place
function subSelChanged(opts) {
  store.set("sub-sel", JSON.stringify([...SUBSEL]));
  const ids = subSelIds(), first = ids.length ? subOf(ids[ids.length - 1]) : null;
  RGV.focus = null;   // zoom to the selection at the next draw
  if (first && first.k !== region && !opts.keepRegion) { region = first.k; store.set("region", region); const y = scrollY; render(); scrollTo(0, y); return; }
  subSelRedraw();
}
function subSelRedraw() {
  const bar = $("#subsel-bar"); if (bar) bar.outerHTML = subSelBarHTML();
  const tabs = $("#ex-tabs"); if (tabs) tabs.outerHTML = exTabsHTML();
  const c = $("#rgmap"); if (c) c.outerHTML = rgnMapHTML();
  if (DT.cache["tbl-sub"]) dtRedraw("tbl-sub");
  const svg = $("#mv-map svg"); if (svg && BATCH.view && BATCH.view.id === "ovw") dynLayers(svg, BATCH.view.box);
}
function subSelBarHTML() {
  const ids = subSelIds(), subs = ids.map(subOf).filter(Boolean);
  const chips = subs.slice(0, 12).map(({ s, k }) => `<span class="tag" style="white-space:nowrap">${esc(mName(s))}${Object.keys(D.regions).length > 1 ? ` <span class="muted">· ${esc(regName(k))}</span>` : ""} <button type="button" class="btn" style="padding:0 4px;line-height:1" data-subsel-x="${s.linz_id}" aria-label="Remove ${esc(mName(s))} from the selection">×</button></span>`).join(" ");
  return `<div id="subsel-bar" class="row small" style="gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 8px" role="status">${subs.length
    ? `<b>Selected suburb${subs.length === 1 ? "" : "s"} (${subs.length})</b> ${chips}${subs.length > 12 ? ` <span class="muted">+${subs.length - 12} more</span>` : ""} <button type="button" class="btn" style="padding:0 6px" id="subsel-clear">Clear</button>${EXV.tab !== "region" ? ` <button type="button" class="btn primary" style="padding:0 8px" data-extab2="region">Region detail →</button>` : ` <button type="button" class="btn" style="padding:0 8px" data-extab2="map">← Data map</button>`}`
    : `<span class="muted">Click a suburb on a map or in the Suburbs table to select it; Ctrl+click (⌘+click) adds or removes one. Region detail then shows only the selected suburbs.</span>`}</div>`;
}
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return;
  const x = t.closest("[data-subsel-x]"); if (x) { SUBSEL.delete(String(x.dataset.subselX)); return subSelChanged({ keepRegion: true }); }
  if (t.closest("#subsel-clear")) { SUBSEL.clear(); subSelChanged({ keepRegion: true }); } });

// ---- the map's two modes: Data map | Region detail. One map card: the data map's toolbar has a "Region detail" button (next
// to Data and Reset) that swaps in the region detail map with its settings (map shows, shading, image loading, Pools menu with
// Add pool, Validate pools and Find more pools, refresh, region buttons) and the compare / selected item / validate pane; the
// region map's toolbar has "Data map" to go back. The rest of the overview stays as it is in both modes.
const EXV = { tab: store.get("ex-view", "map") };
function exTabsHTML() { return ""; }
function exTabsHTMLOld() {
  const n = subSelIn(region).size, g = D.regions[region];
  const tab = (id, l) => `<button type="button" role="tab" class="btn ${EXV.tab === id ? "primary" : ""}" aria-selected="${EXV.tab === id}" data-extab2="${id}">${l}</button>`;
  return `<div id="ex-tabs" class="row" role="tablist" aria-label="Data map and region detail" style="gap:4px;margin:0 0 10px">${tab("map", "Data map")}${tab("region", `Region detail${g ? `: ${esc(regLabel(region, g.label))}` : ""}${n ? ` · ${n} suburb${n === 1 ? "" : "s"}` : ""}`)}</div>`;
}
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-extab2]"); if (!b) return; e.preventDefault();
  EXV.tab = b.dataset.extab2; store.set("ex-view", EXV.tab); render();
  const m = $(EXV.tab === "region" ? "#rgmap" : "#datamap"); if (m) { const hh = (document.querySelector("header") || {}).offsetHeight || 0; scrollTo({ top: m.getBoundingClientRect().top + scrollY - hh - 56 }); } });
// end of the <div> that opens at i (balanced)
function divEnd(h, i) { let depth = 0; const re = /<div\b|<\/div>/g; re.lastIndex = i; let m;
  while ((m = re.exec(h))) { depth += m[0] === "</div>" ? -1 : 1; if (depth === 0) return m.index + 6; } return -1; }
const EX_RD_BTN = `<button class="btn" type="button" data-extab2="region" title="Region detail: the selected suburbs (or the region) with pools, gardens, imagery, Add pool, Validate pools and Find more pools">Region detail</button>`;
// the data map's toolbar: + − Data Reset, then Region detail
{ const f = drawDataMap; drawDataMap = async function () { await f(); const row = $("#mv-map .zmap > .row"); if (row && !row.querySelector('[data-extab2="region"]')) row.insertAdjacentHTML("beforeend", EX_RD_BTN); }; }
exploreNavHTML = function () {
  const items = [["ex-overview", "Data map & regions"], ["ex-billing", "Billing"], ["tbl-top", "Summary tables"], ["ex-sources", "Sources"]];
  return `<nav class="exnav" aria-label="Explore sections">${items.map(([id, l]) => `<a href="#${id}">${esc(l)}</a>`).join("")}</nav>`;
};
// the page, rearranged from the parts the earlier layers build (only the active tab's maps are drawn)
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a); if (!D.regions[region]) return h;
    const OV = '<div id="ex-overview">', iOv = h.indexOf(OV), iBill = h.indexOf('<h2 id="ex-billing">'), iSrc = h.indexOf('<h2 id="ex-sources">'),
      iHr = h.indexOf('<hr style="margin:24px 0', iSrc), RH = '<h2 id="ex-region">Region detail</h2>', iReg = h.indexOf(RH), iTbl = h.indexOf('<h2 id="tbl-top">');
    if ([iOv, iBill, iSrc, iHr, iReg, iTbl].some((i) => i < 0) || !(iOv < iBill && iBill < iSrc && iSrc < iHr && iHr < iReg && iReg < iTbl)) return h;
    const head = h.slice(0, iOv), overview = h.slice(iOv + OV.length, iBill).replace("<h2>Data overview</h2>", ""),
      billing = h.slice(iBill, iSrc), srcEnd = h.lastIndexOf("</div>", iHr), sources = h.slice(iSrc, srcEnd),
      tables = h.slice(iTbl); let regionPart = h.slice(iReg + RH.length, iTbl);
    const iSm = regionPart.indexOf("<h2>Suburb metadata</h2>"); if (iSm >= 0) regionPart = regionPart.slice(0, iSm);   // merged into Summary tables → Suburbs
    let body = overview;
    if (EXV.tab === "region") {   // the data map card is swapped for Region detail, in place
      const i0 = overview.indexOf('<div class="card" id="datamap"'), i1 = i0 < 0 ? -1 : divEnd(overview, i0);
      body = i1 > 0 ? overview.slice(0, i0) + `<div id="ex-region">${regionPart}</div>` + overview.slice(i1) : `<div id="ex-region">${regionPart}</div>` + overview; }
    return head + `${OV}<h2>Data map &amp; regions</h2>${subSelBarHTML()}<div id="ex-tabbody">${body}</div></div>`
      + `<hr style="margin:24px 0;border:0;border-top:1px solid var(--line)">` + billing + tables + sources; }; }

// ---- the data map: click selects, Ctrl+click adds; selected suburbs are outlined
document.addEventListener("click", (e) => {
  const p = e.target && e.target.closest && e.target.closest("#mv-map [data-mvsub]"); if (!p || window._dragMoved) return;
  const ids = (p.dataset.mvset || p.dataset.mvsub).split(",").filter(Boolean);
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); const all = ids.every((id) => SUBSEL.has(String(id)));
    for (const id of ids) all ? SUBSEL.delete(String(id)) : SUBSEL.add(String(id)); return subSelChanged({ keepRegion: true }); }
  SUBSEL.clear(); for (const id of ids) SUBSEL.add(String(id)); store.set("sub-sel", JSON.stringify([...SUBSEL])); RGV.focus = null;   // the map's own handler switches the region and re-renders
}, true);
{ const f = dynLayers; dynLayers = function (svg, box) { f(svg, box); if (!svg || !svg.isConnected) return;
    let g = svg.querySelector("#mv-selx"); if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "mv-selx"; g.style.pointerEvents = "none"; svg.appendChild(g); }
    g.innerHTML = subSelIds().map(subOf).filter((x) => x && Array.isArray(x.s.geom)).map(({ s }) => `<path d="${pathD(s.geom)}" fill="none" stroke="#e34948" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`).join(""); }; }

// ---- Region detail follows the selection
rgScopeUI = function () {
  const n = subSelIn(RGV.k).size;
  return `<span class="small">${n ? `Showing <b>${n} selected suburb${n === 1 ? "" : "s"}</b>: images load for ${n === 1 ? "it" : "them"} only` : "Showing the whole region: click suburbs (Ctrl+click to add) to focus on them"}</span>`;
};
{ const f = rgnMapHTML; rgnMapHTML = function () {
    const k = region, g = D.regions[k]; if (!g) return f();
    const sel = subSelIn(k); RGV.chosen[k] = sel; RGV.scope = sel.size ? "chosen" : "all";
    const key = k + ":" + [...sel].sort().join(",");
    if (RGV.focus !== key) { RGV.focus = key;   // zoom to the selected suburbs (or the whole region)
      const bs = g.suburbs.filter((s) => sel.has(s.linz_id) && Array.isArray(s.geom)).map(bboxOf);
      if (bs.length) { const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])), x1 = Math.max(...bs.map((b) => b[0] + b[2])), y1 = Math.max(...bs.map((b) => b[1] + b[3])), pad = Math.max(x1 - x0, y1 - y0) * 0.12 + 50;
        RGV.box = [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad]; if (RGV.k !== k) { RGV.k = k; } }
      else if (RGV.k === k) RGV.box = null; }
    const h = f(); if (stage !== "explore") return h;
    return h.replace(/(data-zoom="reset">Reset<\/button>)/, `$1<button class="btn" type="button" data-extab2="map" title="Back to the data map (all regions, statistics and layers)">Data map</button>`); }; }
// the suburbs as click targets; the unselected ones faded, the selected ones outlined; pools and gardens of the selection only
const RGF = { key: null, greens: null };
{ const f = rgnLayers; rgnLayers = function (svg, box) {
    const k = RGV.k, g = D.regions[k], d = rgData(k), sel = subSelIn(k);
    if (!g || !sel.size) { f(svg, box); return rgSubAttrs(svg, g, sel); }
    const keepP = d.pools, keepG = d.greens, key = k + ":" + [...sel].join(",") + ":" + (keepG ? keepG.length : -1);
    if (RGF.key !== key) { RGF.key = key; const geoms = g.suburbs.filter((s) => sel.has(s.linz_id) && Array.isArray(s.geom)).map((s) => ({ geom: s.geom, b: bboxOf(s) }));
      RGF.greens = keepG ? keepG.filter((gr) => geoms.some(({ geom, b }) => +gr.x >= b[0] && +gr.x <= b[0] + b[2] && -gr.y >= b[1] && -gr.y <= b[1] + b[3] && rgInGeom(+gr.x, +gr.y, geom))) : null; }
    if (keepP) d.pools = keepP.filter((p) => sel.has(p.sub)); if (keepG) d.greens = RGF.greens;
    try { f(svg, box); } finally { d.pools = keepP; d.greens = keepG; }
    const note = $("#rg-note"); if (note) note.textContent = note.textContent.replace(/ in the region\b/, ` in the ${sel.size} selected suburb${sel.size === 1 ? "" : "s"}`);
    rgSubAttrs(svg, g, sel); }; }
function rgSubAttrs(svg, g, sel) {
  if (!svg || !g) return; const paths = [...svg.children].filter((el) => el.tagName === "path"); if (paths.length < g.suburbs.length) return;
  g.suburbs.forEach((s, i) => { const el = paths[i]; el.setAttribute("data-rgsub", s.linz_id); el.style.cursor = "pointer";
    if (sel.size) { const on = sel.has(s.linz_id); el.setAttribute("fill-opacity", on ? "0.85" : "0.18"); el.setAttribute("stroke", on ? "#e34948" : "#fff"); el.setAttribute("stroke-width", on ? "2.5" : "0.8"); } });
}
document.addEventListener("click", (e) => {
  const t = e.target; if (!t || !t.closest || window._dragMoved || (typeof PT === "object" && PT.on)) return;
  const p = t.closest("#rg-map [data-rgsub]"); if (!p) return;
  if (e.ctrlKey || e.metaKey) return subSelToggle(p.dataset.rgsub);
  subSelSet([p.dataset.rgsub]);
});

// ---- the Suburbs table (Summary tables): plain click selects a suburb; Ctrl+click (the table's own) adds or removes
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest || e.ctrlKey || e.metaKey || t.closest("button,input,label,a,select")) return;
  const r = t.closest("[data-subpick]"); if (r) subSelSet([r.dataset.subpick]); });
document.addEventListener("click", (e) => { if (!(e.ctrlKey || e.metaKey)) return; const b = e.target && e.target.closest && e.target.closest('[data-dt-row^="tbl-sub|"]'); if (!b) return;
  setTimeout(() => subSelChanged({ keepRegion: true }), 0); }, true);

// ---- shared, bounded caches
// validation items: one fetch per region for Validate's labelling and Validate pools
const VI = {};
async function viGet(k, fresh) {
  if (!fresh && VI[k]) return VI[k];
  const items = await q(sb.from("validation_items").select("id,task,grp,chip_path,tool_verdict,x,y,cog_url,outline,capture_id,candidate_id").eq("region_id", k).order("id"));
  const mine = await inChunks(items.map((i) => i.id), 200, (c) => q(sb.from("validation_labels").select("item_id").eq("user_id", SESSION.user.id).in("item_id", c)));
  return (VI[k] = { items, mine: new Set(mine.map((m) => m.item_id)) });
}
startLabelling = async function () {
  const el0 = $("#label-panel"); if (el0) el0.innerHTML = `<p class="small muted">Loading labelling items…</p>`;
  loadGeoTIFF().catch(() => {});
  const cap = R().capture_id; let { items, mine } = await viGet(region);
  if (!items.length && cap) { items = await q(sb.from("validation_items").select("id,task,grp,chip_path,tool_verdict,x,y,cog_url,outline,capture_id,candidate_id").eq("capture_id", cap).order("id"));   // pilot items, found by capture
    mine = new Set((await inChunks(items.map((i) => i.id), 200, (c) => q(sb.from("validation_labels").select("item_id").eq("user_id", SESSION.user.id).in("item_id", c)))).map((m) => m.item_id)); }
  const capIds = [...new Set(items.map((i) => i.capture_id).filter(Boolean))];
  const calib = capIds.length ? Object.fromEntries((await q(sb.from("imagery_captures").select("id,calibration").in("id", capIds))).map((c) => [c.id, c.calibration || {}])) : {};
  items.forEach((i) => { i.cal = calib[i.capture_id]; });
  LIVE.labelQueue = items.filter((i) => !mine.has(i.id)); LIVE.labelPos = 0; LIVE.labelling = true; LIVE.total = items.length;
  await showLabel();
};
rvLoad = async function (k) {
  if (!can("labeller") || !k || RV.busy) return; RV.busy = true; RV.err = "";
  try { const { items, mine } = await viGet(k, RV.items[k] === null);
    RV.items[k] = items.filter((i) => i.task === "pool" && !mine.has(i.id)).sort((a, b) => (RV_ORDER[a.grp] ?? 9) - (RV_ORDER[b.grp] ?? 9) || a.id - b.id); RV.pos = 0; }
  catch (e) { RV.err = e.message; RV.items[k] = null; }
  RV.busy = false; selRedraw(); ptButtons(); rvShow();
};
// labels given in either place keep the shared "labelled by you" set current (and undo takes them out again)
{ const f = saveLabel; saveLabel = async function (label) { const it = LIVE.labelQueue[LIVE.labelPos]; await f(label); if (it && VI[region]) VI[region].mine.add(it.id); }; }
{ const f = rvLabel; rvLabel = async function (label) { const it = rvCur(), k = ptRegion(); await f(label); if (it && VI[k]) VI[k].mine.add(it.id); }; }
{ const f = undoLabel; undoLabel = async function () { const e = UNDO[UNDO.length - 1]; await f(); if (e && !e.prev) for (const v of Object.values(VI)) v.mine.delete(e.item_id); }; }
// jobs that add validation items (added pools, re-search) make the shared list stale
{ const f = ptJobs; ptJobs = async function (k) { const was = (PT.jobs[k] || []).filter((j) => !j.finished_at).length; await f(k);
    if (was && !(PT.jobs[k] || []).some((j) => !j.finished_at)) delete VI[k]; }; }
{ const f = refreshRegionData; refreshRegionData = async function (k) { delete VI[k]; RGF.key = null; return f(k); }; }
// the data map's single pools and gardens: from the region's lists once Region detail has them (no second download)
{ const f = fetchItems; fetchItems = async function (svg, box, key) {
    const regs = studyRegions().filter(([, g]) => g.suburbs.some((s) => Array.isArray(s.geom) && inView(bboxOf(s), box, 0))).map(([k]) => k);
    const ready = regs.length && regs.every((k) => RGD[k] && Array.isArray(RGD[k].pools) && Array.isArray(RGD[k].greens));
    if (!ready) return f(svg, box, key);
    const bb = [box[0], -(box[1] + box[3]), box[0] + box[2], -box[1]], inB = (o) => +o.x >= bb[0] && +o.x <= bb[2] && +o.y >= bb[1] && +o.y <= bb[3];
    MAPV.items[key] = { pools: regs.flatMap((k) => RGD[k].pools.filter(inB)), greens: regs.flatMap((k) => RGD[k].greens.filter(inB)), chips: [] };
    const ks = Object.keys(MAPV.items); if (ks.length > 40) for (const x of ks.slice(0, ks.length - 40)) delete MAPV.items[x];
    if (BATCH.view && BATCH.view.id === "ovw") dynLayers(liveSvg(svg), BATCH.view.box); }; }
// the data map's aerial imagery: composed from Region detail's sharp tiles when they cover the view (no second download)
{ const f = fetchImagery; fetchImagery = async function (svg, box, key) {
    if (MAPV.pres.has("green")) return f(svg, box, key);   // the vegetation overlay is computed by the data map itself
    const bb = [box[0], -(box[1] + box[3]), box[0] + box[2], -box[1]], hit = (t) => t.bb[0] < bb[2] && t.bb[2] > bb[0] && t.bb[1] < bb[3] && t.bb[3] > bb[1];
    const ts = Object.values(RGD).flatMap((d) => (d.tiles || []).filter(hit));
    if (!ts.length || ts.some((t) => !t.hi && !t.absent)) return f(svg, box, key);
    try { const W = 1200, H = Math.round(W * box[3] / box[2]), cv = document.createElement("canvas"); cv.width = W; cv.height = H; const ctx = cv.getContext("2d"), sx = W / (bb[2] - bb[0]), sy = H / (bb[3] - bb[1]);
      for (const t of ts.filter((t) => t.hi)) { const im = new Image(); im.src = t.hi; await im.decode(); ctx.drawImage(im, (t.bb[0] - bb[0]) * sx, (bb[3] - t.bb[3]) * sy, (t.bb[2] - t.bb[0]) * sx, (t.bb[3] - t.bb[1]) * sy); }
      MAPV.imgs[key] = { url: imgURL(cv), bb };
      if (BATCH.view && BATCH.view.id === "ovw") dynLayers(liveSvg(svg), BATCH.view.box); }
    catch (_) { return f(svg, box, key); } }; }
// pool chips: at most 3,000 kept (oldest dropped first; those of the selected suburbs' pools are cut again when needed)
setInterval(() => { const ks = Object.keys(MAPV.pchips); if (ks.length > 3000) for (const x of ks.slice(0, ks.length - 3000)) delete MAPV.pchips[x]; }, 30000);
