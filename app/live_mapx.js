// ---------------------------------------------------------------- Explore maps: pool images, click-to-zoom dots, region map
// (docs/SPEC.md section 46)
// Data map: "Pool images" (under Pools) shows each detected pool as a small aerial chip cut in the browser from its public LINZ
// tile, kept the same size on screen at every close zoom (single pools are for editors). Blue pool dots navigate: a grouped dot
// zooms in until finer dots appear, a single pool zooms to its tile where the aerial imagery is drawn.
// Region detail: a zoomable map of the region, locked to its extent: pools always drawn (image or fixed-size dot), and pool images,
// aerial imagery, garden area and household boundaries loaded for the whole region on request and kept in memory.
"use strict";
MAPV.poolimg = store.get("map-poolimg", "0") === "1";
MAPV.pchips = {}; MAPV.pchipQ = []; MAPV.pchipBusy = false;
const POOL_BLUE = (PRES.pools || [, "#0b6fb8"])[1];
// ---- chips: a 24 m square around the pool, from the study region tile that holds it
async function tileFor(x, y) {
  const regs = (typeof cxRegions === "function" ? cxRegions().map((r) => r.k) : Object.keys(D.regions));
  for (const k of regs) { let ts; try { ts = await regionTiles(k); } catch (_) { continue; }
    const t = ts.find((t) => x >= t.bb[0] && x <= t.bb[2] && y >= t.bb[1] && y <= t.bb[3]); if (t) return t.cog_url; }
  return null;
}
function queueChip(p, onDone) {
  if (MAPV.pchips[p.id] !== undefined || MAPV.pchipQ.some((q) => q.p.id === p.id)) return;
  MAPV.pchipQ.push({ p, onDone }); if (!MAPV.pchipBusy) chipWorker();
}
async function chipWorker() {
  MAPV.pchipBusy = true; let n = 0;
  while (MAPV.pchipQ.length) { const { p, onDone } = MAPV.pchipQ.shift();
    try { const u = await tileFor(+p.x, +p.y); if (!u) throw new Error("no tile");   // (onDone still runs below)
      const S = 192, cv = document.createElement("canvas"); cv.width = cv.height = S; const ctx = cv.getContext("2d"); ctx.fillStyle = "#222"; ctx.fillRect(0, 0, S, S);
      const got = await cogDraw(u, [+p.x - 12, +p.y - 12, +p.x + 12, +p.y + 12], S, S, ctx); MAPV.pchips[p.id] = got ? cv.toDataURL("image/jpeg", 0.85) : null; }
    catch (e) { MAPV.pchips[p.id] = null; }
    if (++n % 4 === 0 || !MAPV.pchipQ.length) onDone && onDone(); }
  MAPV.pchipBusy = false;
}
// chip images for the pools in view: fixed on-screen size (44 px), or the real 24 m footprint once that is larger
function poolChipsSVG(pools, px, redraw) {
  let h = ""; const side = Math.max(44 * px, 24);
  for (const p of pools.slice(0, 80)) { const u = MAPV.pchips[p.id];
    if (u === undefined) { queueChip(p, redraw); continue; } if (!u) continue;
    h += `<image href="${u}" x="${+p.x - side / 2}" y="${-p.y - side / 2}" width="${side}" height="${side}" preserveAspectRatio="xMidYMid slice" style="pointer-events:none"/><rect x="${+p.x - side / 2}" y="${-p.y - side / 2}" width="${side}" height="${side}" fill="none" stroke="${POOL_BLUE}" stroke-width="${2 * px}"/>`; }
  return h;
}
const redrawOvw = () => { if (BATCH.view && BATCH.view.id === "ovw") dynLayers(liveSvg($("#mv-map svg")), BATCH.view.box); };
// pool dots become buttons: grouped (cells) zoom in, single pools zoom to their tile
const _presenceLayer = presenceLayer;
presenceLayer = function (svg, box, px) {
  let h = _presenceLayer(svg, box, px);
  h = h.replace(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)" fill="([^"]+)" stroke="#fff" stroke-width="([^"]+)"><title>Detected pool/g, (m, cx, cy, r, f, sw) => `<circle data-pz="pool" data-x="${cx}" data-y="${cy}" style="pointer-events:auto;cursor:zoom-in" cx="${cx}" cy="${cy}" r="${r}" fill="${f}" stroke="#fff" stroke-width="${sw}"><title>Detected pool`);
  h = h.replace(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)" fill="([^"]+)" stroke="#fff"/g, (m, cx, cy, r, f) => f === POOL_BLUE ? `<circle data-pz="cell" data-x="${cx}" data-y="${cy}" style="pointer-events:auto;cursor:zoom-in" cx="${cx}" cy="${cy}" r="${r}" fill="${f}" stroke="#fff"` : m);
  h = h.replace(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)" fill="none" stroke="([^"]+)"/g, (m, cx, cy, r, s) => s === POOL_BLUE ? `<circle data-pz="pool" data-x="${cx}" data-y="${cy}" style="pointer-events:auto;cursor:zoom-in" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s}"` : m);
  if (MAPV.poolimg && box[2] <= 2500) { const it = MAPV.items[box.map((v) => Math.round(v / 250)).join(",")]; if (it && it.pools.length) h += poolChipsSVG(it.pools, px, redrawOvw); }
  return h;
};
document.addEventListener("click", (e) => {
  const d = e.target && e.target.closest && e.target.closest("[data-pz]"); if (!d || window._dragMoved || (typeof PT === "object" && PT.on && d.closest("#rg-map"))) return;
  const svg = d.closest("svg"); if (!svg) return; e.stopPropagation(); e.preventDefault();
  const b = vbOf(svg), x = +d.dataset.x, y = +d.dataset.y, ar = b[3] / b[2];
  const w = d.dataset.pz === "pool" ? 140 : Math.max(300, b[2] / 4);   // a pool: its tile at imagery zoom; a group: four times closer
  setView(svg, [x - w / 2, y - (w * ar) / 2, w, w * ar]);
  const sel = d.getAttribute("data-sel"); if (sel && typeof selectItem === "function") { const [task, id] = sel.split("|"); selectItem(task, id); }
}, true);
// legend: "Pool images" sits under "Pools"
const _legendHTML = legendHTML;
legendHTML = function () {
  _legendHTML();
  const el = $("#mv-legend"), pl = el && el.querySelector('input[data-mvpres="pools"]'); if (!pl) return;
  const lab = document.createElement("label"); lab.style.cssText = "display:block;margin-left:22px";
  lab.innerHTML = `<input type="checkbox" id="mv-poolimg" ${MAPV.poolimg ? "checked" : ""} ${MAPV.pres.has("pools") ? "" : "disabled"}> Pool images <span class="muted">(close zoom; click a blue dot to zoom to it)</span>`;
  pl.closest("label").after(lab);
};
document.addEventListener("change", (e) => { if (!e.target || e.target.id !== "mv-poolimg") return; MAPV.poolimg = e.target.checked; store.set("map-poolimg", MAPV.poolimg ? "1" : "0"); redrawOvw(); });

// ---- region detail map, locked to the region. Everything is loaded for the whole region once and kept in memory per region:
// pool locations (automatically, editors), then on request pool images, aerial imagery, garden area and household boundaries
// (buttons with progress; once loaded a button shows or hides the layer). Panning and zooming only redraw what's in memory;
// imagery tiles in view are sharpened once at close zoom and kept.
const RGV = { box: null, k: null, show: { pimg: true, img: true, veg: true, sec: true }, t: null };
const RGD = {};   // per region: { full, pools, greens, chipsDone, tiles: [{id, bb, url, lo, hi, veg}], secs, busy: {}, prog: {} }
const rgData = (k) => RGD[k] || (RGD[k] = { full: null, pools: null, greens: null, tiles: null, secs: null, busy: {}, prog: {}, err: {}, loaded: {}, fails: {} });
const RG_BTN = [["pimg", "pool images"], ["img", "aerial imagery"], ["veg", "garden area"], ["sec", "household boundaries"]];
// what the image buttons load: every suburb, the suburbs in view, or chosen suburbs (per region)
RGV.scope = store.get("rg-scope", "all"); RGV.chosen = {};
const rgChosen = (k) => RGV.chosen[k] || (RGV.chosen[k] = new Set(jget("rg-chosen-" + k, [])));
function rgScope(k) {
  const g = D.regions[k] || { suburbs: [] }, nz = (b) => [b[0], -(b[1] + b[3]), b[0] + b[2], -b[1]];   // svg box -> NZTM [x0, y0, x1, y1]
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  if (RGV.scope === "view" && RGV.box) { const v = nz(RGV.box); return { label: "the suburbs in view", pool: (p) => +p.x >= v[0] && +p.x <= v[2] && +p.y >= v[1] && +p.y <= v[3], tile: (t) => hit(t.bb, v) }; }
  if (RGV.scope === "chosen") { const ch = rgChosen(k), boxes = g.suburbs.filter((s) => ch.has(s.linz_id) && Array.isArray(s.geom)).map((s) => nz(bboxOf(s)));
    return { label: `${ch.size} chosen suburb${ch.size === 1 ? "" : "s"}`, pool: (p) => ch.has(p.sub), tile: (t) => boxes.some((b) => hit(t.bb, b)), empty: !ch.size }; }
  return { label: "the whole region", pool: () => true, tile: () => true };
}
function rgScopeLoaded(k, kind) {
  const d = rgData(k), sc = rgScope(k);
  if (kind === "sec") return !!d.secs;
  if (kind === "pimg") { const ps = (d.pools || []).filter(sc.pool); return ps.length > 0 && ps.every((p) => MAPV.pchips[p.id] !== undefined); }
  if (!d.tiles) return false; const f = kind === "img" ? "lo" : "veg", ts = d.tiles.filter(sc.tile); return ts.length > 0 && ts.every((t) => t[f] !== undefined || t.absent);
}
function rgScopeUI() {
  const k = RGV.k, g = D.regions[k]; if (!g) return ""; const ch = rgChosen(k);
  const list = RGV.scope === "chosen" ? `<details open style="margin-top:4px"><summary class="small">Suburbs (${ch.size} chosen)</summary><div class="small" style="max-height:140px;overflow:auto;columns:2;margin-top:4px">${g.suburbs.filter(resident).slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map((s2) =>
    `<label style="display:block"><input type="checkbox" data-rgsub="${s2.linz_id}" ${ch.has(s2.linz_id) ? "checked" : ""}> ${esc(mName(s2))}</label>`).join("")}</div></details>` : "";
  return `<label class="small">Load images for <select id="rg-scope"><option value="all" ${RGV.scope === "all" ? "selected" : ""}>All suburbs</option><option value="view" ${RGV.scope === "view" ? "selected" : ""}>Suburbs in view</option><option value="chosen" ${RGV.scope === "chosen" ? "selected" : ""}>Chosen suburbs…</option></select></label>${list}`;
}
function rgButtonsHTML() {
  const d = rgData(RGV.k), sc = rgScope(RGV.k), loaded = { pimg: rgScopeLoaded(RGV.k, "pimg"), img: rgScopeLoaded(RGV.k, "img"), veg: rgScopeLoaded(RGV.k, "veg"), sec: !!d.secs };
  return RG_BTN.map(([k, l]) => { const busy = d.busy[k], p = d.prog[k];
    if (busy) return `<button class="btn" type="button" disabled>Loading ${l}${p ? ` ${p[0]}/${p[1]}` : "…"}</button>`;
    if (loaded[k]) return `<button class="btn ${RGV.show[k] ? "primary" : ""}" type="button" data-rgshow="${k}" aria-pressed="${RGV.show[k]}">${RGV.show[k] ? "Hide" : "Show"} ${l}</button>${d.fails[k] ? ` <button class="btn" type="button" data-rgload="${k}" title="Some tiles couldn't be read">Retry ${d.fails[k]} missing</button>` : ""}`;
    return `<button class="btn" type="button" data-rgload="${k}" ${k === "pimg" && !(d.pools || []).length ? 'style="opacity:.6"' : ""} title="Loads ${l} for ${k === "sec" ? "the whole region" : sc.label} into memory${k === "pimg" && !(d.pools || []).length ? " (none available yet: click to reload images from LINZ)" : ""}">Load ${l}</button>`; }).join(" ")
    + (d.err.any ? ` <span class="small" style="color:var(--bad)">${esc(d.err.any)}</span>` : "");
}
const RG_EXTRA = {
  PoolDensity: { id: "PoolDensity", label: "Pool density (pools per km²)", d: 1, src: "Imagery, LINZ", get: (s) => s.pools != null && +s.area_km2 > 0 ? +s.pools / +s.area_km2 : null },
  PoolsPer100: { id: "PoolsPer100", label: "Pools per 100 sections", d: 1, src: "Imagery, LINZ", get: (s) => s.pools != null && +s.sections > 0 ? 100 * +s.pools / +s.sections : null } };
const RG_SHADES = [["quantile", "Quantiles (5 classes)"], ["equal", "Equal intervals"], ["log", "Log scale"], ["continuous", "Continuous"]];
// a colour scheme per kind of statistic (single-hue light-to-dark ramps): gardens green, pools blue, rain and ET0 blue-teal,
// temperature orange-red, census purple, property (sections, roofs, unbuilt) brown
const rgTheme = (m) => { const t = m.id + " " + m.label + " " + (m.src || "");
  return /gard|veg|green/i.test(t) ? "garden" : /pool/i.test(t) ? "pool" : /temp/i.test(t) ? "heat" : /rain|et0|ET₀|deficit/i.test(t) ? "water" : /stats nz|census|income|owner|bedroom|household|separate|joined/i.test(t) ? "census" : "property"; };
const RG_RAMPS = { garden: ["#e5f5e0", "#a1d99b", "#41ab5d", "#006d2c", "#00441b"], water: ["#e0f3f8", "#a6dbe8", "#4fb3cf", "#1f7fa8", "#0b4f72"],
  heat: ["#fee8d6", "#fdb98a", "#f4794a", "#d03d1f", "#8f1d0b"], census: ["#efe9f6", "#cbbbe3", "#9e86cc", "#6a4fa8", "#3f2676"], property: ["#f3ebe1", "#dcc3a3", "#b8935f", "#86643a", "#553d1f"] };
const rgMetric = () => { const id = store.get("metric", "PercPool"); return RG_EXTRA[id] || M[id] || M.PercPool; };
// colour per value for the chosen shading; legend to match
function rgShade(vals, method, d, theme) {
  const v = vals.filter((x) => x != null && isFinite(x)).sort((a, b) => a - b), cs = getComputedStyle(document.documentElement), ramp = RG_RAMPS[theme] || [1, 2, 3, 4, 5].map((i) => cs.getPropertyValue(`--s${i}`).trim() || ["#deebf7", "#9ecae1", "#4292c6", "#08519c", "#08306b"][i - 1]);
  const none = "var(--land)", fmtv = (x) => fmt(x, d);
  if (!v.length) return { col: () => none, legend: '<span class="small muted">no data</span>' };
  const lo = v[0], hi = v[v.length - 1];
  if (method === "continuous") { const hex = (h) => h.replace("#", "").match(/../g).map((x) => parseInt(x, 16)), A = hex(ramp[0].startsWith("#") ? ramp[0] : "#deebf7"), B = hex(ramp[4].startsWith("#") ? ramp[4] : "#08306b");
    const col = (x) => { if (x == null || !isFinite(x)) return none; const t = hi === lo ? 0.5 : (x - lo) / (hi - lo); return `rgb(${A.map((a, i) => Math.round(a + (B[i] - a) * t)).join(",")})`; };
    return { col, legend: `<span class="small">${fmtv(lo)}</span> <span style="display:inline-block;width:140px;height:10px;vertical-align:middle;background:linear-gradient(90deg,${col(lo)},${col(hi)})"></span> <span class="small">${fmtv(hi)}</span>` }; }
  let breaks;
  if (method === "equal") breaks = [1, 2, 3, 4].map((i) => lo + (hi - lo) * i / 5);
  else if (method === "log") { const pos = v.filter((x) => x > 0); const a = Math.log10(pos.length ? pos[0] : 1), b = Math.log10(pos.length ? pos[pos.length - 1] : 10); breaks = [1, 2, 3, 4].map((i) => 10 ** (a + (b - a) * i / 5)); }
  else breaks = [0.2, 0.4, 0.6, 0.8].map((p) => v[Math.min(v.length - 1, Math.floor(p * v.length))]);
  const col = (x) => x == null || !isFinite(x) ? none : ramp[breaks.filter((b) => x > b).length];
  const lows = [lo, ...breaks];
  return { col, legend: lows.map((b, i) => `<span class="small" style="white-space:nowrap;margin-right:8px"><i style="display:inline-block;width:12px;height:10px;background:${ramp[i]};margin-right:3px;vertical-align:-1px"></i>≥${fmtv(b)}</span>`).join("") + `<span class="small" style="white-space:nowrap"><i style="display:inline-block;width:12px;height:10px;background:var(--land);margin-right:3px;vertical-align:-1px"></i>no data</span>` };
}
function rgnMapHTML() {
  const g = D.regions[region]; if (!g) return "";
  const m = rgMetric(), vals = g.suburbs.map((s) => resident(s) ? m.get(s) : null), sh = rgShade(vals, store.get("rg-shade", "quantile"), m.d, rgTheme(m)), col = sh.col;
  const layers = g.suburbs.map((s, i) => ({ d: pathD(s.geom), fill: col(vals[i]), op: 0.85, stroke: "#fff", sw: 0.8, title: `${s.name}: ${vals[i] == null ? "no data" : fmt(vals[i], m.d)}` }));
  const full = mapBox(g.suburbs.map((s) => s.geom));
  if (RGV.k !== region) { RGV.k = region; RGV.box = null; }
  const d = rgData(region); d.full = full;
  setTimeout(() => { const svg = $("#rg-map svg"); if (!svg) return; if (RGV.box) svg.setAttribute("viewBox", RGV.box.join(" ")); rgnLayers(svg, vbOf(svg)); rgLoadPools(region); }, 0);
  return `<div class="card" id="rgmap"><div class="row" style="justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px"><div id="rg-scope-ui">${rgScopeUI()}</div><button type="button" class="btn" id="rg-refresh" title="Reload this region's published figures, pools and gardens from the database (after a job has finished)">↻ Refresh region data</button></div><div class="row small" id="rg-btns" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">${rgButtonsHTML()}</div>
    <div id="rg-map">${zoomMap("rgn", layers, full).replace("</svg>", '<g id="rg-img" style="pointer-events:none"></g><g id="rg-veg" style="pointer-events:none"></g><g id="rg-sec" style="pointer-events:none"></g><g id="rg-pres"></g></svg>').replace('<button class="btn" type="button" data-zoom="sel">Selection</button>', "")}</div>
    <div class="legend">${sh.legend}</div><p class="small muted" id="rg-note" style="margin:4px 0 0">Colour: ${esc(m.label)} (${esc(m.src)}). The map stays within ${esc(regLabel(region, g.label))}.</p></div>`;
}
const clampBox = (box, full) => { const w = Math.min(box[2], Math.max(full[2], full[3] * box[2] / box[3]) * 1.6), h = box[3] * (w / box[2]); let x = box[0], y = box[1];
  const mx = Math.min(w, full[2]) * 0.2, my = Math.min(h, full[3]) * 0.2;   // keep at least a fifth of the view (or of the region) on the region
  x = Math.max(full[0] - w + mx, Math.min(x, full[0] + full[2] - mx)); y = Math.max(full[1] - h + my, Math.min(y, full[1] + full[3] - my)); return [x, y, w, h]; };
const _setView = setView;
setView = function (svg, box) {
  const z = svg.closest(".zmap"); if (!z || z.dataset.zmap !== "rgn") return _setView(svg, box);
  const full = svg.dataset.full.split(" ").map(Number), keep = BATCH.view, b = clampBox(box, full);
  svg.setAttribute("viewBox", b.join(" ")); RGV.box = b; BATCH.view = keep;   // the data map keeps its own view
  clearTimeout(RGV.t); RGV.t = setTimeout(() => RGV.scope === "view" ? rgRedraw() : rgnLayers(svg, b), 120);
};
const liveRg = () => $("#rg-map svg");
const rgRedraw = () => { const svg = liveRg(); if (svg) rgnLayers(svg, vbOf(svg)); const b = $("#rg-btns"); if (b) b.innerHTML = rgButtonsHTML(); };
let rgRedrawT = null; const rgSoon = () => { clearTimeout(rgRedrawT); rgRedrawT = setTimeout(rgRedraw, 250); };
// the region's box (NZTM, south-up for queries) split into squares of at most `side` metres
function rgChunks(full, side) { const x0 = full[0], x1 = full[0] + full[2], y0 = -(full[1] + full[3]), y1 = -full[1], out = [];
  for (let x = x0; x < x1; x += side) for (let y = y0; y < y1; y += side) out.push([x, y, Math.min(x + side, x1), Math.min(y + side, y1)]); return out; }
async function rgPaged(fn, k, map) {   // keyset pages of up to 4,000 (short indexed queries; no statement timeout)
  const out = []; let after = 0;
  for (let i = 0; i < 200; i++) { const page = (await q(sb.rpc(fn, { p_region: k, p_after: after, p_limit: 4000 }))) || []; out.push(...page.map(map));
    if (page.length < 4000) break; after = page[page.length - 1][0]; }
  return out;
}
async function rgLoadPools(k) {
  const d = rgData(k); if (d.pools || d.busy.pools) return; d.busy.pools = true;
  try { d.pools = await rgPaged("region_pools_page", k, ([id, x, y, area]) => ({ id, x, y, area })); rgPoolSuburbs(k); }
  catch (e) { d.pools = []; d.err.any = "Pools unavailable: " + e.message; }
  if (k === RGV.k) rgRedraw();
  try { d.greens = await rgPaged("region_gardens_page", k, ([id, x, y, veg]) => ({ id, x, y, veg })); }
  catch (e) { d.greens = []; d.err.any = (d.err.any ? d.err.any + "; " : "") + "Gardens unavailable: " + e.message; }
  d.busy.pools = false; if (k === RGV.k) rgRedraw();
}
// each pool's suburb (point in polygon, once), for dot sizes by the suburb's pool density
const rgInRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const rgInGeom = (x, y, g) => g.some((poly) => rgInRing(x, y, poly[0]) && !poly.slice(1).some((h) => rgInRing(x, y, h)));
function rgPoolSuburbs(k) {
  const g = D.regions[k], d = rgData(k); if (!g || !d.pools) return;
  const subs = g.suburbs.filter((s) => Array.isArray(s.geom)).map((s) => ({ s, b: bboxOf(s) }));
  for (const p of d.pools) { const x = +p.x, y = +p.y; const hit = subs.find(({ s, b }) => x >= b[0] && x <= b[0] + b[2] && -y >= b[1] && -y <= b[1] + b[3] && rgInGeom(x, y, s.geom)); p.sub = hit ? hit.s.linz_id : null; }
}
// a small worker pool for image jobs, with progress shown on the button
async function rgRun(k, kind, items, fn, n = 3) {
  const d = rgData(k); d.busy[kind] = true; d.prog[kind] = [0, items.length]; rgRedraw(); let i = 0, done = 0;
  const work = async () => { while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { /* this item stays empty */ } d.prog[kind] = [++done, items.length]; if (done % 3 === 0 && k === RGV.k) rgSoon(); } };
  await Promise.all(Array.from({ length: n }, work)); d.busy[kind] = false; if (k === RGV.k) rgRedraw();
}
// the region's tiles: those the imagery step indexed (tiles holding residential sections) plus every other tile of the same capture
// on the LINZ sheet grid that covers the region's extent (water, reserves, farmland), derived from the indexed tiles' base address
// and scale. A grid position with no file in the capture is skipped (marked absent, not counted as missing).
function gridTiles(full, sample) {
  const m = /^(.*\/)([A-Z]{2})(\d{2})_(\d+)_(\d+)\.tiff?$/i.exec(sample.cog_url || ""); if (!m) return [];
  const base = m[1], sc = +m[4], digits = m[5].length >> 1, w = 0.48 * sc, ht = 0.72 * sc, ext = /\.tif$/i.test(sample.cog_url) ? ".tif" : ".tiff";
  const X0 = full[0], X1 = full[0] + full[2], Y0 = -(full[1] + full[3]), Y1 = -full[1], out = [];
  for (let x = Math.floor((X0 - 988000) / w) * w + 988000; x < X1; x += w) for (let y = Math.ceil((Y1 - 6234000) / ht) * ht + 6234000; y > Y0; y -= ht) {
    const c = Math.floor((x + 1 - 988000) / 24000), r = Math.floor((6234000 - (y - 1)) / 36000), cc = Math.round((x - 988000 - c * 24000) / w) + 1, rr = Math.round((6234000 - r * 36000 - y) / ht) + 1;
    if (r < 0 || r >= SHEET_ROWS.length || c < 0) continue;
    const id = `${SHEET_ROWS[r]}${String(c).padStart(2, "0")}_${sc}_${String(rr).padStart(digits, "0")}${String(cc).padStart(digits, "0")}`, bb = tileBoxJS(id);
    if (bb) out.push({ id, bb, url: base + id + ext, derived: true }); }
  return out;
}
async function rgTiles(k) { const d = rgData(k); if (!d.tiles) { const f = d.full, bb = [f[0], -(f[1] + f[3]), f[0] + f[2], -f[1]];
    const idx = (await regionTiles(k)).filter((t) => t.bb[0] < bb[2] && t.bb[2] > bb[0] && t.bb[1] < bb[3] && t.bb[3] > bb[1]).map((t) => ({ id: t.tile_id, bb: t.bb, url: t.cog_url }));
    const have = new Set(idx.map((t) => t.id)), more = idx.length ? gridTiles(f, idx[0]).filter((t) => !have.has(t.id) && t.bb[0] < bb[2] && t.bb[2] > bb[0] && t.bb[1] < bb[3] && t.bb[3] > bb[1]) : [];
    d.tiles = [...idx, ...more]; }
  return d.tiles; }
// one tile drawn at a given width: the true-colour image and, from the same read, the vegetation overlay (NDVI as the worker uses)
const imgURL = (cv) => { const u = cv.toDataURL("image/webp", 0.82); return u.startsWith("data:image/webp") ? u : cv.toDataURL("image/png"); };
async function rgDrawTile(t, Wpx, want) {
  const ar = (t.bb[3] - t.bb[1]) / (t.bb[2] - t.bb[0]), W = Wpx, H = Math.round(W * ar), cv = document.createElement("canvas"); cv.width = W; cv.height = H; const ctx = cv.getContext("2d");
  let got = null; for (let a = 0; a < 2 && !got; a++) { try { got = await cogDraw(t.url, t.bb, W, H, ctx); } catch (e) { if (a) throw e; delete COGS[t.url]; } }   // one retry
  if (!got) return {};
  const out = {}; if (want.img) out.img = imgURL(cv);
  if (want.veg && got.r.length >= 4) { const { r, w, h, dx, dy } = got, vc = document.createElement("canvas"); vc.width = W; vc.height = H; const vx = vc.getContext("2d"), im = vx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const R_ = r[0][i], N = r[3][i], nd = (N - R_) / Math.max(1, N + R_); if (nd > 0.2 && N >= 40) { im.data[4 * i] = 40; im.data[4 * i + 1] = 200; im.data[4 * i + 2] = 60; im.data[4 * i + 3] = 150; } }
    vx.putImageData(im, dx, dy); out.veg = vc.toDataURL("image/png"); }
  return out;
}
async function rgLoad(kind) {
  const k = RGV.k, d = rgData(k); d.err.any = "";
  try {
    if (kind === "pimg" && !(d.pools || []).length) {
      // the pools held in memory may predate a job that has since finished: fetch them again before concluding there are none
      d.pools = null; d.greens = null; d.dens = null; await rgLoadPools(k);
      if (!(d.pools || []).length) {
        let recent = null; try { recent = (await q(sb.from("jobs").select("status,finished_at,params").eq("region_id", k).order("id", { ascending: false }).limit(5)))
          .find((j) => ((j.params || {}).steps || []).includes("imagery")); } catch (_) { /* no job information */ }
        if (recent && ["queued", "scheduled", "running", "paused_quota"].includes(recent.status)) { toastMsg("An imagery job for this region is still " + recent.status.replace("_quota", "") + ": pool images become available when it finishes (see 3 · Load)"); return rgRedraw(); }
        if (recent && recent.status === "done" && recent.finished_at && Date.now() - new Date(recent.finished_at).getTime() < 7 * 864e5) { d.err.any = "The imagery job finished but found no pools in this region's analysed sections."; return rgRedraw(); }
        return askRequeue([RGV.k], "imagery", "pool images"); } }
    const sc = rgScope(k); if (sc.empty && kind !== "sec") { toastMsg("Choose at least one suburb"); return rgRedraw(); }
    if (kind === "pimg") await rgRun(k, kind, (d.pools || []).filter(sc.pool), (p) => new Promise((ok) => { if (MAPV.pchips[p.id] !== undefined) return ok(); queueChip(p, () => {}); const w = () => MAPV.pchips[p.id] !== undefined ? ok() : setTimeout(w, 120); w(); }), 1).then(() => { d.chipsDone = true; });
    else if (kind === "img" || kind === "veg") { const ts = await rgTiles(k);
      if (!ts.length) { rgRedraw(); return askRequeue([RGV.k], "imagery", kind === "img" ? "aerial imagery" : "garden area"); }
      const f = kind === "img" ? "lo" : "veg";
      await rgRun(k, kind, ts.filter((t) => sc.tile(t) && !t[f] && !t.absent), async (t) => { let r = {}; try { r = await rgDrawTile(t, 640, { img: kind === "img", veg: kind === "veg" }); } catch (e) { r = {}; if (t.derived) t.absent = true; }
        t[f] = r[kind === "img" ? "img" : "veg"] || null; });
      d.loaded[kind] = true; d.fails[kind] = ts.filter((t) => sc.tile(t) && !t[f] && !t.absent).length;
      if (!ts.filter(sc.tile).some((t) => t[f])) { d.loaded[kind] = false; rgRedraw(); return askRequeue([RGV.k], "imagery", kind === "img" ? "aerial imagery" : "garden area"); } }
    else if (kind === "sec") { d.loaded.sec = true; const all = new Map(), cs = rgChunks(d.full, 1900);
      await rgRun(k, kind, cs, async (c) => { const r = await q(sb.rpc("map_sections", { p_region: k, p_x0: c[0], p_y0: c[1], p_x1: c[2], p_y1: c[3] })) || []; for (const s of r) all.set(s.id, s); }, 2);
      d.secs = [...all.values()].map((s) => { const xs = s.g.flat(2); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of xs) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { d: pathD(s.g), bb: [x0, y0, x1, y1] }; }); }
    RGV.show[kind] = true;
  } catch (e) { d.err.any = `Couldn't load ${kind === "sec" ? "household boundaries" : "images"}: ${e.message}`; }
  rgRedraw();
}
// sharpen the tiles in view at close zoom (once per tile, kept)
async function rgSharpen(k, box) { const d = rgData(k); if (!d.tiles || d.busy.hi) return; const bb = [box[0], -(box[1] + box[3]), box[0] + box[2], -box[1]];
  const need = d.tiles.filter((t) => t.lo && !t.hi && t.bb[0] < bb[2] && t.bb[2] > bb[0] && t.bb[1] < bb[3] && t.bb[3] > bb[1]).slice(0, 6); if (!need.length) return;
  d.busy.hi = true; try { for (const t of need) { const r = await rgDrawTile(t, 2000, { img: true }); t.hi = r.img || null; if (k === RGV.k) rgSoon(); } } finally { d.busy.hi = false; } }
