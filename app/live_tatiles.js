// ---------------------------------------------------------------- data map: layouts, territories, water services (docs/SPEC.md section 64)
// Layouts: Map (GIS), Suburb tiles (no map) and Territory tiles (no map, anonymous). Territories: this study's or all. Kinds of
// information are tabs added additively (Census, Property, Imagery, Climate, Water services). Water services are territory-level:
// smart meter deployments (grade A values) and the current charging scheme; each suburb takes its territory's value.
"use strict";
MAPV.cats = new Set(jget("map-cats", ["Census", "Property (LINZ)", "Imagery", "Climate", "Water services"]));
MAPV.taScope = store.get("map-tascope", "study"); MAPV.taSize = store.get("map-tasize", "sections");
// ---- territory-level water service statistics
const today_ = () => new Date().toISOString().slice(0, 10);
function taOfSub(s, g) { if (s.__ta === undefined) s.__ta = (typeof taCodeOfName === "function" && taCodeOfName(s.ta)) || g.ta_code || null; return s.__ta; }
function taMeters(code) {
  const rows = (MD.rows || []).filter((r) => r.ta_code === code); if (!rows.length) return null;
  const inst = rows.reduce((t, r) => t + (+r.meters_installed || 0), 0), conn = Math.max(0, ...rows.map((r) => +r.connections_total || 0));
  const smart = rows.some((r) => r.read_method === "fixed-network" || r.network) ? 1 : 0;
  return { inst: inst || null, conn: conn || null, cov: inst && conn ? 100 * inst / conn : null, smart };
}
function taCharge(code) {
  const rs = (D.water_rates || []).filter((w) => w.TA_CODE === code && (!w.VALID_FROM || w.VALID_FROM <= today_())).sort((a, b) => String(b.VALID_FROM).localeCompare(String(a.VALID_FROM)));
  const w = rs[0]; if (!w) return null;
  return { fixed: w.FIXED_PA == null ? null : +w.FIXED_PA, vol: w.VOLUMETRIC_PA == null ? null : +w.VOLUMETRIC_PA, volumetric: /volumetric|two-part/i.test(w.CHARGING_TYPE || "") || +w.VOLUMETRIC_PA > 0 ? 1 : 0 };
}
const WS_TA = {};
const subTa = (s) => { const hit = allSubs().find((x) => x.s === s); return hit ? taOfSub(s, hit.g) : null; };
const WS = [
  ["m_cov", "Smart meter coverage (%)", 0, (c) => (taMeters(c) || {}).cov, "Meters installed ÷ water connections, from smart meter deployments (values a council or tender document states)."],
  ["m_inst", "Smart meters installed", 0, (c) => (taMeters(c) || {}).inst, "Meters installed across the territory's deployment phases (grade A values)."],
  ["m_smart", "Smart metering (1 = yes)", 0, (c) => { const m = taMeters(c); return m ? m.smart : null; }, "1 where a deployment reads meters over a fixed network; territories with no deployment on record show no data."],
  ["c_fixed", "Fixed water charge ($/yr)", 0, (c) => (taCharge(c) || {}).fixed, "The current residential fixed water charge (drinking water only)."],
  ["c_vol", "Volumetric water charge ($/m³)", 2, (c) => (taCharge(c) || {}).vol, "The current residential per-m³ water charge (drinking water only)."],
  ["c_volumetric", "Charged by volume (1 = yes)", 0, (c) => { const r = taCharge(c); return r ? r.volumetric : null; }, "1 where households pay for the water they use (volumetric or two-part charging); 0 for fixed charges only."]];
for (const [k, l, d, f, info] of WS) { if (FILLS.some((x) => x[0] === k)) continue; FILLS.push([k, l, d, (s) => { const c = subTa(s); return c ? f(c) : null; }, [k.startsWith("m_") ? "meters" : "rates"]]); WS_TA[k] = f; INFO[k] = info; }

