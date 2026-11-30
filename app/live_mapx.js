// ---------------------------------------------------------------- Explore maps: pool images, click-to-zoom dots, region map
// (docs/SPEC.md section 46)
// Data map: "Pool images" (under Pools) shows each detected pool as a small aerial chip cut in the browser from its public LINZ
// tile, kept the same size on screen at every close zoom (single pools are for editors). Blue pool dots navigate: a grouped dot
// zooms in until finer dots appear, a single pool zooms to its tile where the aerial imagery is drawn.
// Region detail: a zoomable map of the focus region, locked to its extent, with optional layers: pool dots, pool images,
// household (section) boundaries, garden area (green tint on the imagery, else dots sized by vegetated area) and aerial imagery.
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
    try { const u = await tileFor(+p.x, +p.y); if (!u) { MAPV.pchips[p.id] = null; continue; }
      const S = 96, cv = document.createElement("canvas"); cv.width = cv.height = S; const ctx = cv.getContext("2d"); ctx.fillStyle = "#222"; ctx.fillRect(0, 0, S, S);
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
  const d = e.target && e.target.closest && e.target.closest("[data-pz]"); if (!d || window._dragMoved) return;
  const svg = d.closest("svg"); if (!svg) return; e.stopPropagation(); e.preventDefault();
  const b = vbOf(svg), x = +d.dataset.x, y = +d.dataset.y, ar = b[3] / b[2];
  const w = d.dataset.pz === "pool" ? 140 : Math.max(300, b[2] / 4);   // a pool: its tile at imagery zoom; a group: four times closer
  setView(svg, [x - w / 2, y - (w * ar) / 2, w, w * ar]);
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

// ---- region detail map, locked to the region
const RGV = { box: null, k: null, pools: store.get("rg-pools", "1") === "1", pimg: store.get("rg-pimg", "0") === "1", sec: store.get("rg-sec", "0") === "1",
  garden: store.get("rg-garden", "0") === "1", img: store.get("rg-img", "1") === "1", items: {}, secs: {}, imgs: {}, t: null };
const RG_OPTS = [["pools", "Pool dots"], ["pimg", "Pool images"], ["sec", "Household boundaries (sections)"], ["garden", "Garden area"], ["img", "Aerial imagery"]];
function rgnMapHTML() {
  const g = D.regions[region]; if (!g) return "";
  const mid = store.get("metric", "PercPool"), m = M[mid] || M.PercPool, vals = g.suburbs.map((s) => resident(s) ? m.get(s) : null), col = classify(vals);
  const layers = g.suburbs.map((s, i) => ({ d: pathD(s.geom), fill: col(vals[i]), op: 0.85, stroke: "#fff", sw: 0.8, title: `${s.name}: ${vals[i] == null ? "no data" : fmt(vals[i], m.d)}` }));
  const full = mapBox(g.suburbs.map((s) => s.geom));
  if (RGV.k !== region) { RGV.k = region; RGV.box = null; }
  setTimeout(() => { const svg = $("#rg-map svg"); if (!svg) return; if (RGV.box) svg.setAttribute("viewBox", RGV.box.join(" ")); rgnLayers(svg, vbOf(svg)); }, 0);
  return `<div class="card" id="rgmap"><div class="row small" style="gap:10px;flex-wrap:wrap;margin-bottom:6px"><span class="muted">Show</span>${RG_OPTS.map(([k, l]) => `<label><input type="checkbox" data-rg="${k}" ${RGV[k] ? "checked" : ""}> ${l}</label>`).join("")}</div>
    <div id="rg-map">${zoomMap("rgn", layers, full).replace("</svg>", '<g id="rg-img"></g><g id="rg-sec" style="pointer-events:none"></g><g id="rg-pres"></g></svg>').replace('<button class="btn" type="button" data-zoom="sel">Selection</button>', "")}</div>
    ${legend(vals, m.d)}<p class="small muted" id="rg-note" style="margin:4px 0 0">Colour: ${esc(m.label)} (${esc(m.src)}). The map stays within ${esc(regLabel(region, g.label))}; zoom in for pools, gardens, household boundaries and imagery.</p></div>`;
}
const clampBox = (box, full) => { const w = Math.min(box[2], full[2]), h = box[3] * (w / box[2]); let x = box[0], y = box[1];
  x = Math.max(full[0], Math.min(x, full[0] + full[2] - w)); y = Math.max(full[1], Math.min(y, full[1] + full[3] - h)); return [x, y, w, h]; };
const _setView = setView;
setView = function (svg, box) {
  const z = svg.closest(".zmap"); if (!z || z.dataset.zmap !== "rgn") return _setView(svg, box);
  const full = svg.dataset.full.split(" ").map(Number), keep = BATCH.view, b = clampBox(box, full);
  svg.setAttribute("viewBox", b.join(" ")); RGV.box = b; BATCH.view = keep;   // the data map keeps its own view
  clearTimeout(RGV.t); RGV.t = setTimeout(() => rgnLayers(svg, b), 200);
};
const rgKey = (box) => box.map((v) => Math.round(v / 100)).join(",");
async function rgnLayers(svg, box) {
  if (!svg || !svg.isConnected) return; const k = RGV.k, px = box[2] / Math.max(1, svg.getBoundingClientRect().width || 800), key = rgKey(box);
  const bb = [box[0], -(box[1] + box[3]), box[0] + box[2], -box[1]], gI = svg.querySelector("#rg-img"), gS = svg.querySelector("#rg-sec"), gP = svg.querySelector("#rg-pres"), note = $("#rg-note");
  const close = box[2] <= 2500, want = [];
  // aerial imagery (and the garden tint) at imagery zoom
  if ((RGV.img || RGV.garden) && box[2] <= IMG_ZOOM) { const ik = key + (RGV.garden ? "|veg" : "") + (RGV.img ? "" : "|tint");
    const im = RGV.imgs[ik]; if (im === undefined) { RGV.imgs[ik] = null; want.push("imagery"); rgnImagery(svg, box, bb, ik); }
    gI.innerHTML = im && im.url ? `<image href="${im.url}" x="${im.bb[0]}" y="${-im.bb[3]}" width="${im.bb[2] - im.bb[0]}" height="${im.bb[3] - im.bb[1]}" preserveAspectRatio="none" opacity="${RGV.img ? 1 : 0.7}" style="pointer-events:none"/>` : ""; }
  else gI.innerHTML = "";
  // household boundaries
  if (RGV.sec && box[2] <= 2000) { const s = RGV.secs[key];
    if (s === undefined) { RGV.secs[key] = null; want.push("boundaries"); q(sb.rpc("map_sections", { p_region: k, p_x0: bb[0], p_y0: bb[1], p_x1: bb[2], p_y1: bb[3] })).then((r) => { RGV.secs[key] = r || []; rgnLayers(liveRg(svg), RGV.box || box); }).catch((e) => { RGV.secs[key] = []; if (note) note.textContent = "Household boundaries unavailable: " + e.message; }); }
    gS.innerHTML = (s || []).map((x) => `<path d="${pathD(x.g)}" fill="none" stroke="#ffd400" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join(""); }
  else gS.innerHTML = "";
  // pools and gardens (single items: editors)
  let h = "";
  if (close && (RGV.pools || RGV.pimg || RGV.garden)) { const it = RGV.items[key];
    if (it === undefined) { RGV.items[key] = null; want.push("pools and gardens"); q(sb.rpc("map_items", { p_region: k, p_x0: bb[0], p_y0: bb[1], p_x1: bb[2], p_y1: bb[3] })).then((r) => { RGV.items[key] = { pools: (r && r.pools) || [], greens: (r && r.greens) || [] }; rgnLayers(liveRg(svg), RGV.box || box); }).catch(() => { RGV.items[key] = { pools: [], greens: [] }; }); }
    if (it) {
      if (RGV.garden && !(box[2] <= IMG_ZOOM)) for (const p of it.greens) h += `<circle cx="${p.x}" cy="${-p.y}" r="${Math.max(Math.sqrt((+p.veg || 0) / Math.PI), 2 * px)}" fill="${PRES.green[1]}" fill-opacity=".45" stroke="${PRES.green[1]}" stroke-width="${0.6 * px}"><title>Garden ≈ ${fmt(p.veg)} m²</title></circle>`;
      if (RGV.pimg) h += poolChipsSVG(it.pools, px, () => rgnLayers(liveRg(svg), RGV.box || box));
      if (RGV.pools) for (const p of it.pools) { const r = Math.max(Math.sqrt((+p.area || 20) / Math.PI) + 3 * px, 5 * px);
        h += `<circle cx="${p.x}" cy="${-p.y}" r="${r + 1.5 * px}" fill="none" stroke="#fff" stroke-width="${4 * px}" style="pointer-events:none"/><circle data-pz="pool" data-x="${p.x}" data-y="${-p.y}" style="cursor:zoom-in" cx="${p.x}" cy="${-p.y}" r="${r}" fill="none" stroke="${POOL_BLUE}" stroke-width="${2.5 * px}"><title>Detected pool ≈ ${fmt(p.area)} m²: click to zoom to it</title></circle>`; }
      if (note) note.textContent = (it.pools.length + it.greens.length) ? `In view: ${fmt(it.pools.length)} pools, ${fmt(it.greens.length)} gardens.` : can("editor") ? "No pools or gardens in view." : "Single pools and gardens are visible to editors.";
    } }
  else if (note && !close) note.textContent = "Zoom in (under 2.5 km across) for pools, gardens and household boundaries; under 1.2 km for aerial imagery.";
  gP.innerHTML = h;
  if (want.length && note) note.textContent = `Loading ${want.join(", ")}…`;
}
const liveRg = (svg) => (svg && svg.isConnected) ? svg : $("#rg-map svg");
async function rgnImagery(svg, box, bb, key) {
  try {
    const ts = await regionTiles(RGV.k), urls = ts.filter((t) => t.bb[0] < bb[2] && t.bb[2] > bb[0] && t.bb[1] < bb[3] && t.bb[3] > bb[1]).map((t) => t.cog_url);
    if (!urls.length) { RGV.imgs[key] = { none: true }; return; }
    const W = Math.min(1400, Math.round((svg.getBoundingClientRect().width || 800) * Math.min(2, window.devicePixelRatio || 1))), H = Math.max(1, Math.round(W * box[3] / box[2]));
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const ctx = cv.getContext("2d");
    if (!RGV.img) { ctx.fillStyle = "rgba(0,0,0,0)"; ctx.fillRect(0, 0, W, H); }
    for (const u of urls.slice(0, 6)) { const got = await cogDraw(u, bb, W, H, ctx);
      if (got && RGV.garden && got.r.length >= 4) { const { r, w, h, dx, dy } = got, im = ctx.getImageData(dx, dy, w, h);
        for (let i = 0; i < w * h; i++) { const R_ = r[0][i], N = r[3][i], nd = (N - R_) / Math.max(1, N + R_), veg = nd > 0.2 && N >= 40;
          if (!RGV.img) { im.data[4 * i + 3] = veg ? 150 : 0; if (veg) { im.data[4 * i] = 40; im.data[4 * i + 1] = 200; im.data[4 * i + 2] = 60; } }
          else if (veg && im.data[4 * i + 3]) { im.data[4 * i] = im.data[4 * i] * 0.45 + 40 * 0.55; im.data[4 * i + 1] = im.data[4 * i + 1] * 0.45 + 220 * 0.55; im.data[4 * i + 2] = im.data[4 * i + 2] * 0.45 + 60 * 0.55; } }
        ctx.putImageData(im, dx, dy); } }
    RGV.imgs[key] = { url: cv.toDataURL(RGV.img ? "image/jpeg" : "image/png", 0.85), bb };
  } catch (e) { RGV.imgs[key] = { none: true }; const n = $("#rg-note"); if (n) n.textContent = "Imagery unavailable: " + e.message; }
  rgnLayers(liveRg(svg), RGV.box || box);
}
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.rg) return; RGV[t.dataset.rg] = t.checked; store.set("rg-" + t.dataset.rg, t.checked ? "1" : "0");
  const svg = $("#rg-map svg"); if (svg) rgnLayers(svg, vbOf(svg)); });
// Explore's region detail: the locked region map replaces the static one
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a), i = h.indexOf('<div class="card map" id="exmap">'); if (i < 0) return h;
    const tail = "Grey = suburbs with no residential sections.</p></div>", j = h.indexOf(tail, i); if (j < 0) return h;
    return h.slice(0, i) + rgnMapHTML() + h.slice(j + tail.length); }; }