// dot size factor per suburb: sqrt(median density / suburb density), kept within 0.5 to 2 (dense suburbs get smaller dots)
function rgDensity(k) { const d = rgData(k); if (d.dens) return d.dens; const g = D.regions[k]; const f = new Map();
  if (g) { const ds = g.suburbs.map((s) => [s.linz_id, RG_EXTRA.PoolDensity.get(s)]).filter(([, v]) => v > 0), sorted = ds.map(([, v]) => v).sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)] || 1;
    for (const [id, v] of ds) f.set(id, Math.max(0.5, Math.min(2, Math.sqrt(med / v)))); }
  return (d.dens = { f }); }
function rgnLayers(svg, box) {
  if (!svg || !svg.isConnected) return; const k = RGV.k, d = rgData(k), px = box[2] / Math.max(1, svg.getBoundingClientRect().width || 800), note = $("#rg-note");
  const bb = [box[0], -(box[1] + box[3]), box[0] + box[2], -box[1]], inV = (b) => b[0] < bb[2] && b[2] > bb[0] && b[1] < bb[3] && b[3] > bb[1];
  const tileImg = (t, src, op) => `<image href="${src}" x="${t.bb[0]}" y="${-t.bb[3]}" width="${t.bb[2] - t.bb[0]}" height="${t.bb[3] - t.bb[1]}" preserveAspectRatio="none"${op ? ` opacity="${op}"` : ""}/>`;
  const ts = (d.tiles || []).filter((t) => inV(t.bb));
  svg.querySelector("#rg-img").innerHTML = RGV.show.img ? ts.filter((t) => t.lo).map((t) => tileImg(t, t.hi || t.lo)).join("") : "";
  svg.querySelector("#rg-veg").innerHTML = RGV.show.veg ? ts.filter((t) => t.veg).map((t) => tileImg(t, t.veg)).join("") : "";
  if (RGV.show.img && px < 0.6) rgSharpen(k, box);
  svg.querySelector("#rg-sec").innerHTML = RGV.show.sec && d.secs ? d.secs.filter((s) => inV(s.bb)).map((s) => `<path d="${s.d}" fill="none" stroke="#ffd400" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join("") : "";
  // pools: always drawn; the 24 m image once it's at least as big as the dot, else a blue dot of fixed size
  const dens = rgDensity(k);
  let h = ""; const dotR = 5.5 * px, chipSide = 24, showChip = RGV.show.pimg && chipSide / px >= 2 * 4 + 2;
  const gardenView = rgTheme(rgMetric()) === "garden";
  for (const p of (gardenView ? [] : (d.pools || []))) { const x = +p.x, y = +p.y; if (x < bb[0] - 30 || x > bb[2] + 30 || y < bb[1] - 30 || y > bb[3] + 30) continue;
    const u = MAPV.pchips[p.id];
    if (showChip && u) h += `<image href="${u}" x="${x - chipSide / 2}" y="${-y - chipSide / 2}" width="${chipSide}" height="${chipSide}" preserveAspectRatio="xMidYMid slice" style="pointer-events:none"/><rect data-pz="pool" data-x="${x}" data-y="${-y}" style="cursor:pointer" x="${x - chipSide / 2}" y="${-y - chipSide / 2}" width="${chipSide}" height="${chipSide}" fill="transparent" stroke="${POOL_BLUE}" stroke-width="${2 * px}"><title>Detected pool ≈ ${fmt(p.area)} m²</title></rect>`;
    else h += `<circle data-pz="pool" data-x="${x}" data-y="${-y}" style="cursor:pointer" cx="${x}" cy="${-y}" r="${dotR * (dens.f.get(p.sub) || 1)}" fill="${POOL_BLUE}" stroke="#fff" stroke-width="${1.2 * px}"><title>Detected pool ≈ ${fmt(p.area)} m²: click to select and zoom in</title></circle>`; }
  svg.querySelector("#rg-pres").innerHTML = h;
  if (note) note.textContent = d.busy.pools ? "Loading the region's pools and gardens…" : gardenView ? (d.greens && d.greens.length ? `${fmt(d.greens.length)} gardens in the region (green; click one for details).` : d.greens ? (can("editor") ? "No gardens measured in this region." : "Single gardens are visible to editors.") : "")
    : d.pools ? (d.pools.length ? `${fmt(d.pools.length)} pools in the region (blue dots, smaller where pools are denser; click one to select it).` : can("editor") ? "No pools detected in this region." : "Single pools are visible to editors.") : "";
}
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return;
  const l = t.closest("[data-rgload]"); if (l) { rgLoad(l.dataset.rgload); return; }
  const s = t.closest("[data-rgshow]"); if (s) { RGV.show[s.dataset.rgshow] = !RGV.show[s.dataset.rgshow]; rgRedraw(); } });
// Explore's region detail: the locked region map replaces the static one
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a), i = h.indexOf('<div class="card map" id="exmap">'); if (i < 0) return h;
    const tail = "Grey = suburbs with no residential sections.</p></div>", j = h.indexOf(tail, i); if (j < 0) return h;
    return h.slice(0, i) + rgnMapHTML() + h.slice(j + tail.length); }; }

// ---- a selected pool or garden (click it on the region map): details, how it compares, and labelling it
// Shown as the "Selected item" tab of Explore's comparison pane and beside the map on Validate. Details are property-level
// (editors); labelling is for labellers and above (label_map_item; labels feed the learned check's training).
const SELV = { tab: store.get("ex-tab", "compare"), sel: null, info: undefined, chip: null, err: "" };
const MAP_POOL_LABELS = [["pool", "Pool"], ["water", "Water, not pool"], ["not_pool", "Not pool"], ["unknown", "Unknown"]];
const MAP_GARDEN_LABELS = [["under", "Too little garden"], ["about_right", "About right"], ["over", "Too much garden"], ["unknown", "Unknown"]];
async function selectItem(task, id) {
  SELV.sel = { task, id: +id }; SELV.info = undefined; SELV.chip = null; SELV.err = ""; SELV.tab = "item"; store.set("ex-tab", "item"); selRedraw();
  try { SELV.info = await q(sb.rpc("map_item_info", { p_task: task, p_id: +id })); } catch (e) { SELV.info = null; SELV.err = e.message; }
  selRedraw();
  const i = SELV.info; if (!i) return;
  try { if (task === "pool") { const p = { id: i.id, x: i.x, y: i.y }; if (MAPV.pchips[p.id] === undefined) await new Promise((ok) => { queueChip(p, () => {}); const w = () => MAPV.pchips[p.id] !== undefined ? ok() : setTimeout(w, 150); w(); }); SELV.chip = MAPV.pchips[p.id] ? { img: MAPV.pchips[p.id] } : { none: true }; }
    else { const u = await tileFor(+i.x, +i.y); SELV.chip = u ? await cogChip({ task: "garden", x: i.x, y: i.y, cog_url: u, outline: null, cal: {} }) : { none: true };
      if (SELV.chip && SELV.chip.img) { const d = rgData(i.region_id || RGV.k); d.gchips = d.gchips || {}; d.gchips[i.id] = { img: SELV.chip.img, veg: SELV.chip.veg, bb: [+i.x - 20, +i.y - 20, +i.x + 20, +i.y + 20] }; } } } catch (e) { SELV.chip = { none: true }; }
  selRedraw();
}
function itemPaneHTML() {
  if (!SELV.sel) return `<p class="small muted">Click a pool (blue) or garden (green) on the region map to see its details here: size, how it compares with its suburb and region, the tool's verdict, and labels.</p>`;
  if (SELV.info === undefined) return `<p class="small muted">Loading ${esc(SELV.sel.task)} details…</p>`;
  const i = SELV.info; if (!i) return `<p class="small muted">${SELV.err ? "Details unavailable: " + esc(SELV.err) : "Details of single pools and gardens are visible to editors."}</p>`;
  const pool = i.task === "pool", v = pool ? +i.area_m2 : +i.veg_m2, rat = (a, b) => a && b ? `${(a / b).toFixed(2)}×` : "–";
  const row = (k, val) => `<tr><td class="l">${esc(k)}</td><td>${val}</td></tr>`, lab = i.labels || {}, total = Object.values(lab).reduce((a, b) => a + +b, 0);
  const chip = SELV.chip && SELV.chip.none ? `<p class="small muted">No aerial image: no imagery tile indexed here.</p>` : SELV.chip ? `<div class="grid ${SELV.chip.veg ? "g2" : ""}" style="gap:6px;max-width:${SELV.chip.veg ? 420 : 210}px"><img src="${SELV.chip.img}" alt="Aerial view" style="width:100%;border-radius:6px">${SELV.chip.veg ? `<img src="${SELV.chip.veg}" alt="Vegetation measured" style="width:100%;border-radius:6px">` : ""}</div>` : `<p class="small muted">Image loading…</p>`;
  const verdict = pool ? `${i.model_pool == null ? (i.tool_pool ? "pool (fixed rules)" : "not a pool (fixed rules)") : (i.model_pool ? "pool" : "not a pool") + ` (learned check${i.p_model != null ? `, p = ${i.p_model}` : ""})`}` : "measured vegetation";
  const buttons = can("labeller") ? `<div class="row small" style="gap:6px;flex-wrap:wrap;margin-top:8px"><span class="muted">Label</span>${(pool ? MAP_POOL_LABELS : MAP_GARDEN_LABELS).map(([k, l]) =>
    `<button type="button" class="btn ${i.my_label === k ? "primary" : ""}" data-sellab="${k}" aria-pressed="${i.my_label === k}">${esc(l)}</button>`).join("")}</div>` : "";
  return `<div class="row" style="justify-content:space-between;align-items:baseline;gap:6px;flex-wrap:wrap"><h3 style="margin:0">${pool ? `Pool #${i.id}` : `Garden, section ${i.id}`}</h3><span class="small muted">${esc(i.suburb || "–")} · ${esc(regLabel(i.region_id))}</span></div>
    <div class="grid g2" style="gap:12px;margin-top:6px;align-items:start"><div>${chip}</div>
    <table class="small"><tbody>
      ${row(pool ? "Pool area" : "Garden (vegetated) area", `<b>${fmt(v, 1)} m²</b>`)}
      ${pool ? "" : row("Share of the section's imaged area", i.veg_pct == null ? "–" : fmt(i.veg_pct, 1) + "%")}
      ${row("Section", `${fmt(i.section_m2)} m²${pool ? ` · pool is ${i.section_m2 ? fmt(100 * v / i.section_m2, 1) : "–"}% of it` : ""}`)}
      ${pool ? "" : row("Roof / unbuilt", `${fmt(i.building_m2)} / ${fmt(i.unbuilt_m2)} m²`)}
      ${row("vs suburb median", `${rat(v, +i.suburb_median_m2)} <span class="muted">(${fmt(i.suburb_median_m2, 1)} m²)</span>`)}
      ${row("vs region median", `${rat(v, +i.region_median_m2)} <span class="muted">(${fmt(i.region_median_m2, 1)} m²)</span>`)}
      ${row("Rank in region", i.region_pct == null ? "–" : `larger than ${fmt(i.region_pct, 1)}% of the region's ${pool ? `${fmt(i.region_pools)} pools` : "gardens"}`)}
      ${row("Tool's verdict", esc(verdict))}
      ${row("Capture", esc(i.capture_id || "–"))}
      ${row("Labels so far", total ? Object.entries(lab).map(([k, n]) => `${esc(k.replace("_", " "))} ${n}`).join(" · ") : "none")}
    </tbody></table></div>${buttons}
    <p class="small muted" style="margin:6px 0 0">Labels given here train the learned pool check (they're kept out of its held-back test, as they aren't a random sample).</p>`;
}
function selRedraw() {
  const ex = $("#ex-compare"); if (ex && stage === "explore") ex.outerHTML = exScatterHTML();
  const v = $("#sel-pane"); if (v) v.innerHTML = itemPaneHTML();
  const svg = liveRg(); if (svg) rgnLayers(svg, vbOf(svg));
}
const _exScatter = exScatterHTML;
exScatterHTML = function () {
  const tabs = `<div class="row" role="tablist" style="gap:4px;margin-bottom:6px"><button type="button" role="tab" class="btn ${SELV.tab === "compare" ? "primary" : ""}" aria-selected="${SELV.tab === "compare"}" data-extab="compare">Compare suburbs</button><button type="button" role="tab" class="btn ${SELV.tab === "item" ? "primary" : ""}" aria-selected="${SELV.tab === "item"}" data-extab="item">Selected item${SELV.sel ? `: ${SELV.sel.task} ${SELV.sel.id}` : ""}</button></div>`;
  if (SELV.tab === "item") return `<div class="card" id="ex-compare">${tabs}${itemPaneHTML()}</div>`;
  return _exScatter().replace(/<h3>Compare suburbs across the study's regions<\/h3>/, tabs + `<h3 style="margin:4px 0">Compare suburbs across the study's regions</h3>`);
};
document.addEventListener("click", async (e) => {
  const t = e.target; if (!t || !t.closest) return;
  const tb = t.closest("[data-extab]"); if (tb) { SELV.tab = tb.dataset.extab; store.set("ex-tab", SELV.tab); return selRedraw(); }
  const lb = t.closest("[data-sellab]"); if (lb && SELV.sel) { lb.disabled = true;
    try { await q(sb.rpc("label_map_item", { p_task: SELV.sel.task, p_id: SELV.sel.id, p_label: lb.dataset.sellab })); toastMsg("Label saved");
      SELV.info = await q(sb.rpc("map_item_info", { p_task: SELV.sel.task, p_id: SELV.sel.id })); } catch (err) { toastMsg("Not saved: " + err.message); }
    return selRedraw(); }
  const sd = t.closest("[data-sel]"); if (sd && !window._dragMoved) { const [task, id] = sd.dataset.sel.split("|"); selectItem(task, id); }
});
// region map: pools and gardens are selectable (pools still zoom in when clicked); the selected one is ringed
const _rgnLayers = rgnLayers;
rgnLayers = function (svg, box) {
  _rgnLayers(svg, box);
  if (!svg || !svg.isConnected) return; const d = rgData(RGV.k), px = box[2] / Math.max(1, svg.getBoundingClientRect().width || 800), g = svg.querySelector("#rg-pres"); if (!g) return;
  for (const el of g.querySelectorAll('[data-pz="pool"]')) { const p = (d.pools || []).find((q) => Math.abs(+q.x - +el.dataset.x) < 0.01 && Math.abs(-q.y - +el.dataset.y) < 0.01); if (p) el.setAttribute("data-sel", "pool|" + p.id); }
  const bb = [box[0], -(box[1] + box[3]), box[0] + box[2], -box[1]]; let h = "";
  const gardenView = rgTheme(rgMetric()) === "garden";
  if (gardenView || px < 0.6 || (d.loaded.veg && RGV.show.veg)) for (const gr of (d.greens || [])) { if (gr.id == null || gr.x < bb[0] || gr.x > bb[2] || gr.y < bb[1] || gr.y > bb[3]) continue;
    const gs = (gardenView ? 4.5 : 3) * px;
    h += `<circle data-sel="garden|${gr.id}" style="cursor:pointer" cx="${gr.x}" cy="${-gr.y}" r="${gs}" fill="${PRES.green[1]}" stroke="#fff" stroke-width="${1 * px}"><title>Garden ≈ ${fmt(gr.veg)} m²: click for details</title></circle>`; }
  // garden chips cut for the item pane stay on the map (with the vegetation overlay when garden area is shown)
  let gimg = ""; for (const c of Object.values(d.gchips || {})) { if (c.bb[2] < bb[0] || c.bb[0] > bb[2] || c.bb[3] < bb[1] || c.bb[1] > bb[3]) continue;
    gimg += `<image href="${RGV.show.veg && c.veg ? c.veg : c.img}" x="${c.bb[0]}" y="${-c.bb[3]}" width="${c.bb[2] - c.bb[0]}" height="${c.bb[3] - c.bb[1]}" preserveAspectRatio="none" style="pointer-events:none"/>`; }
  const hl = RGV.hl && (D.regions[RGV.k] || { suburbs: [] }).suburbs.find((x) => x.linz_id === RGV.hl);
  if (hl) h += `<path d="${pathD(hl.geom)}" fill="none" stroke="#e34948" stroke-width="3" vector-effect="non-scaling-stroke" style="pointer-events:none"/>`;
  const s = SELV.sel && SELV.info; if (s) h += `<circle cx="${s.x}" cy="${-s.y}" r="${10 * px}" fill="none" stroke="#e34948" stroke-width="${3 * px}" style="pointer-events:none"/>`;
  if (gimg) g.insertAdjacentHTML("afterbegin", gimg);
  g.insertAdjacentHTML("afterbegin", h);
};
// Validate: the same region map with the selected item beside it
{ const f = V.validate; if (f) V.validate = (...a) => { const h = f(...a); if (!D.regions[region]) return h;
    const block = `<h2 id="val-map">Map: pools and gardens</h2><p class="small muted">Click a pool (blue) or a garden (green) to see it and label it. The map holds every pool of the region; load imagery, garden area or household boundaries with the buttons.</p>
      <div class="grid" style="grid-template-columns:minmax(0,1.4fr) minmax(300px,1fr);gap:12px;align-items:start">${rgnMapHTML()}<div class="card" id="sel-pane">${itemPaneHTML()}</div></div>`;
    const i = h.indexOf("<h2>Labeller vs tool</h2>"); return i < 0 ? h + block : h.slice(0, i) + block + h.slice(i); }; }


// ---- re-queueing missing data (docs/SPEC.md section 48): a Yes / No dialog; Yes (editors) queues a refresh job per region for
// the component, followed on 3 · Load. Used by the region map's image buttons, the data map legend and Explore's missing-data check.
// imagery starts with linz: a region whose LINZ download is incomplete finishes it first (a complete one reuses its stored sections)
const REQ_STEPS = { linz: ["linz", "publish"], imagery: ["linz", "imagery_index", "imagery", "model", "publish"], census: ["census", "publish"], climate: ["climate", "publish"] };
const REQ_NAME = { linz: "LINZ sections and buildings", imagery: "imagery (pools and gardens)", census: "census (Stats NZ)", climate: "climate (Open-Meteo)" };
function askRequeue(ids, comp, what) {
  ids = [...new Set(ids)].filter(Boolean); if (!ids.length) return;
  let dlg = $("#rg-reload"); if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "rg-reload"; dlg.style.cssText = "max-width:460px;border:1px solid var(--line);border-radius:10px;padding:16px;background:var(--panel);color:var(--ink)"; document.body.appendChild(dlg); }
  const names = ids.map((k) => regLabel(k)).join(", "), src = comp === "imagery" ? "LINZ" : comp === "census" ? "Stats NZ" : comp === "climate" ? "Open-Meteo" : "LINZ";
  dlg.innerHTML = `<h3 style="margin:0 0 6px">No ${esc(what || REQ_NAME[comp])} available</h3><p class="small" style="margin:0 0 10px">${esc(what || REQ_NAME[comp])} hasn't been loaded for <b>${esc(names)}</b>. Request it again from ${src}? This queues ${ids.length === 1 ? "a job" : `${ids.length} jobs`} (${esc(REQ_STEPS[comp].join(" → "))}); follow ${ids.length === 1 ? "it" : "them"} on <b>3 · Load</b>.</p>
    ${can("editor") ? "" : '<p class="small" style="color:var(--bad)">Only editors can queue jobs.</p>'}
    <div class="row" style="gap:8px;justify-content:flex-end"><button class="btn" type="button" data-rgre="no">No</button><button class="btn primary" type="button" data-rgre="yes" ${can("editor") ? "" : "disabled"}>Yes, queue</button></div>`;
  dlg.dataset.regions = JSON.stringify(ids); dlg.dataset.comp = comp; if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
}
document.addEventListener("click", async (e) => { const b = e.target && e.target.closest && e.target.closest("[data-rgre]"); if (!b) return;
  const dlg = $("#rg-reload"), comp = dlg && dlg.dataset.comp; let ids = dlg ? JSON.parse(dlg.dataset.regions || "[]") : []; if (dlg && dlg.close) dlg.close(); else if (dlg) dlg.removeAttribute("open");
  if (b.dataset.rgre !== "yes" || !ids.length || !REQ_STEPS[comp]) return;
  // regions that already have an unfinished job covering these steps aren't queued again (each click used to add a copy)
  let todo = ids;
  try { const open = await q(sb.from("jobs").select("region_id,params,status").in("region_id", ids).in("status", ["queued", "scheduled", "running", "paused_quota"]));
    const covered = new Set(open.filter((j) => REQ_STEPS[comp].every((st) => ((j.params || {}).steps || []).includes(st))).map((j) => j.region_id));
    todo = ids.filter((k) => !covered.has(k));
    if (!todo.length) { toastMsg(`Already queued: ${ids.map((k) => regLabel(k)).join(", ")} ${ids.length === 1 ? "has" : "have"} an unfinished job for ${REQ_NAME[comp]} (see 3 · Load)`); return; } } catch (_) { /* check unavailable: queue as asked */ }
  ids = todo;
  try { await q(sb.from("jobs").insert(ids.map((k) => ({ type: "refresh", region_id: k, params: { steps: REQ_STEPS[comp] }, status: "queued" }))));
    toastMsg(`Queued ${REQ_NAME[comp]} for ${ids.length} region${ids.length === 1 ? "" : "s"}: the worker is starting; follow ${ids.length === 1 ? "it" : "them"} on 3 · Load`); if (typeof refreshJobs === "function") refreshJobs();
    if (typeof kickWorker === "function") kickWorker(true); if (typeof PROG === "object") PROG.at = null; }
  catch (err) { toastMsg("Not queued: " + err.message); } });