if (MD.rows == null && typeof mdLoad === "function") mdLoad().then(() => { if (typeof restyle === "function" && $("#mv-map")) restyle(true); });
// ---- layers, combined additively: Map (GIS), Territories, Suburbs. With the map: suburbs as outlines, territories as their
// outlines filled by value. Without it: a cartogram with no GIS information. Territories are rectangles packed without gaps,
// area proportional to their water service, placed roughly where they are (a geographic treemap); the North and South Islands
// are outlined around their territories; suburbs are packed the same way inside their territory. Nothing is named: territories
// are labelled by rank of value (T1 = highest) and tooltips give values only.
MAPV.layers = new Set(jget("map-layers", ["map", "suburbs"]));
const syncLayout = () => { MAPV.layout = MAPV.layers.has("map") ? "geo" : "carto"; };
syncLayout();
const ctr = (geom) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of geom || []) for (const ring of poly) for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [(x0 + x1) / 2, (y0 + y1) / 2]; };
// geographic treemap: split the items at the weight median along the rectangle's longer side, ordered by position (west to
// east, or north to south), so neighbours stay neighbours and the rectangle is filled with no gaps
function geoTreemap(items, r, out) {
  if (!items.length) return out; if (items.length === 1) { out.push({ ...items[0], r }); return out; }
  const wide = r[2] >= r[3], sorted = items.slice().sort((a, b) => wide ? a.x - b.x : b.y - a.y);
  const tot = sorted.reduce((t, i) => t + i.w, 0); let acc = 0, k = 0;
  while (k < sorted.length - 1 && acc + sorted[k].w <= tot / 2) acc += sorted[k++].w; if (k === 0) { acc = sorted[0].w; k = 1; }
  const f = acc / tot, A = sorted.slice(0, k), B = sorted.slice(k);
  if (wide) { geoTreemap(A, [r[0], r[1], r[2] * f, r[3]], out); geoTreemap(B, [r[0] + r[2] * f, r[1], r[2] * (1 - f), r[3]], out); }
  else { geoTreemap(A, [r[0], r[1], r[2], r[3] * f], out); geoTreemap(B, [r[0], r[1] + r[3] * f, r[2], r[3] * (1 - f)], out); }
  return out;
}
MAPV.taScale = store.get("map-tascale", "linear");
MAPV.fill2 = store.get("map-fill2", "") || null; MAPV.fill3 = store.get("map-fill3", "") || null;
// Stats NZ census measures per territory (ta_census), for territory values of the census statistics
const TAC = { rows: null };
const TAC_COL = { hh_size: "hh_size_mean", income: "income_median", owner: "pct_owner_all", separate: "pct_separate", bedrooms: "bedrooms_mean_all" };
async function tacLoad() { if (TAC.rows) return; TAC.rows = []; try { TAC.rows = await q(sb.from("ta_census").select("*")); } catch (_) {} if ($("#mv-map")) restyle(true); }
function censusTA(k, code) { const col = TAC_COL[k]; if (!col || !TAC.rows) return undefined; const rs = TAC.rows.filter((r) => r.ta_code === code); if (!rs.length) return null;
  const y = MAPV.year && rs.some((r) => String(r.year) === String(MAPV.year)) ? String(MAPV.year) : String(Math.max(...rs.map((r) => r.year)));
  const r = rs.find((x) => String(x.year) === y); return r && r[col] != null ? +r[col] : null; }
// a territory's value of a statistic: water services and census from territory figures, others weighted over its suburbs
function taValue(f, code, subs) { if (WS_TA[f[0]]) return WS_TA[f[0]](code); const c = censusTA(f[0], code); if (c !== undefined) return c;
  let sw = 0, vw = 0; for (const { s } of subs) { const v = f[3] ? f[3](s) : null, w = Math.max(1, +s.sections || 1); if (finite(v)) { sw += w; vw += v * w; } } return sw ? vw / sw : null; }