// what each loaded region is missing: a component counts as missing when none of its suburbs with housing has that data
function regionGapsOf(k) {
  const g = D.regions[k]; if (!g) return {};
  const subs = g.suburbs.filter(resident), months = Object.values(g.climate_cells || {}).flatMap((c) => c.months || []);
  return { linz: !subs.length, imagery: subs.length > 0 && !subs.some((s) => s.PercPool != null || s.GardSize != null),
    census: !g.suburbs.some((s) => Object.keys(s.census || {}).length), climate: !months.length };
}
function missingHTML() {
  const regs = (typeof cxRegions === "function" ? cxRegions() : []).map((r) => r.k), rows = [];
  for (const comp of Object.keys(REQ_STEPS)) { const ids = regs.filter((k) => regionGapsOf(k)[comp]); if (ids.length) rows.push([comp, ids]); }
  if (!rows.length) return "";
  return `<div class="note" id="ex-missing" style="margin:0 0 10px"><b>Missing data</b> in the regions shown:<ul class="small" style="margin:4px 0 0">${rows.map(([c, ids]) =>
    `<li>${esc(REQ_NAME[c])}: ${esc(ids.map((k) => regLabel(k)).join(", "))} <button type="button" class="btn" style="padding:0 6px" data-requeue="${c}" data-regions="${esc(JSON.stringify(ids))}">Request again…</button></li>`).join("")}</ul></div>`;
}
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-requeue]"); if (!b) return; e.preventDefault();
  let ids = b.dataset.regions ? JSON.parse(b.dataset.regions) : (typeof cxRegions === "function" ? cxRegions().map((r) => r.k) : []).filter((k) => regionGapsOf(k)[b.dataset.requeue]);
  if (!ids.length) ids = (typeof cxRegions === "function" ? cxRegions().map((r) => r.k) : []);
  askRequeue(ids, b.dataset.requeue); });
// Explore: the missing-data check under the section menu
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a), i = h.indexOf("</nav>", h.indexOf('class="exnav"')); return i < 0 ? h : h.slice(0, i + 6) + missingHTML() + h.slice(i + 6); }; }
// data map legend: a statistic with no data yet offers to request it again (by its source)
const SRC_COMP = (src) => { const k = [].concat(src || []).join(" "); return /imagery/.test(k) ? "imagery" : /cen_|sa2/.test(k) ? "census" : /openmeteo/.test(k) ? "climate" : /linz/.test(k) ? "linz" : null; };
const _spectrumHTML = spectrumHTML;
spectrumHTML = function (sc, stops, label, src) {
  const h = _spectrumHTML(sc, stops, label, src); if (sc) return h; const c = SRC_COMP(src); if (!c) return h;
  return h.replace('<span class="muted">no data yet</span>', `<span class="muted">no data yet</span> <button type="button" class="btn" style="padding:0 6px;font-size:.75rem" data-requeue="${c}">Request again…</button>`);
};

{ const f = V.explore; if (f) V.explore = (...a) => { let h = f(...a); const i = h.indexOf('<select id="metric">'); if (i < 0) return h;
    const j = h.indexOf("</select>", i), cur = store.get("metric", "PercPool");
    const extra = Object.values(RG_EXTRA).map((m) => `<option value="${m.id}" ${m.id === cur ? "selected" : ""}>${esc(m.label)}</option>`).join("");
    h = h.slice(0, j) + extra + h.slice(j);
    const k = h.indexOf("</label>", h.indexOf('<select id="metric">')) + 8, sh = store.get("rg-shade", "quantile");
    return h.slice(0, k) + `<label class="small">Shading <select id="rg-shade">${RG_SHADES.map(([v, l]) => `<option value="${v}" ${v === sh ? "selected" : ""}>${l}</option>`).join("")}</select></label>` + h.slice(k); }; }