// the second statistic (Ctrl+click in the legend) colours boundaries: of suburbs when suburbs are shown, else of territories
const ORANGE = ["#fdd0a2", "#fdae6b", "#fd8d3c", "#e6550d", "#a63603"];
const f2 = () => MAPV.fill2 ? fillOf(MAPV.fill2) : null;
const col2 = (v) => { const f = f2(); if (!f) return null; const sc = scaleFor(f); return sc && v != null && finite(v) ? interp(ORANGE, sc.t(v)) : "#bbbbbb"; };
// the third statistic colours the water service areas themselves (around their suburbs; in map view under them)
const GREEN = ["#e5f5e0", "#a1d99b", "#74c476", "#31a354", "#006d2c"];
const f3 = () => MAPV.fill3 ? fillOf(MAPV.fill3) : null;
const col3 = (v) => { const f = f3(); if (!f) return null; const sc = scaleFor(f); return sc && v != null && finite(v) ? interp(GREEN, sc.t(v)) : "#dddddd"; };
function fill2Stroke() { const f = f2(); if (!f || !f[3] || !MAPV.layers.has("suburbs")) return null; return (s) => col2(f[3](s)); }
// area scale: linear, or logarithmic (log₁₀(1 + n)) so small territories and suburbs stay visible beside large ones
const scaleW = (w) => MAPV.taScale === "log" ? Math.max(0.05, Math.log10(1 + Math.max(0, w))) : Math.max(1, w);
// text at a size browsers render (they cap font sizes, and map units are metres): drawn at 100 and scaled to the size wanted
const svgText = (x, y, size, txt, attrs, css) => `<text transform="translate(${x},${y}) scale(${size / 100})" style="pointer-events:none;font-size:100px;${css || ""}" ${attrs || ""}>${esc(txt)}</text>`;
function carto() {
  const f = fillOf(MAPV.fill), st = studyOf_(), inStudy = (c) => st && (st.ta_codes || []).includes(c);
  const tas = (BATCH.tas || []).filter((t) => MAPV.taScope === "all" || inStudy(t.code));
  const subsBy = new Map(); for (const x of allSubs()) { if (!resident(x.s)) continue; const c = taOfSub(x.s, x.g); if (!c) continue; (subsBy.get(c) || subsBy.set(c, []).get(c)).push(x); }
  const loadedSec = [...subsBy.values()].flat().reduce((t, x) => t + (+x.s.sections || 0), 0), loadedSa2 = tas.filter((t) => subsBy.has(t.code)).reduce((t, x) => t + (+x.sa2 || 0), 0);
  const perSa2 = loadedSa2 ? loadedSec / loadedSa2 : 400;
  const T = tas.map((t) => { const subs = subsBy.get(t.code) || [], sec = subs.reduce((a, x) => a + (+x.s.sections || 0), 0);
    const v = taValue(f, t.code, subs), v2 = f2() ? taValue(f2(), t.code, subs) : null, v3 = f3() ? taValue(f3(), t.code, subs) : null;
    const sz = FILLS.find((x) => x[0] === MAPV.taSize && x[3]), szv = sz ? taValue(sz, t.code, subs) : null;
    const w = sz ? (finite(szv) && szv > 0 ? szv : null) : MAPV.taSize === "equal" ? 1 : MAPV.taSize === "connections" ? ((taMeters(t.code) || {}).conn || (sec || (+t.sa2 || 1) * perSa2)) : (sec || (+t.sa2 || 1) * perSa2);
    const [x, y] = t.geom && t.geom.coordinates ? ctr(t.geom.coordinates) : [0, 0];
    // island from where the territory is (NZTM centre): north of Cook Strait, or the lower North Island east of it
    const isl = y > 5500000 || (x > 1720000 && y > 5350000 && x < 2100000) ? "N" : "S";
    return { code: t.code, w: w == null ? null : scaleW(w), x, y, v, v2, v3, subs, isl }; });
  { const pos = T.map((t) => t.w).filter((w) => w != null && w > 0), mn = pos.length ? Math.min(...pos) : 1; for (const t of T) if (t.w == null || !(t.w > 0)) t.w = mn; }   // no value: the smallest size
  // numbers: the study's territories in the order of Regions in this study, then the others by value
  const ord = taOrder(), rank = T.slice().sort((a, b) => { const ia = ord.indexOf(a.code), ib = ord.indexOf(b.code);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib); return (b.v == null) - (a.v == null) || (b.v ?? 0) - (a.v ?? 0); }); rank.forEach((t, i) => { t.rank = i + 1; });
  // squares at their territories' real positions (NZTM), side ∝ √weight, then overlaps pushed apart with a pull back toward
  // the real position (a Demers cartogram): each island keeps its shape and neighbours stay neighbours, with little space between
  const cells = T.map((t) => ({ ...t, cx: t.x, cy: t.y }));
  const nn = cells.map((a) => Math.min(...cells.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
  const ks = cells.map((c, i) => isFinite(nn[i]) ? nn[i] / Math.sqrt(c.w) : null).filter((k) => k).sort((a, b) => a - b);
  // squares fill about 85% of each island's area (the hull of the territories' centres); few territories: from their spacing
  const shoe = (h) => Math.abs(h.reduce((t, p, i) => { const q = h[(i + 1) % h.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const hullOf = (pts) => { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const area = ["N", "S"].reduce((t, k) => { const l = cells.filter((c) => c.isl === k); return t + (l.length >= 3 ? shoe(hullOf(l.map((c) => [c.x, c.y]))) : 0); }, 0);
  const sw = cells.reduce((t, c) => t + c.w, 0);
  const kSpacing = ks.length ? ks[Math.floor(ks.length / 2)] * 0.85 : 20000 / Math.sqrt(Math.max(1, ...cells.map((c) => c.w)));
  const kk = cells.length >= 6 && area > 0 ? Math.max(kSpacing, Math.sqrt(0.85 * area / sw)) : kSpacing;
  for (const c of cells) c.s = kk * Math.sqrt(c.w);
  // spacing between water service areas: at least this fraction of the pair's mean side (Export settings; default 0.12)
  const SPACE = 1 + ((typeof MSTYLE === "object" && MSTYLE.spacing !== "" && MSTYLE.spacing != null) ? +MSTYLE.spacing : 0.12);
  // each island's weighted centre: squares are drawn toward it (packing them together) while overlaps push them apart
  const IC = {}; for (const k of ["N", "S"]) { const l = cells.filter((c) => c.isl === k), w = l.reduce((t, c) => t + c.w, 0) || 1; IC[k] = [l.reduce((t, c) => t + c.x * c.w, 0) / w, l.reduce((t, c) => t + c.y * c.w, 0) / w]; }
  for (let it = 0; it < 1200; it++) { let moved = false;
    for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++) { const A = cells[a], B = cells[b], gap = (A.s + B.s) / 2 * SPACE;
      const dx = B.cx - A.cx, dy = B.cy - A.cy, ox = gap - Math.abs(dx), oy = gap - Math.abs(dy); if (ox <= 0 || oy <= 0) continue; moved = true;
      const wa = B.w / (A.w + B.w), wb = A.w / (A.w + B.w);   // the smaller square moves more
      if (ox < oy) { const sx = Math.sign(dx || 1) * ox; A.cx -= sx * wa; B.cx += sx * wb; } else { const sy = Math.sign(dy || 1) * oy; A.cy -= sy * wa; B.cy += sy * wb; } }
    for (const c of cells) { const g = IC[c.isl]; c.cx += (c.x - c.cx) * 0.01 + (g[0] - c.cx) * 0.03; c.cy += (c.y - c.cy) * 0.01 + (g[1] - c.cy) * 0.03; }   // pull back toward the real place (keeps it compact)
    if (!moved && it > 600) break; }
  // optional maximum spacing (Export settings): squares farther than the limit from their nearest neighbour move toward it,
  // overlaps still pushed apart, so groups close up even where that departs from the real distances
  const MS = (typeof MSTYLE === "object" && MSTYLE.maxGap != null && MSTYLE.maxGap !== "") ? +MSTYLE.maxGap : null;
  if (MS != null && cells.length > 1) { const med = cells.map((c) => c.s).sort((a, b) => a - b)[Math.floor(cells.length / 2)], lim = MS * med;
    for (let it = 0; it < 400; it++) { let moved = false;
      for (const A of cells) { let best = null, bg = Infinity;
        for (const B of cells) { if (B === A) continue; const gx = Math.abs(B.cx - A.cx) - (A.s + B.s) / 2, gy = Math.abs(B.cy - A.cy) - (A.s + B.s) / 2, g = gx > 0 && gy > 0 ? Math.hypot(gx, gy) : Math.max(gx, gy, 0); if (g < bg) { bg = g; best = B; } }
        if (best && bg > lim) { const d = Math.hypot(best.cx - A.cx, best.cy - A.cy) || 1, m = Math.min(bg - lim, d) * 0.3; A.cx += (best.cx - A.cx) / d * m; A.cy += (best.cy - A.cy) / d * m; moved = true; } }
      for (let a2 = 0; a2 < cells.length; a2++) for (let b2 = a2 + 1; b2 < cells.length; b2++) { const A = cells[a2], B = cells[b2], gap = (A.s + B.s) / 2 * SPACE;
        const dx = B.cx - A.cx, dy = B.cy - A.cy, ox = gap - Math.abs(dx), oy = gap - Math.abs(dy); if (ox <= 0 || oy <= 0) continue;
        if (ox < oy) { const sx = Math.sign(dx || 1) * ox / 2; A.cx -= sx; B.cx += sx; } else { const sy = Math.sign(dy || 1) * oy / 2; A.cy -= sy; B.cy += sy; } }
      if (!moved) break; } }
  // optional maximum gap between the islands (Export settings): the South Island's squares move together toward the North
  // Island until the closest pair is that far apart (never overlapping)
  const IG = (typeof MSTYLE === "object" && MSTYLE.islandGap != null && MSTYLE.islandGap !== "") ? +MSTYLE.islandGap : null;
  const NI = cells.filter((c) => c.isl === "N"), SI = cells.filter((c) => c.isl === "S");
  if (IG != null && NI.length && SI.length) { const medS = cells.map((c) => c.s).sort((a, b) => a - b)[Math.floor(cells.length / 2)], lim = IG * medS;
    const cen = (l) => [l.reduce((t, c) => t + c.cx, 0) / l.length, l.reduce((t, c) => t + c.cy, 0) / l.length], a = cen(NI), b = cen(SI), v = [a[0] - b[0], a[1] - b[1]];
    const gapAt = (t) => { let g = Infinity; for (const A of NI) for (const B of SI) { const dx = Math.abs(A.cx - (B.cx + v[0] * t)) - (A.s + B.s) / 2, dy = Math.abs(A.cy - (B.cy + v[1] * t)) - (A.s + B.s) / 2;
      const d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); if (d < g) g = d; } return g; };
    if (gapAt(0) > lim) { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (gapAt(m) >= lim) lo = m; else hi = m; }
      for (const c of SI) { c.cx += v[0] * lo; c.cy += v[1] * lo; } } }
  for (const c of cells) c.r = [c.cx - c.s / 2, -c.cy - c.s / 2, c.s, c.s];   // svg: y down
  // island outlines: the convex hull around each island's squares, padded
  const hull = (pts) => { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const boxes = ["N", "S"].map((k) => { const l = cells.filter((c) => c.isl === k); if (!l.length) return null; const medS2 = cells.map((c) => c.s).sort((a, b) => a - b)[Math.floor(cells.length / 2)], pad = (MSTYLE.islandPad === "" || MSTYLE.islandPad == null ? 0.25 : +MSTYLE.islandPad) * medS2;
    const pts = l.flatMap((c) => [[c.r[0] - pad, c.r[1] - pad], [c.r[0] + c.r[2] + pad, c.r[1] - pad], [c.r[0] - pad, c.r[1] + c.r[3] + pad], [c.r[0] + c.r[2] + pad, c.r[1] + c.r[3] + pad]]);
    const h = hull(pts), topP = h.reduce((a, p) => p[1] < a[1] ? p : a, h[0]); return { k, topX: topP[0], d: "M" + h.map((p) => p.map(Math.round).join(",")).join("L") + "Z", top: Math.min(...h.map((p) => p[1])), left: Math.min(...h.map((p) => p[0])) }; }).filter(Boolean);
  const xs = cells.flatMap((c) => [c.r[0], c.r[0] + c.r[2]]), ys = cells.flatMap((c) => [c.r[1], c.r[1] + c.r[3]]);
  const m = (Math.max(...xs) - Math.min(...xs)) * 0.08 || 1000, bbox = xs.length ? [Math.min(...xs) - m, Math.min(...ys) - 3 * m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 4 * m] : [0, 0, 1000, 1000];
  for (const c of cells) { const pad = Math.min(c.r[2], c.r[3]) * (f3() ? 0.1 : 0.04), ir = [c.r[0] + pad, c.r[1] + pad, c.r[2] - 2 * pad, c.r[3] - 2 * pad];
    c.subcells = MAPV.layers.has("suburbs") ? geoTreemap(c.subs.map(({ s, g }) => { const [sx, sy] = centroid(s), sz = FILLS.find((x) => x[0] === MAPV.taSize && x[3]), v = sz ? sz[3](s) : null;
      return { w: scaleW(sz ? (finite(v) && v > 0 ? v : 1e-6) : Math.max(1, +s.sections || 1)), x: sx, y: sy, s, g }; }), ir, []) : []; }
  return { cells, boxes, f, bbox };
}
{ const f = drawDataMap; drawDataMap = async function () {
    syncLayout(); if (MAPV.layout !== "carto") return f();
    const host = $("#mv-map"); if (!host) return; try { if (!BATCH.tas) BATCH.tas = await q(sb.rpc("ta_outlines", { p_tol: 200 })); } catch (_) { BATCH.tas = BATCH.tas || []; }
    const C = carto(), box = C.bbox;
    host.innerHTML = zoomMap("ovw", [], box).replace("</svg>", '<g id="mv-glyph"></g><g id="mv-pres"></g><g id="mv-lab" style="pointer-events:none"></g></svg>');
    const svg = host.querySelector("svg"); if (svg) { BATCH.view = null; setView(svg, box); MAPV.study = "__carto"; }
    const i = $("#mv-info"); if (i) i.innerHTML = ""; const b = $('#mv-map [data-extab2="region"]'); if (b) b.remove(); legendHTML(); }; }
{ const f = dynLayers; dynLayers = function (svg, box) {
    if (MAPV.layout !== "carto") { f(svg, box); return taOnMap(svg); }
    const gG = svg.querySelector("#mv-glyph"); if (!gG) return; const C = carto(), cl = C.f[3] ? scaleFor(C.f) : null, val = (v) => finite(v) ? fmt(v, C.f[2]) : "no data";
    const showT = MAPV.layers.has("territories"), showS = MAPV.layers.has("suburbs"); let h = "";
    for (const c of C.cells) {
      if (showS && f3()) h += `<rect x="${c.r[0]}" y="${c.r[1]}" width="${c.r[2]}" height="${c.r[3]}" fill="${col3(c.v3)}" stroke="none"><title>T${c.rank}: ${esc(f3()[1])} ${esc(val(c.v3))}</title></rect>`;
      if (showS) for (const sc of c.subcells) { const v = C.f[3] ? C.f[3](sc.s) : null;
        const e2 = f2() && f2()[3] ? col2(f2()[3](sc.s)) : null;
        h += `<rect x="${sc.r[0]}" y="${sc.r[1]}" width="${sc.r[2]}" height="${sc.r[3]}" fill="${colourOf(v, cl) || "var(--land)"}" stroke="${e2 || MSTYLE.stroke}" stroke-width="${e2 ? Math.max(1.5, MSTYLE.strokeW * 1.4) : MSTYLE.strokeW * 0.4}" vector-effect="non-scaling-stroke"><title>Suburb: ${esc(val(v))}</title></rect>`; }
      if (showT || !showS) h += `<rect x="${c.r[0]}" y="${c.r[1]}" width="${c.r[2]}" height="${c.r[3]}" fill="${showS ? "none" : colourOf(c.v, cl) || "var(--land)"}" stroke="${f2() ? col2(c.v2) : showS ? MSTYLE.taStroke : MSTYLE.stroke}" stroke-width="${f2() ? Math.max(2.5, (showS ? MSTYLE.taStrokeW : MSTYLE.strokeW) * 2.2) : showS ? MSTYLE.taStrokeW : MSTYLE.strokeW}" vector-effect="non-scaling-stroke"><title>T${c.rank}: ${esc(val(c.v))} (${esc(C.f[1])})</title></rect>`
        + (!showS && f3() ? `<rect x="${c.r[0] + c.r[2] * 0.12}" y="${c.r[1] + c.r[3] * 0.12}" width="${c.r[2] * 0.76}" height="${c.r[3] * 0.76}" fill="none" stroke="${col3(c.v3)}" stroke-width="${Math.min(c.r[2], c.r[3]) * 0.08}"/>` : "")
        + (showT && c.r[2] > C.bbox[2] * 0.05 ? svgText(c.r[0] + c.r[2] / 2, c.r[1] + c.r[3] / 2, Math.min(c.r[2], c.r[3]) * 0.2 * MSTYLE.labelSize, `T${c.rank}`, `text-anchor="middle" dominant-baseline="middle" font-weight="600" paint-order="stroke" stroke="${MSTYLE.bg}" stroke-width="3"`, `fill:${MSTYLE.labelColour};font-family:${MSTYLE.labelFont}`) : ""); }
    const fs = Math.max(C.bbox[2], C.bbox[3]) * 0.03;
    for (const b of C.boxes) h += `<path d="${b.d}" fill="none" stroke="${MSTYLE.island}" stroke-width="${MSTYLE.islandW}" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="pointer-events:none"/>${svgText(b.topX + (+MSTYLE.islandLabelDx || 0) * fs, b.top - fs * 0.4 * MSTYLE.islandLabelSize + (+MSTYLE.islandLabelDy || 0) * fs, fs * MSTYLE.islandLabelSize, b.k === "N" ? "North Island" : "South Island", `text-anchor="middle"`, `fill:${MSTYLE.islandLabelColour};font-family:${MSTYLE.labelFont}`)}`;
    gG.innerHTML = h;
    for (const id of ["mv-pres", "mv-lab", "mv-selx"]) { const g = svg.querySelector("#" + id); if (g) g.innerHTML = ""; }
    MAPV.note = `No map: ${C.cells.length} territories as squares placed where they are (pushed apart to avoid overlap), area ∝ ${MAPV.taScale === "log" ? "log of " : ""}${MAPV.taSize === "equal" ? "equal" : MAPV.taSize === "connections" ? "water connections" : "residential sections"}${showS ? "; suburbs inside, area ∝ residential sections" : ""}. Unnamed: territories numbered in the order of Regions in this study (then others by value).`;
    const n = $("#mv-note"); if (n) n.textContent = MAPV.note; }; }
// with the map: territories as their outlines, filled by the territory's value when suburbs are off
function taOnMap(svg) {
  if (!svg || !svg.isConnected) return; let g = svg.querySelector("#mv-ta");
  if (!MAPV.layers.has("territories")) { if (g) g.remove(); return; }
  if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "mv-ta"; g.style.pointerEvents = "none"; const gl = svg.querySelector("#mv-glyph"); svg.insertBefore(g, MAPV.layers.has("suburbs") ? null : gl); }
  const C = carto(), cl = C.f[3] ? scaleFor(C.f) : null, byCode = new Map(C.cells.map((c) => [c.code, c]));
  g.innerHTML = (BATCH.tas || []).filter((t) => byCode.has(t.code) && t.geom && t.geom.coordinates).map((t) => { const c = byCode.get(t.code);
    const e2 = f2() ? col2(c.v2) : null;   // the territory's aggregate of the second statistic (its suburbs' edges show their own)
    return `<path d="${pathD(t.geom.coordinates)}" fill="${MAPV.layers.has("suburbs") ? (f3() ? col3(c.v3) : "none") : colourOf(c.v, cl) || "var(--land)"}" fill-opacity=".85" stroke="${e2 || "var(--ink)"}" stroke-width="${e2 ? 3 : 1.6}" vector-effect="non-scaling-stroke"/>`; }).join("");
}
// with the map, suburbs off: no suburb glyphs
{ const f = glyphs; glyphs = function (box, px) { return MAPV.layout === "geo" && !MAPV.layers.has("suburbs") ? "" : f(box, px); }; }
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if (MAPV.layout === "carto" && t.closest("#mv-map [data-mvsub]")) { e.stopPropagation(); e.preventDefault(); return; }
  if ((b = t.closest("[data-mvlayer]"))) { const k = b.dataset.mvlayer; MAPV.layers.has(k) ? MAPV.layers.delete(k) : MAPV.layers.add(k); store.set("map-layers", JSON.stringify([...MAPV.layers])); syncLayout(); return restyle(true); }
  if ((b = t.closest("[data-mvscope]"))) { MAPV.taScope = b.dataset.mvscope; store.set("map-tascope", MAPV.taScope); return restyle(true); }
  if ((b = t.closest("[data-mvcat]"))) { const g = b.dataset.mvcat; MAPV.cats.has(g) ? MAPV.cats.delete(g) : MAPV.cats.add(g); store.set("map-cats", JSON.stringify([...MAPV.cats])); return legendHTML(); } }, true);
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-mvtascale]"); if (!b) return; MAPV.taScale = b.dataset.mvtascale; store.set("map-tascale", MAPV.taScale); restyle(true); });
document.addEventListener("change", (e) => { const t = e.target; if (t && t.dataset && t.dataset.mvtasize) { MAPV.taSize = t.dataset.mvtasize; store.set("map-tasize", MAPV.taSize); restyle(true); } });
// ---- the study's order of regions (Regions in this study, ↑ ↓): kept per study; territory numbers T1, T2, … follow it
// (territories of the study in that order, then any others by value)
const orderKey = () => { const st = studyOf_(); return "region-order-" + (st ? st.id : "all"); };
function orderRows(rows) { const o = jget(orderKey(), []); const pos = (k) => { const i = o.indexOf(k); return i < 0 ? 1e6 : i; };
  const base = rows.map((r) => r.k); rows.sort((a, b) => pos(a.k) - pos(b.k) || base.indexOf(a.k) - base.indexOf(b.k)); return ""; }