document.addEventListener("change", (e) => { if (!e.target || e.target.id !== "rg-shade") return; store.set("rg-shade", e.target.value);
  const c = $("#rgmap"); if (c) c.outerHTML = rgnMapHTML(); });

document.addEventListener("change", (e) => { const t = e.target; if (!t) return;
  if (t.id === "rg-scope") { RGV.scope = t.value; store.set("rg-scope", t.value); const u = $("#rg-scope-ui"); if (u) u.innerHTML = rgScopeUI(); return rgRedraw(); }
  if (t.dataset && t.dataset.rgsub) { const ch = rgChosen(RGV.k), id = +t.dataset.rgsub; if (t.checked) ch.add(id); else ch.delete(id); store.set("rg-chosen-" + RGV.k, JSON.stringify([...ch]));
    const sm = t.closest("details") && t.closest("details").querySelector("summary"); if (sm) sm.textContent = `Suburbs (${ch.size} chosen)`; rgRedraw(); } });

// Explore: suburb metadata rows locate the suburb on the region map (zoom to it, outlined in red)
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a), i = h.indexOf("<h2>Suburb metadata</h2>"); if (i < 0 || !D.regions[region]) return h;
    const subs = D.regions[region].suburbs.filter(resident), tb = h.indexOf("<tbody>", i), te = h.indexOf("</tbody>", tb); if (tb < 0 || te < 0) return h;
    let n = 0; const body = h.slice(tb, te).replace(/<tr>/g, () => { const s2 = subs[n++]; return s2 ? `<tr data-rgloc="${s2.linz_id}" style="cursor:pointer" title="Show ${esc(mName(s2))} on the region map">` : "<tr>"; });
    return h.slice(0, tb) + body + h.slice(te); }; }
document.addEventListener("click", (e) => { const r = e.target && e.target.closest && e.target.closest("[data-rgloc]"); if (!r) return;
  const id = +r.dataset.rgloc, g = D.regions[region], s2 = g && g.suburbs.find((x) => x.linz_id === id), svg = $("#rg-map svg"); if (!s2 || !svg) return;
  RGV.hl = id; const b = bboxOf(s2), pad = Math.max(b[2], b[3]) * 0.15, w = b[2] + 2 * pad, hgt = b[3] + 2 * pad, ar = vbOf(svg)[3] / vbOf(svg)[2];
  const W = Math.max(w, hgt / ar), H = W * ar; setView(svg, [b[0] + b[2] / 2 - W / 2, b[1] + b[3] / 2 - H / 2, W, H]);
  document.querySelectorAll("[data-rgloc]").forEach((x) => { x.style.background = +x.dataset.rgloc === id ? "var(--accent-soft)" : ""; });
  const card = $("#rgmap"); if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "center" }); });

// reload a region after a job: drop its cached figures, pools, gardens and tiles, load it again and redraw
async function refreshRegionData(k) {
  const b = $("#rg-refresh"); if (b) { b.disabled = true; b.textContent = "Refreshing…"; }
  try { delete D.regions[k]; if (D.empty) delete D.empty[k]; delete RGD[k]; MAPV.items = {}; MAPV.presence = {}; if (MAPV.tiles) delete MAPV.tiles[k];
    if (DT && DT.st) for (const key of Object.keys(DT.cache || {})) delete DT.cache[key];
    await ensureRegion(k); toastMsg(`${regLabel(k)} reloaded`); }
  catch (e) { toastMsg("Couldn't reload: " + e.message); }
  const y = scrollY; render(); scrollTo(0, y);
}
document.addEventListener("click", (e) => { if (e.target && e.target.id === "rg-refresh") refreshRegionData(RGV.k || region); });