function taOrder() { const rows = (typeof studyRegions === "function" ? studyRegions() : []).map(([k]) => ({ k })); orderRows(rows);
  const out = []; for (const { k } of rows) { const tc = ((D.index || []).find((r) => r.id === k) || {}).ta_code; if (tc && !out.includes(tc)) out.push(tc); } return out; }
function orderCell(r, rows) { const tc = ((D.index || []).find((x) => x.id === r.k) || {}).ta_code, n = taOrder().indexOf(tc) + 1, i = rows.indexOf(r);
  return `<span class="tag" title="Territory number on the data map">${n ? "T" + n : "–"}</span> <button type="button" class="btn" style="padding:0 5px" data-rorder="${esc(r.k)}|-1" ${i === 0 ? "disabled" : ""} aria-label="Move up">↑</button><button type="button" class="btn" style="padding:0 5px" data-rorder="${esc(r.k)}|1" ${i === rows.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>`; }
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-rorder]"); if (!b) return; e.stopPropagation(); e.preventDefault();
  const [k, d] = b.dataset.rorder.split("|"), rows = studyRegions().map(([kk]) => ({ k: kk })); orderRows(rows); const ks = rows.map((r) => r.k), i = ks.indexOf(k), j = i + +d;
  if (i < 0 || j < 0 || j >= ks.length) return; [ks[i], ks[j]] = [ks[j], ks[i]]; store.set(orderKey(), JSON.stringify(ks));
  const y = scrollY; render(); scrollTo(0, y); }, true);

tacLoad();
// Ctrl+click (⌘+click) a statistic in the legend: the second statistic, colouring boundaries (again to clear)
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvfill]"); if (!b || !(e.ctrlKey || e.metaKey)) return;
  e.stopPropagation(); e.preventDefault(); const k = b.dataset.mvfill;
  if (k === "none") { MAPV.fill2 = MAPV.fill3 = null; } else if (MAPV.fill2 === k) MAPV.fill2 = null; else if (MAPV.fill3 === k) MAPV.fill3 = null;
  else if (!MAPV.fill2) MAPV.fill2 = k; else MAPV.fill3 = k;
  store.set("map-fill2", MAPV.fill2 || ""); store.set("map-fill3", MAPV.fill3 || ""); restyle(true); }, true);
{ const f = legendHTML; legendHTML = function () { f(); const el = $("#mv-legend"); if (!el || el.querySelector("#ms-panel")) return;
    const b2 = MAPV.fill2 && el.querySelector(`[data-mvfill="${MAPV.fill2}"]`); if (b2) { b2.style.boxShadow = "inset 3px 0 0 #e6550d"; b2.title = "Second statistic: colours boundaries (Ctrl+click to clear)"; }
    const b3 = MAPV.fill3 && el.querySelector(`[data-mvfill="${MAPV.fill3}"]`); if (b3) { b3.style.boxShadow = (b3 === b2 ? "inset 3px 0 0 #e6550d, " : "") + "inset 6px 0 0 #31a354"; b3.title = "Third statistic: colours water service areas (Ctrl+click to clear)"; }
    const f3x = f3(), html3 = f3x && f3x[3] ? `<div style="margin-top:4px"><div class="muted" style="font-size:11px">Water service areas coloured by${MAPV.layers.has("suburbs") ? " (around their suburbs)" : " (inner band)"}:</div>${spectrumHTML(scaleFor(f3x), GREEN, f3x[1], f3x[4])}<button type="button" class="btn" data-mvfill3clear style="padding:0 6px">Clear third statistic</button></div>` : "";
    el.insertAdjacentHTML("afterbegin", displayTableHTML()); }; }