// ---- pools added by hand (docs/SPEC.md section 51): "＋ Add pool" puts the region map in tagging mode; a click saves the spot
// (tag_pool) and queues its re-analysis (pool_tags -> model -> publish). Tags are drawn as rings (orange: waiting; blue: found,
// to verify; grey: nothing found). Selecting one shows it in the item pane: what the analysis found, and the label buttons to
// verify it. "Find more pools like these" (editors) tunes detection to the region's verified pools and re-scans it for pools.
const PT = { on: false, tags: {}, t: null };
const TAG_COL = { queued: "#eb6834", found: POOL_BLUE, matched: POOL_BLUE, not_found: "#8a8a8a", no_imagery: "#8a8a8a" };
const TAG_TXT = { queued: "waiting for analysis", found: "found: verify it", matched: "matched a detected candidate: verify it", not_found: "no water body found here", no_imagery: "no imagery here" };
async function ptLoad(k, quiet) {
  if (!can("labeller") || !k) return;
  try { PT.tags[k] = await q(sb.rpc("region_pool_tags", { p_region: k })); } catch (e) { if (!quiet) toastMsg("Added pools unavailable: " + e.message); return; }
  const svg = liveRg(); if (svg && RGV.k === k) rgnLayers(svg, vbOf(svg));
  if (SELV.sel && SELV.sel.tag) { const t = (PT.tags[k] || []).find((x) => x.id === SELV.sel.tag); if (t && t.candidate_id != null && SELV.sel.task !== "pool") selectTag(t); else selRedraw(); }
  clearTimeout(PT.t); if ((PT.tags[k] || []).some((t) => t.status === "queued")) PT.t = setTimeout(() => ptLoad(k, true), 30000);   // until the job has run
}
const ptRegion = () => RGV.k || region;
function selectTag(t) {
  if (t.candidate_id != null) { selectItem("pool", t.candidate_id).then(() => {}); SELV.sel.tag = t.id; return; }
  SELV.sel = { task: "tag", id: t.id, tag: t.id }; SELV.info = { ...t, task: "tag", region_id: ptRegion() }; SELV.chip = null; SELV.tab = "item"; store.set("ex-tab", "item"); selRedraw();
  const p = { id: "tag" + t.id, x: t.x, y: t.y }; queueChip(p, () => { if (SELV.sel && SELV.sel.tag === t.id) { SELV.chip = MAPV.pchips[p.id] ? { img: MAPV.pchips[p.id] } : MAPV.pchips[p.id] === null ? { none: true } : null; selRedraw(); } });
}
const _rgButtonsHTML = rgButtonsHTML;
rgButtonsHTML = function () {
  let h = _rgButtonsHTML(); if (!can("labeller")) return h;
  const tags = PT.tags[RGV.k] || [], waiting = tags.filter((t) => t.status === "queued").length;
  h += ` <span style="border-left:1px solid var(--line);margin:0 2px"></span><button class="btn ${PT.on ? "primary" : ""}" type="button" id="pt-add" aria-pressed="${PT.on}" title="Click the map where a pool was missed: the imagery there is analysed again and the result shown for you to verify">${PT.on ? "Click the map to add a pool… (Esc to stop)" : "＋ Add pool"}</button>`;
  if (tags.length) h += ` <span class="small muted">${tags.length} added${waiting ? `, ${waiting} waiting for analysis` : ""}</span>`;
  if (can("editor")) h += ` <button class="btn" type="button" id="pt-retune" title="Tune pool detection to this region's verified pools (5 or more) and re-scan the region for pools it missed (queues a job)">Find more pools like these</button>`;
  return h;
};
const svgPt = (svg, e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const m = svg.getScreenCTM(); if (!m) return null; const r = p.matrixTransform(m.inverse()); return [r.x, -r.y]; };
function ptMode(on) { PT.on = on; const svg = liveRg(); if (svg) svg.style.cursor = on ? "crosshair" : ""; const b = $("#rg-btns"); if (b) b.innerHTML = rgButtonsHTML(); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && PT.on) ptMode(false); });
document.addEventListener("click", async (e) => {
  const t = e.target; if (!t || !t.closest) return;
  if (t.closest("#pt-add")) { e.preventDefault(); ptMode(!PT.on); if (PT.on) toastMsg("Click the spot where a pool was missed (zoom in first for accuracy)"); return; }
  if (t.closest("#pt-retune")) { e.preventDefault(); const k = ptRegion();
    if (!confirm(`Tune pool detection to ${regLabel(k)}'s verified pools and re-scan the region for pools it missed?\n\nThis queues a job (pool_retune → imagery → model → publish); the re-scan reads the region's imagery again, within the daily imagery budget.`)) return;
    try { const r = await q(sb.rpc("retune_pools", { p_region: k })); toastMsg(`Queued: tuned to ${r.verified_pools} verified pools; follow it on 3 · Load`); if (typeof kickWorker === "function") kickWorker(true); }
    catch (err) { toastMsg("Not queued: " + err.message); } return; }
  const svg = t.closest("#rg-map svg");
  if (PT.on && svg && !t.closest("button") && !window._dragMoved) { e.preventDefault(); e.stopPropagation();
    const p = svgPt(svg, e), k = ptRegion(); if (!p) return;
    try { const r = await q(sb.rpc("tag_pool", { p_region: k, p_x: Math.round(p[0] * 100) / 100, p_y: Math.round(p[1] * 100) / 100 }));
      (PT.tags[k] = PT.tags[k] || []).push({ id: r.id, x: p[0], y: p[1], status: "queued", mine: true });
      toastMsg(r.job_queued ? "Pool added: the imagery here will be analysed again (job queued; the worker is starting)" : "Pool added to the analysis already queued for this region");
      if (r.job_queued && typeof kickWorker === "function") kickWorker(true);
      selectTag(PT.tags[k][PT.tags[k].length - 1]); ptLoad(k, true); }
    catch (err) { toastMsg("Not added: " + err.message); }
    const b = $("#rg-btns"); if (b) b.innerHTML = rgButtonsHTML(); return; }
  const tg = t.closest("[data-pt]"); if (tg && !window._dragMoved) { e.stopPropagation(); const tag = (PT.tags[ptRegion()] || []).find((x) => x.id === +tg.dataset.pt); if (tag) selectTag(tag); return; }
  const rm = t.closest("[data-ptdel]"); if (rm) { if (!confirm("Remove this added pool? (A candidate it found stays, with its labels.)")) return;
    try { await q(sb.rpc("delete_pool_tag", { p_id: +rm.dataset.ptdel })); SELV.sel = null; SELV.info = undefined; await ptLoad(ptRegion(), true); selRedraw(); } catch (err) { toastMsg("Not removed: " + err.message); } }
}, true);
// tags on the region map
const _rgnLayersPT = rgnLayers;
rgnLayers = function (svg, box) {
  _rgnLayersPT(svg, box);
  if (!svg || !svg.isConnected) return; const g = svg.querySelector("#rg-pres"); if (!g) return;
  if (PT.tags[RGV.k] === undefined && can("labeller")) { PT.tags[RGV.k] = []; ptLoad(RGV.k, true); }
  svg.style.cursor = PT.on ? "crosshair" : "";
  const px = box[2] / Math.max(1, svg.getBoundingClientRect().width || 800), r = 9 * px; let h = "";
  for (const t of PT.tags[RGV.k] || []) { const c = TAG_COL[t.status] || "#8a8a8a", sel = SELV.sel && SELV.sel.tag === t.id;
    h += `<g data-pt="${t.id}" style="cursor:pointer"><circle cx="${t.x}" cy="${-t.y}" r="${r}" fill="rgba(255,255,255,.15)" stroke="${c}" stroke-width="${(sel ? 3.5 : 2.5) * px}" ${t.status === "queued" ? `stroke-dasharray="${3 * px} ${2 * px}"` : ""}/>`
      + `<path d="M${t.x - r * 0.5} ${-t.y}h${r}M${t.x} ${-t.y - r * 0.5}v${r}" stroke="${c}" stroke-width="${2 * px}"/><title>Added pool: ${esc(TAG_TXT[t.status] || t.status)}${t.verified ? " (verified)" : ""}</title></g>`; }
  g.insertAdjacentHTML("beforeend", h);
};
// item pane: an added pool still waiting (or with nothing found) shows its state; one with a candidate shows the candidate,
// headed by what the analysis found
const _itemPaneHTML = itemPaneHTML;
itemPaneHTML = function () {
  const s = SELV.sel; if (!s || !s.tag) return _itemPaneHTML();
  const t = (PT.tags[ptRegion()] || []).find((x) => x.id === s.tag) || (SELV.info && SELV.info.task === "tag" ? SELV.info : null); if (!t) return _itemPaneHTML();
  const head = `<div class="note" style="margin:0 0 8px"><b>Added pool #${t.id}</b>: ${esc(TAG_TXT[t.status] || t.status)}${t.note ? ` <span class="small muted">(${esc(t.note)})</span>` : ""}
    ${t.mine || can("editor") ? ` <button type="button" class="btn" style="padding:0 6px" data-ptdel="${t.id}">Remove</button>` : ""}</div>`;
  if (s.task === "pool") return head + _itemPaneHTML();
  const chip = SELV.chip && SELV.chip.img ? `<img src="${SELV.chip.img}" alt="Aerial view of the spot" style="width:210px;border-radius:6px">` : SELV.chip && SELV.chip.none ? `<p class="small muted">No aerial image here.</p>` : `<p class="small muted">Image loading…</p>`;
  const what = t.status === "queued" ? "The worker analyses the imagery around this spot again: first with the capture's rules, then with rules tuned to this region's verified pools, then loosely. When it has run, the water body found here appears below for you to verify (Pool / Not pool)."
    : "Nothing pool-like was found here. If there is a pool, it may be covered, empty, shaded or under trees; remove this tag, or leave it as a record.";
  return `<div class="row" style="justify-content:space-between;align-items:baseline;gap:6px"><h3 style="margin:0">Added pool</h3><span class="small muted">${esc(regLabel(ptRegion()))}</span></div>${head}
    <div class="grid g2" style="gap:12px;align-items:start"><div>${chip}</div><p class="small">${esc(what)}</p></div>`;
};
// the selected candidate keeps its tag (so the pane stays headed by it after labelling)
const _selectItemPT = selectItem;
selectItem = async function (task, id) { const keep = SELV.sel && SELV.sel.tag && task === "pool" ? (PT.tags[ptRegion()] || []).find((t) => t.id === SELV.sel.tag && t.candidate_id === +id) : null;
  const p = _selectItemPT(task, id); if (keep) SELV.sel.tag = keep.id; else { const m = task === "pool" && (PT.tags[ptRegion()] || []).find((t) => t.candidate_id === +id); if (m) SELV.sel.tag = m.id; }
  return p; };
// a label saved on a tagged candidate refreshes the tags (verified)
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-sellab]"); if (b && SELV.sel && SELV.sel.tag) setTimeout(() => ptLoad(ptRegion(), true), 1500); });
// ↻ Refresh region data also reloads the tags
{ const f = refreshRegionData; refreshRegionData = async function (k) { const r = await f(k); await ptLoad(k, true); return r; }; }