document.addEventListener("click", (e) => { if (!e.target || !e.target.closest) return;
  if (e.target.closest("[data-mvfill2clear]")) { MAPV.fill2 = null; store.set("map-fill2", ""); restyle(true); }
  if (e.target.closest("[data-mvfill3clear]")) { MAPV.fill3 = null; store.set("map-fill3", ""); restyle(true); } });

// ---- Display: one row per visual property, each with its statistic; ↑ ↓ swap statistics between properties
const SIZE_KEYS = [["sections", "Residential sections (water service size)"], ["connections", "Water connections (meter data)"], ["equal", "Equal"]];
const CHANNELS = [
  { id: "fill", label: "Area fill", note: () => MAPV.layers.has("suburbs") ? "suburbs" : "water service areas", get: () => MAPV.fill, set: (k) => { MAPV.fill = k || "none"; store.set("map-fill", MAPV.fill); }, stops: () => RAMP },
  { id: "edge", label: "Boundary colour", note: () => MAPV.layers.has("suburbs") ? "suburb edges; WSA outlines aggregate" : "water service area outlines", get: () => MAPV.fill2, set: (k) => { MAPV.fill2 = k && k !== "none" ? k : null; store.set("map-fill2", MAPV.fill2 || ""); }, stops: () => ORANGE },
  { id: "wsa", label: "Water service area colour", note: () => MAPV.layers.has("map") ? "under its suburbs" : MAPV.layers.has("suburbs") ? "around its suburbs" : "inner band", get: () => MAPV.fill3, set: (k) => { MAPV.fill3 = k && k !== "none" ? k : null; store.set("map-fill3", MAPV.fill3 || ""); }, stops: () => GREEN },
  { id: "size", label: "Area size", note: () => MAPV.layers.has("map") ? "no-map view only" : (MAPV.taScale === "log" ? "log scale" : "linear scale"), get: () => MAPV.taSize, set: (k) => { MAPV.taSize = k || "sections"; store.set("map-tasize", MAPV.taSize); }, size: true }];
const statOpts = (cur, size) => (size ? SIZE_KEYS.map(([k, l]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${esc(l)}</option>`).join("") : `<option value="none" ${!cur || cur === "none" ? "selected" : ""}>(none)</option>`)
  + FILLS.filter((x) => x[3] && MAPV.cats.has(FILL_GROUP(x))).map((x) => `<option value="${x[0]}" ${x[0] === cur ? "selected" : ""}>${esc(x[1])}</option>`).join("");
function rangeTxt(k) { const f = FILLS.find((x) => x[0] === k && x[3]); if (!f) return ""; const v = allSubs().map(({ s }) => f[3](s)).filter(finite).sort((a, b) => a - b);
  return v.length ? `${fmt(v[0], f[2])} – ${fmt(v[v.length - 1], f[2])}` : "no data"; }
function displayTableHTML() {
  const sw = (stops) => `<span style="display:inline-block;width:64px;height:12px;border-radius:2px;background:linear-gradient(90deg,${stops.join(",")})"></span>`;
  return `<div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin:0 0 3px">Display</div>
    <table class="small" style="width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0 4px;margin-bottom:6px"><tbody>${CHANNELS.map((c, i) => { const k = c.get(), f = FILLS.find((x) => x[0] === k && x[3]);
      const canUp = i > 0 && compat(CHANNELS[i - 1], k) && compat(c, CHANNELS[i - 1].get()), canDn = i < CHANNELS.length - 1 && compat(CHANNELS[i + 1], k) && compat(c, CHANNELS[i + 1].get());
      return `<tr style="background:var(--bg)"><td style="padding:6px 8px;border-radius:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b>${c.label}</b>
          <span style="white-space:nowrap"><button type="button" class="btn" data-mvswap="${i}|-1" ${canUp ? "" : "disabled"} style="padding:0 5px" aria-label="Swap with the property above">↑</button><button type="button" class="btn" data-mvswap="${i}|1" ${canDn ? "" : "disabled"} style="padding:0 5px" aria-label="Swap with the property below">↓</button></span></div>
        <div class="muted" style="font-size:10.5px">${esc(c.note())}</div>
        <select data-mvchan="${c.id}" style="width:100%;max-width:100%;margin-top:3px">${statOpts(k, c.size)}</select>
        <div style="margin-top:3px;display:flex;gap:6px;align-items:center">${c.size ? `<span class="muted" style="font-size:10.5px">${f ? "area ∝ value: " + esc(rangeTxt(k)) : ""}</span>` : f ? `${sw(c.stops())}<span class="muted" style="font-size:10.5px">${esc(rangeTxt(k))}</span>` : '<span class="muted" style="font-size:10.5px">off</span>'}</div></td></tr>`; }).join("")}</tbody></table>`;
}
// a statistic can go to a colour property if it is a statistic; to size if it is a statistic or a size measure
const compat = (c, k) => !k || k === "none" ? !c.size : c.size ? true : FILLS.some((x) => x[0] === k && x[3]);
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.mvchan) return; const c = CHANNELS.find((x) => x.id === t.dataset.mvchan); if (c) { c.set(t.value); restyle(true); } });
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-mvswap]"); if (!b) return; e.preventDefault();
  const [i, d] = b.dataset.mvswap.split("|").map(Number), A = CHANNELS[i], B = CHANNELS[i + d]; if (!A || !B) return; const a = A.get(), bb = B.get();
  if (!compat(A, bb) || !compat(B, a)) return; A.set(bb); B.set(a); restyle(true); });
