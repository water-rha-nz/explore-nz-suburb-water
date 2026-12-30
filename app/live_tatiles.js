// ---------------------------------------------------------------- data map: layouts, territories, water services (docs/SPEC.md section 64)
// Layouts: Map (GIS), Suburb tiles (no map) and Territory tiles (no map, anonymous). Territories: this study's or all. Kinds of
// information are tabs added additively (Census, Property, Imagery, Climate, Water services). Water services are territory-level:
// smart meter deployments (grade A values) and the current charging scheme; each suburb takes its territory's value.
"use strict";
MAPV.cats = new Set(jget("map-cats", ["Study", "Census", "Property (LINZ)", "Imagery", "Climate", "Water services"]));
if (!store.get("map-cats-study", "")) { MAPV.cats.add("Study"); store.set("map-cats", JSON.stringify([...MAPV.cats])); store.set("map-cats-study", "1"); }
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
  return { fixed: w.FIXED_PA == null ? null : +w.FIXED_PA, vol: w.VOLUMETRIC_PA == null ? null : +w.VOLUMETRIC_PA, thr: w.THRESHOLD_Lpd == null || w.THRESHOLD_Lpd === "" ? null : +w.THRESHOLD_Lpd, volumetric: /volumetric|two-part/i.test(w.CHARGING_TYPE || "") || +w.VOLUMETRIC_PA > 0 ? 1 : 0 };
}
const WS_TA = {};
const subTa = (s) => { const hit = allSubs().find((x) => x.s === s); return hit ? taOfSub(s, hit.g) : null; };
const WS = [
  ["m_cov", "Smart meter coverage (%)", 0, (c) => (taMeters(c) || {}).cov, "Meters installed ÷ water connections, from smart meter deployments (values a council or tender document states)."],
  ["m_inst", "Smart meters installed", 0, (c) => (taMeters(c) || {}).inst, "Meters installed across the territory's deployment phases (grade A values)."],
  ["m_smart", "Smart metering (1 = yes)", 0, (c) => { const m = taMeters(c); return m ? m.smart : null; }, "1 where a deployment reads meters over a fixed network; territories with no deployment on record show no data."],
  ["c_fixed", "Fixed water charge ($/yr)", 0, (c) => (taCharge(c) || {}).fixed, "The current residential fixed water charge (drinking water only)."],
  ["c_vol", "Volumetric water charge ($/m³)", 2, (c) => (taCharge(c) || {}).vol, "The current residential per-m³ water charge (drinking water only)."],
  ["c_thr", "Water threshold (L/day)", 0, (c) => (taCharge(c) || {}).thr, "The current residential water threshold in litres per day: depending on the provider, the per-m³ charge applies above it, or the per-m³ rate applies up to it (see the provider's charging rule)."],
  ["c_volumetric", "Charged by volume (1 = yes)", 0, (c) => { const r = taCharge(c); return r ? r.volumetric : null; }, "1 where households pay for the water they use (volumetric or two-part charging); 0 for fixed charges only."]];
// "In this study": 1 for the study's territories (and their suburbs), 0 for the rest. On any level (colour, boundary, area, size), the map
// shows the population: every territory, and the suburbs of every region loaded; the study's are then at the high end of the scheme
const inStudyTA = (c) => { const st = studyOf_(); return st ? ((st.ta_codes || []).includes(c) ? 1 : 0) : 1; };
const IN_STUDY = "in_study";
function studyStatOn() { const k = IN_STUDY; try { return [MAPV.fill, MAPV.fill2, MAPV.fill3, MAPV.taSize, MAPV.sizeBy].includes(k) || ["fill", "edge", "wsa"].some((id) => lvOn(id) && LV(id).get() === k); } catch (_) { return false; } }
FILLS.push([IN_STUDY, "In this study (1 = yes)", 0, (s) => { const c = s.__ta !== undefined ? s.__ta : subTa(s); return c ? inStudyTA(c) : null; }, ["study"]]); WS_TA[IN_STUDY] = inStudyTA;
INFO[IN_STUDY] = "1 where the suburb's territory is one of this study's, 0 elsewhere. With it on any level, the map shows every territory and the suburbs of every region loaded, with the study's highlighted (Load all suburbs in the Display panel adds the rest of New Zealand's).";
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
const TAC_COL = { hh_size: "hh_size_mean", income: "income_median", owner: "pct_owner_all", separate: "pct_separate", bedrooms: "bedrooms_mean_all", dwellings: "households" };
async function tacLoad() { if (TAC.rows) return; TAC.rows = []; try { TAC.rows = await q(sb.from("ta_census").select("*")); } catch (_) {} if ($("#mv-map")) restyle(true); }
function censusTA(k, code) { const col = TAC_COL[k]; if (!col || !TAC.rows) return undefined; const rs = TAC.rows.filter((r) => r.ta_code === code); if (!rs.length) return null;
  const y = MAPV.year && rs.some((r) => String(r.year) === String(MAPV.year)) ? String(MAPV.year) : String(Math.max(...rs.map((r) => r.year)));
  const r = rs.find((x) => String(x.year) === y); return r && r[col] != null ? +r[col] : null; }
// a territory's value of a statistic: water services and census from territory figures, others weighted over its suburbs
function taValue(f, code, subs) { if (WS_TA[f[0]]) return WS_TA[f[0]](code); const c = censusTA(f[0], code); if (c !== undefined) return c;
  if (f[0] === "dwellings") { let t = 0, n = 0; for (const { s } of subs) { const v = f[3](s); if (finite(v)) { t += +v; n++; } } return n ? t : null; }   // a count: summed
  let sw = 0, vw = 0; for (const { s } of subs) { const v = f[3] ? f[3](s) : null, w = Math.max(1, +s.sections || 1); if (finite(v)) { sw += w; vw += v * w; } } return sw ? vw / sw : null; }
// the second statistic (Ctrl+click in the legend) colours boundaries: of suburbs when suburbs are shown, else of territories
const ORANGE = ["#fdd0a2", "#fdae6b", "#fd8d3c", "#e6550d", "#a63603"];
const f2 = () => MAPV.fill2 ? fillOf(MAPV.fill2) : null;
const col2 = (v) => { const f = f2(); if (!f) return null; const sc = scaleFor(f); return sc && v != null && finite(v) ? interp(ORANGE, sc.t(v)) : nullCol("edge"); };
// the third statistic colours the water service areas themselves (around their suburbs; in map view under them)
const GREEN = ["#e5f5e0", "#a1d99b", "#74c476", "#31a354", "#006d2c"];
const f3 = () => MAPV.fill3 ? fillOf(MAPV.fill3) : null;
const col3 = (v) => { const f = f3(); if (!f) return null; const sc = scaleFor(f); return sc && v != null && finite(v) ? interp(GREEN, sc.t(v)) : nullCol("wsa"); };
function fill2Stroke() { const f = f2(); if (!f || !f[3] || !MAPV.layers.has("suburbs")) return null; return (s) => col2(f[3](s)); }
// area scale: linear, or logarithmic (log₁₀(1 + n)) so small territories and suburbs stay visible beside large ones
const scaleW = (w) => MAPV.taScale === "log" ? Math.max(0.05, Math.log10(1 + Math.max(0, w))) : Math.max(1, w);
// text at a size browsers render (they cap font sizes, and map units are metres): drawn at 100 and scaled to the size wanted
const svgText = (x, y, size, txt, attrs, css) => `<text transform="translate(${x},${y}) scale(${size / 100})" style="pointer-events:none;font-size:100px;${css || ""}" ${attrs || ""}>${esc(txt)}</text>`;
function carto() {
  const f = fillOf(MAPV.fill), st = studyOf_(), inStudy = (c) => st && (st.ta_codes || []).includes(c);
  const tas = (BATCH.tas || []).filter((t) => MAPV.taScope === "all" || studyStatOn() || inStudy(t.code));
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
  const SPACE = 1 + CARTO_GAP.spacing;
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
  const MS = CARTO_GAP.maxGap;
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
  const IG = CARTO_GAP.islandGap;
  const NI = cells.filter((c) => c.isl === "N"), SI = cells.filter((c) => c.isl === "S");
  if (IG != null && NI.length && SI.length) { const medS = cells.map((c) => c.s).sort((a, b) => a - b)[Math.floor(cells.length / 2)], lim = IG * medS;
    const cen = (l) => [l.reduce((t, c) => t + c.cx, 0) / l.length, l.reduce((t, c) => t + c.cy, 0) / l.length], a = cen(NI), b = cen(SI), v = [a[0] - b[0], a[1] - b[1]];
    const gapAt = (t) => { let g = Infinity; for (const A of NI) for (const B of SI) { const dx = Math.abs(A.cx - (B.cx + v[0] * t)) - (A.s + B.s) / 2, dy = Math.abs(A.cy - (B.cy + v[1] * t)) - (A.s + B.s) / 2;
      const d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); if (d < g) g = d; } return g; };
    if (gapAt(0) > lim) { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (gapAt(m) >= lim) lo = m; else hi = m; }
      for (const c of SI) { c.cx += v[0] * lo; c.cy += v[1] * lo; } } }
  // positions moved by hand (dragged on the map), kept per study and territory scope
  const POS = posGet(); for (const c of cells) { const o = POS.sq[c.code]; if (o) { c.cx += o[0]; c.cy -= o[1]; } }
  for (const c of cells) c.r = [c.cx - c.s / 2, -c.cy - c.s / 2, c.s, c.s];   // svg: y down
  // the view is framed on the layout before the territory size setting, so scaling the squares keeps everything else in place
  const xs = cells.flatMap((c) => [c.r[0], c.r[0] + c.r[2]]), ys = cells.flatMap((c) => [c.r[1], c.r[1] + c.r[3]]);
  const m = (Math.max(...xs) - Math.min(...xs)) * 0.08 || 1000, bbox = xs.length ? [Math.min(...xs) - m, Math.min(...ys) - 3 * m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 4 * m] : [0, 0, 1000, 1000];
  // territory size (Export settings): every square scaled about its own centre by the same factor, so relative sizes hold
  { const k = Math.max(0.1, Math.min(4, +(typeof MSTYLE === "object" && MSTYLE.taSizeK) || 1)); if (k !== 1) for (const c of cells) { const w = c.r[2] * k, h = c.r[3] * k; c.r = [c.r[0] + (c.r[2] - w) / 2, c.r[1] + (c.r[3] - h) / 2, w, h]; } }
  // island outlines: the convex hull around each island's squares, padded
  const hull = (pts) => { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const boxes = ["N", "S"].map((k) => { const l = cells.filter((c) => c.isl === k); if (!l.length) return null; const medS2 = cells.map((c) => c.s).sort((a, b) => a - b)[Math.floor(cells.length / 2)], pad = CARTO_GAP.islandPad * medS2;
    const pts = l.flatMap((c) => [[c.r[0] - pad, c.r[1] - pad], [c.r[0] + c.r[2] + pad, c.r[1] - pad], [c.r[0] - pad, c.r[1] + c.r[3] + pad], [c.r[0] + c.r[2] + pad, c.r[1] + c.r[3] + pad]]);
    const h = hull(pts), topP = h.reduce((a, p) => p[1] < a[1] ? p : a, h[0]); return { k, topX: topP[0], d: "M" + h.map((p) => p.map(Math.round).join(",")).join("L") + "Z", top: Math.min(...h.map((p) => p[1])), left: Math.min(...h.map((p) => p[0])) }; }).filter(Boolean);
  for (const c of cells) { const pad = Math.min(c.r[2], c.r[3]) * (f3() ? 0.1 : 0), ir = [c.r[0] + pad, c.r[1] + pad, c.r[2] - 2 * pad, c.r[3] - 2 * pad];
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
    // smallest readable label (× the label size setting): smaller squares get theirs outside, joined by a leader line
    const minFs = Math.max(C.bbox[2], C.bbox[3] * 0.6) * 0.016 * (+MSTYLE.minLabel || 1) * MSTYLE.labelSize;
    // annotations (Export settings): chosen statistics written by each water service area, as the area's own figure
    // (territory figures, or the section-weighted mean of its suburbs), never per suburb
    // in numeric order of their target ids while the target panel is open (statistics without an id after them)
    // hidden (Show → Annotations): not drawn, but still chosen for tables, the description and the mini targets
    const annot = (MSTYLE.annotShow === false ? [] : Array.isArray(MSTYLE.annot) ? MSTYLE.annot : []).map(statOf).filter(Boolean).map((f, i) => [f, (typeof tgIdOf === "function" && tgIdOf(f[0])) || 1e6 + i]).sort((a, b) => a[1] - b[1]).map(([f]) => f);
    C.isl = {}; for (const k of ["N", "S"]) { const l = C.cells.filter((c) => c.isl === k); if (l.length) C.isl[k] = [l.reduce((t, c) => t + c.cx, 0) / l.length, -l.reduce((t, c) => t + c.cy, 0) / l.length]; }
    for (const c of C.cells) { h += `<g data-mvdrag="sq|${c.code}" style="cursor:move">`;
      // one border per water service area: its outline (configured colour, or its overall boundary value); suburbs fill it
      // edge to edge, or sit inside a band of its own colour, with boundaries drawn only between suburbs (unless coloured)
      const fillOn = lvOn("fill"), edgeOn = lvOn("edge"), areaFill = (v) => fillOn ? colourOf(v, cl) || (cl ? nullCol("fill") : "var(--land)") : "transparent";
      if (showS) { if (f3()) h += `<rect x="${c.r[0]}" y="${c.r[1]}" width="${c.r[2]}" height="${c.r[3]}" fill="${col3(c.v3)}" stroke="none"><title>${esc(taName(c.rank))}: ${esc(f3()[1])} ${esc(val(c.v3))}</title></rect>`;
        const ir = c.subcells.length ? [Math.min(...c.subcells.map((q) => q.r[0])), Math.min(...c.subcells.map((q) => q.r[1])), Math.max(...c.subcells.map((q) => q.r[0] + q.r[2])), Math.max(...c.subcells.map((q) => q.r[1] + q.r[3]))] : null, eps = c.s * 1e-6;
        let inner = "";
        for (const sc of c.subcells) { const v = C.f[3] ? C.f[3](sc.s) : null, e2 = edgeOn && f2() && f2()[3] ? col2(f2()[3](sc.s)) : null, [x, y, w, hh] = sc.r;
          h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${areaFill(v)}" ${e2 ? `stroke="${e2}" stroke-width="${MSTYLE.strokeW * 1.4}" vector-effect="non-scaling-stroke"` : 'stroke="none"'}><title>Suburb: ${esc(val(v))}</title></rect>`;
          if (edgeOn && !e2) { if (Math.abs(x - ir[0]) > eps) inner += `M${x},${y}V${y + hh}`; if (Math.abs(y - ir[1]) > eps) inner += `M${x},${y}H${x + w}`; } }
        if (inner && +MSTYLE.strokeW > 0) h += `<path d="${inner}" fill="none" stroke="${MSTYLE.stroke}" stroke-width="${MSTYLE.strokeW * 0.4}" vector-effect="non-scaling-stroke" style="pointer-events:none"/>`; }
      else if (f3()) h += `<rect x="${c.r[0]}" y="${c.r[1]}" width="${c.r[2]}" height="${c.r[3]}" fill="${col3(c.v3)}" stroke="none"/>`;
      const bw = !showS && f3() ? Math.min(c.r[2], c.r[3]) * 0.14 : 0;
      if (showT || !showS) h += (!showS ? `<rect x="${c.r[0] + bw}" y="${c.r[1] + bw}" width="${c.r[2] - 2 * bw}" height="${c.r[3] - 2 * bw}" fill="${areaFill(c.v)}" stroke="none"><title>${esc(taName(c.rank))}: ${esc(val(c.v))} (${esc(C.f[1])})</title></rect>` : "")
        + `<rect x="${c.r[0]}" y="${c.r[1]}" width="${c.r[2]}" height="${c.r[3]}" fill="none" stroke="${edgeOn && f2() ? col2(c.v2) : showS ? MSTYLE.taStroke : MSTYLE.stroke}" stroke-width="${edgeOn && f2() ? Math.max(2.5, (showS ? MSTYLE.taStrokeW : MSTYLE.strokeW) * 2.2) : showS ? MSTYLE.taStrokeW : MSTYLE.strokeW}" vector-effect="non-scaling-stroke" style="pointer-events:${showS ? "none" : "auto"}"><title>${esc(taName(c.rank))}: ${esc(val(c.v))} (${esc(C.f[1])})</title></rect>`
        + "</g>"; }
    // labels after all squares (placement avoids them), dragged labels at their place
    for (const c of C.cells) if (showT || annot.length) h += taLabel(c, C, minFs, showT, annot);
    h += C.outer || "";   // outside labels last, over the squares
    const fs = Math.max(C.bbox[2], C.bbox[3]) * 0.03;
    for (const b of C.boxes) h += `<path d="${b.d}" fill="none" stroke="${MSTYLE.island}" stroke-width="${MSTYLE.islandW}" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="pointer-events:none"/>${((ip) => `<g data-mvdrag="isl|${b.k}" data-x="${ip[0]}" data-y="${ip[1]}">${svgText(ip[0], ip[1], fs * MSTYLE.islandLabelSize, b.k === "N" ? "North Island" : "South Island", `text-anchor="middle"`, `fill:${MSTYLE.islandLabelColour};font-family:${MSTYLE.labelFont};pointer-events:auto;cursor:move`)}</g>`)((posGet().isl || {})[b.k] || [b.topX, b.top - fs * 0.4 * MSTYLE.islandLabelSize])}`;
    gG.innerHTML = h;
    for (const id of ["mv-pres", "mv-lab", "mv-selx"]) { const g = svg.querySelector("#" + id); if (g) g.innerHTML = ""; }
    MAPV.note = `No map: ${C.cells.length} territories as squares placed where they are (pushed apart to avoid overlap), area ∝ ${MAPV.taScale === "log" ? "log of " : ""}${MAPV.taSize === "equal" ? "equal" : MAPV.taSize === "connections" ? "water connections" : "residential sections"}${showS ? "; suburbs inside, area ∝ residential sections" : ""}. Unnamed: territories numbered in the order of Regions in this study (then others by value).`;
    const n = $("#mv-note"); if (n) n.textContent = MAPV.note; }; }
// a territory's number: inside its square when it fits at a readable size; otherwise outside, away from the island's
// centre, at the minimum size, with a leader line from the square's edge
function taLabel(c, C, minFs, showNum, annot) {
  annot = annot || []; if (showNum === undefined) showNum = true;
  const fs = MSTYLE.labelFixed ? minFs : Math.min(c.r[2], c.r[3]) * 0.2 * MSTYLE.labelSize, x = c.r[0] + c.r[2] / 2, y = c.r[1] + c.r[3] / 2;
  const css = `fill:${MSTYLE.labelColour};font-family:${MSTYLE.labelFont};pointer-events:auto;cursor:move`;
  const halo = `font-weight="600" paint-order="stroke" stroke="${MSTYLE.bg}" stroke-width="3"`, halo2 = `paint-order="stroke" stroke="${MSTYLE.bg}" stroke-width="3"`;
  // each note with the colour its value has on the map (the level showing that statistic), as a small square before it
  const noteCol = (f, v) => { if (!finite(v)) return null; if (lvOn("fill") && LV("fill").get() === f[0]) return colourOf(v, scaleFor(f));
    if (lvOn("edge") && LV("edge").get() === f[0]) return col2(v); if (lvOn("wsa") && LV("wsa").get() === f[0]) return col3(v); return null; };
  const notesV = annot.map((f) => { const v = taValue(f, c.code, c.subs); return { t: annText(f, v), col: noteCol(f, v) }; }), notes = notesV.map((n) => n.t);
  if (!showNum && !notes.length) return "";
  if (MSTYLE.labelNum === false) showNum = false;   // numbers hidden (Territory labels)
  if (!showNum && !notes.length) return "";
  const num = taName(c.rank), POS = posGet(), moved = POS.lab[c.code];
  const block = (px, py, f0, f1, anchor, bg) => { const h = (showNum ? f0 : 0) + notes.length * f1 * 1.15; let yy = py - h / 2 + (showNum ? f0 / 2 : f1 * 0.6), out = "";
    const wN = notes.length ? Math.max(...notes.map((n) => n.length * f1 * 0.55)) + f1 * 1.3 : 0, left = px - wN / 2;   // notes left-aligned behind their squares
    if (bg) { const bw = Math.max(showNum ? f0 * 0.62 * num.length : 0, wN) + f1 * 0.8, bh = h + f1 * 0.5;   // a panel under the text: the leader line ends at its edge
      out += `<rect x="${px - bw / 2}" y="${py - bh / 2}" width="${bw}" height="${bh}" rx="${f1 * 0.3}" fill="${MSTYLE.bg}" fill-opacity=".9" stroke="${MSTYLE.labelColour}" stroke-opacity=".25" stroke-width="0.6" vector-effect="non-scaling-stroke"/>`; }
    if (showNum) { out += svgText(px, yy, f0, num, `text-anchor="${anchor}" dominant-baseline="middle" ${halo}`, css); yy += f0 / 2 + f1 * 0.65; }
    notesV.forEach((n) => { const q = f1 * 0.78;
      out += `<rect x="${left}" y="${yy - q / 2}" width="${q}" height="${q}" fill="${n.col || "none"}" stroke="${MSTYLE.labelColour}" stroke-opacity="${n.col ? 0.45 : 0.6}" stroke-width="0.8" vector-effect="non-scaling-stroke"${n.col ? "" : ' stroke-dasharray="2 1.5"'}/>`
        + svgText(left + f1 * 1.15, yy, f1, n.t, `text-anchor="start" dominant-baseline="middle" ${halo2}`, css); yy += f1 * 1.15; }); return out; };
  const leader = (px, py) => `<line x1="${Math.min(c.r[0] + c.r[2], Math.max(c.r[0], px))}" y1="${Math.min(c.r[1] + c.r[3], Math.max(c.r[1], py))}" x2="${px}" y2="${py}" stroke="${MSTYLE.labelColour}" stroke-opacity=".6" stroke-width="0.8" vector-effect="non-scaling-stroke" style="pointer-events:none"/>`;
  const inside = (px, py) => px > c.r[0] && px < c.r[0] + c.r[2] && py > c.r[1] && py < c.r[1] + c.r[3];
  // inside: the number at its size, notes smaller under it, when all of it fits at a readable size
  const AS = +MSTYLE.annotSize > 0 ? +MSTYLE.annotSize : 1;   // annotation size × (Territory labels)
  const fsN = Math.max(minFs * 0.8, fs * 0.4) * AS, hIn = (showNum ? fs : 0) + notes.length * fsN * 1.15, wIn = Math.max(showNum ? fs * 0.62 * num.length : 0, ...notes.map((n) => n.length * fsN * 0.55 + fsN * 1.3));
  const fits = (showNum ? fs >= minFs : true) && hIn <= c.r[3] * 0.9 && wIn <= c.r[2] * 0.95;
  if (fits && !moved) return `<g data-mvdrag="lab|${c.code}">${block(x, y, fs, fsN, "middle")}</g>`;
  const f0 = fits ? fs : minFs, f1 = fits ? fsN : minFs * 0.8 * AS, w = Math.max(showNum ? f0 * 0.62 * num.length : 0, ...notes.map((n) => n.length * f1 * 0.55 + f1 * 1.3)), hgt = (showNum ? f0 : 0) + notes.length * f1 * 1.15;
  if (moved) { const px = x + moved[0], py = y + moved[1]; return `<g data-mvdrag="lab|${c.code}">${inside(px, py) ? "" : leader(px, py)}${block(px, py, f0, f1, "middle", !inside(px, py))}</g>`; }
  // outside: the best of several places around the square (clear of squares and labels placed so far, a short leader that
  // doesn't cross other squares)
  const P = C.placed || (C.placed = []), cellsR = C.cells.map((q) => q.r), ov = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  const o = (C.isl || {})[c.isl] || [x, y + 1]; let best = null;
  for (let k = 0; k < 6; k++) for (let j = 0; j < 16; j++) { const ang = j * Math.PI / 8, dx = Math.cos(ang), dy = Math.sin(ang), r = c.s / 2 / Math.max(Math.abs(dx), Math.abs(dy)) + minFs * (0.9 + 1.1 * k) + (Math.abs(dx) > 0.3 ? w / 2 * Math.abs(dx) : hgt / 2 * Math.abs(dy));
    const px = x + dx * r, py = y + dy * r;
    const box = [px - w / 2 - minFs * 0.15, py - hgt / 2 - minFs * 0.1, w + minFs * 0.3, hgt + minFs * 0.2];
    let cost = Math.hypot(px - x, py - y) / minFs + ((px - x) * (x - o[0]) + (py - y) * (y - o[1]) < 0 ? 2 : 0);   // prefer away from the island's centre
    for (const q of cellsR) cost += ov(box, q) / (minFs * minFs) * 6;
    for (const q of P) cost += ov(box, q) / (minFs * minFs) * 40;
    for (let t = 0.15; t < 1; t += 0.15) { const sx = x + (px - x) * t, sy = y + (py - y) * t; for (const q of C.cells) if (q !== c && sx > q.r[0] && sx < q.r[0] + q.r[2] && sy > q.r[1] && sy < q.r[1] + q.r[3]) cost += 3; }
    if (!best || cost < best.cost) best = { cost, px, py, box }; }
  P.push(best.box);
  return `<g data-mvdrag="lab|${c.code}">${leader(best.px, best.py)}${block(best.px, best.py, f0, f1, "middle", true)}</g>`;
}
// hand-placed positions (dragging squares, labels and island names in the no-map view), per study and territory scope
const posKey = () => { const st = studyOf_(); return `map-pos-${st ? st.id : "all"}-${MAPV.taScope}`; };
const posGet = () => { const p = jget(posKey(), {}); p.sq = p.sq || {}; p.lab = p.lab || {}; return p; };
let PDRAG = null;
document.addEventListener("pointerdown", (e) => { if (e.button !== 0 || MAPV.layout !== "carto" || (typeof MCROP === "object" && MCROP.edit)) return;
  const g = e.target && e.target.closest && e.target.closest("#mv-map [data-mvdrag]"); if (!g) return; const svg = g.ownerSVGElement; if (!svg) return;
  e.stopPropagation(); e.preventDefault(); PDRAG = { g, svg, p: svgXY(svg, e), moved: false }; try { svg.setPointerCapture(e.pointerId); } catch (_) {} }, true);
document.addEventListener("pointermove", (e) => { if (!PDRAG) return; const p = svgXY(PDRAG.svg, e), dx = p[0] - PDRAG.p[0], dy = p[1] - PDRAG.p[1];
  if (!PDRAG.moved && Math.hypot(dx, dy) < vbOf(PDRAG.svg)[2] * 0.004) return; PDRAG.moved = true; PDRAG.d = [dx, dy]; PDRAG.g.setAttribute("transform", `translate(${dx},${dy})`); }, true);
document.addEventListener("pointerup", () => { const d = PDRAG; PDRAG = null; if (!d || !d.moved) return; window._dragMoved = true; setTimeout(() => { window._dragMoved = false; }, 0);
  const [kind, id] = d.g.dataset.mvdrag.split("|"), [dx, dy] = d.d;
  if (kind === "isl") { const P = posGet(); P.isl = P.isl || {}; P.isl[id] = [+d.g.dataset.x + dx, +d.g.dataset.y + dy]; store.set(posKey(), JSON.stringify(P)); }   // each island name on its own, where it was put
  else { const P = posGet(); P.tg = P.tg || {}; const m = kind === "sq" ? P.sq : kind === "tg" ? P.tg : P.lab, o = m[id] || [0, 0]; m[id] = [o[0] + dx, o[1] + dy]; store.set(posKey(), JSON.stringify(P)); }
  restyle(); }, true);
// the click that ends a drag doesn't select a suburb
document.addEventListener("click", (e) => { if (window._dragMoved && e.target && e.target.closest && e.target.closest("#mv-map")) { e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvposreset]"); if (!b) return; e.preventDefault();
  store.set(posKey(), "{}"); restyle(true); });
// spacing in the no-map view: fixed, compact defaults (squares a little apart, distant ones drawn in, the islands close,
// outlines just clear of their squares); move anything by dragging it
const CARTO_GAP = { spacing: 0.1, maxGap: 0.35, islandGap: 1.2, islandPad: 0.2 };
// with the map: territories as their outlines, filled by the territory's value when suburbs are off
function taOnMap(svg) {
  if (!svg || !svg.isConnected) return; let g = svg.querySelector("#mv-ta");
  if (!MAPV.layers.has("territories")) { if (g) g.remove(); return; }
  if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "mv-ta"; g.style.pointerEvents = "none"; const gl = svg.querySelector("#mv-glyph"); (gl ? gl.parentNode : svg).insertBefore(g, MAPV.layers.has("suburbs") ? null : gl); }   // beside the glyphs (inside #mv-all when exploded)
  const C = carto(), cl = C.f[3] ? scaleFor(C.f) : null, byCode = new Map(C.cells.map((c) => [c.code, c]));
  g.innerHTML = (BATCH.tas || []).filter((t) => byCode.has(t.code) && t.geom && t.geom.coordinates).map((t) => { const c = byCode.get(t.code);
    const e2 = f2() ? col2(c.v2) : null;   // the territory's aggregate of the second statistic (its suburbs' edges show their own)
    return `<path d="${pathD(t.geom.coordinates)}" fill="${MAPV.layers.has("suburbs") ? (f3() ? col3(c.v3) : "none") : colourOf(c.v, cl) || (cl ? nullCol("fill") : "var(--land)")}" fill-opacity=".85" stroke="${e2 || "var(--ink)"}" stroke-width="${e2 ? 3 : 1.6}" vector-effect="non-scaling-stroke"/>`; }).join("");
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
  return `<span class="tag" title="Territory number on the data map">${n ? taName(n) : "–"}</span> <button type="button" class="btn" style="padding:0 5px" data-rorder="${esc(r.k)}|-1" ${i === 0 ? "disabled" : ""} aria-label="Move up">↑</button><button type="button" class="btn" style="padding:0 5px" data-rorder="${esc(r.k)}|1" ${i === rows.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>`; }
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-rorder]"); if (!b) return; e.stopPropagation(); e.preventDefault();
  const [k, d] = b.dataset.rorder.split("|"), rows = studyRegions().map(([kk]) => ({ k: kk })); orderRows(rows); const ks = rows.map((r) => r.k), i = ks.indexOf(k), j = i + +d;
  if (i < 0 || j < 0 || j >= ks.length) return; [ks[i], ks[j]] = [ks[j], ks[i]]; store.set(orderKey(), JSON.stringify(ks));
  const y = scrollY; render(); scrollTo(0, y); }, true);

tacLoad();
// Ctrl+click (⌘+click) a statistic in the legend: the second statistic, colouring boundaries (again to clear)
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvfill]"); if (!b || !(e.ctrlKey || e.metaKey)) return;
  e.stopPropagation(); e.preventDefault(); const k = b.dataset.mvfill;
  if (k === "none") { MAPV.fill2 = MAPV.fill3 = null; } else if (MAPV.fill2 === k) MAPV.fill2 = null; else if (MAPV.fill3 === k) MAPV.fill3 = null;
  else if (!MAPV.fill2) { lvSetOn("edge", true); MAPV.fill2 = k; } else { lvSetOn("wsa", true); MAPV.fill3 = k; }
  store.set("map-fill2", MAPV.fill2 || ""); store.set("map-fill3", MAPV.fill3 || ""); restyle(true); }, true);
// ---- Display levels: a row per visual property (Area fill, Boundary colour, Water service area colour, Area size), each
// holding the statistic it shows. Drag a statistic from the list onto a level, a level's statistic onto another level to
// swap them, or back to the list (or ×) to leave the level blank; ⊘ hides the property altogether (blank fill: neutral
// colour, hidden: no fill; blank boundaries: the configured colour, hidden: no suburb boundaries).
MAPV.lvOff = new Set(jget("map-lvoff", [])); MAPV.lvStash = jget("map-lvstash", {}); MAPV.scaleOf = jget("map-scaleof", {}); MAPV.lvPick = null;
const lvOn = (id) => !MAPV.lvOff.has(id);
const MEASURES = [["sections", "Residential sections"], ["connections", "Water connections"]];
const LV_ICON = {
  fill: '<rect x="1" y="1" width="14" height="14" rx="1" fill="#6baed6" stroke="#888" stroke-width="1"/>',
  edge: '<rect x="2" y="2" width="12" height="12" rx="1" fill="#f4f4f4" stroke="#e6550d" stroke-width="2.4"/><path d="M8 2V14M2 8H14" stroke="#e6550d" stroke-width="1.4"/>',
  wsa: '<rect x="1" y="1" width="14" height="14" rx="1" fill="#74c476" stroke="#555" stroke-width="1"/><rect x="4" y="4" width="8" height="8" fill="#f4f4f4"/>',
  size: '<rect x="1" y="8" width="6" height="6" fill="#bbb"/><rect x="8" y="2" width="7" height="12" fill="#888"/>' };
const lvIcon = (id, px) => `<svg width="${px || 16}" height="${px || 16}" viewBox="0 0 16 16" aria-hidden="true" style="vertical-align:-3px;flex:none">${LV_ICON[id]}</svg>`;
const LEVELS = [
  { id: "fill", label: "Area fill", note: () => MAPV.layers.has("suburbs") ? "suburbs" : "water service areas", blank: "neutral colour", hidden: "no fill",
    get: () => MAPV.fill && MAPV.fill !== "none" ? MAPV.fill : null, set: (k) => { MAPV.fill = k || "none"; store.set("map-fill", MAPV.fill); }, stops: (f) => f[5] ? DIV : RAMP },
  { id: "edge", label: "Boundary colour", note: () => MAPV.layers.has("suburbs") ? "suburbs; outline: area's overall value" : "water service area outlines", blank: "configured colour", hidden: "no suburb boundaries",
    get: () => MAPV.fill2, set: (k) => { MAPV.fill2 = k || null; store.set("map-fill2", MAPV.fill2 || ""); }, stops: () => ORANGE },
  { id: "wsa", label: "Water service area colour", note: () => MAPV.layers.has("map") ? "under its suburbs" : "band inside its outline", blank: "no band", hidden: "no band",
    get: () => MAPV.fill3, set: (k) => { MAPV.fill3 = k || null; store.set("map-fill3", MAPV.fill3 || ""); }, stops: () => GREEN },
  { id: "size", label: "Area size", size: true, note: () => MAPV.layout !== "carto" ? "suburbs (cartogram)" : "territories and suburbs", blank: "equal", hidden: "equal",
    get: () => MAPV.layout !== "carto" ? (MAPV.sizeBy && MAPV.sizeBy !== "none" ? MAPV.sizeBy : null) : (MAPV.taSize && MAPV.taSize !== "equal" ? MAPV.taSize : null),
    set: (k) => { if (MAPV.layout !== "carto") { MAPV.sizeBy = k || "none"; store.set("map-size", MAPV.sizeBy); } else { MAPV.taSize = k || "equal"; store.set("map-tasize", MAPV.taSize); } } }];
const LV = (id) => LEVELS.find((l) => l.id === id);
const statOf = (k) => FILLS.find((x) => x[0] === k && x[3]);
// what a level accepts: colour levels take statistics; size takes statistics or a size measure (no-map view; with the map,
// the cartogram's own measures from its list)
const compat = (L, k) => !k ? true : L.size ? MAPV.layout === "carto" && (!!statOf(k) || MEASURES.some((m) => m[0] === k)) : !!statOf(k);
const nameOf = (k) => { const f = statOf(k); if (f) return f[1]; const m = MEASURES.find((x) => x[0] === k) || SIZES.find((x) => x[0] === k); return m ? m[1] : k; };
function lvSetOn(id, on) { const L = LV(id); if (!L) return;
  if (on && MAPV.lvOff.has(id)) { MAPV.lvOff.delete(id); if (!L.get() && MAPV.lvStash[id]) L.set(MAPV.lvStash[id]); delete MAPV.lvStash[id]; }
  else if (!on && !MAPV.lvOff.has(id)) { MAPV.lvOff.add(id); if (L.get()) MAPV.lvStash[id] = L.get(); L.set(null); }
  store.set("map-lvoff", JSON.stringify([...MAPV.lvOff])); store.set("map-lvstash", JSON.stringify(MAPV.lvStash)); }
function lvStyle() { if (document.getElementById("mv-disp-css") || !document.head) return; const st = document.createElement("style"); st.id = "mv-disp-css";
  st.textContent = `.mv-disp{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0 3px;margin-bottom:4px}
.mv-disp th.mv-dl{text-align:left;font-weight:600;vertical-align:top;padding:5px 6px;width:38%;overflow:hidden;white-space:normal;background:var(--bg);border-radius:6px 0 0 6px;font-size:12px;overflow-wrap:anywhere}
.mv-disp td.mv-dc{white-space:normal;text-align:left;padding:4px 6px;background:var(--bg);border-radius:0 6px 6px 0;vertical-align:top;overflow:hidden}
.mv-disp tr.mv-lv th.mv-dl{border-left:4px solid var(--accent)} .mv-disp tr.mv-lv th.mv-dl,.mv-disp tr.mv-lv td.mv-dc{padding-top:7px;padding-bottom:7px}
.mv-disp tr.mv-lv.off th.mv-dl{border-left-color:var(--line)} .mv-disp tr.mv-lv.off td.mv-dc>*:not(.mv-keep){opacity:.45}
.mv-disp tr.mv-drop th.mv-dl,.mv-disp tr.mv-drop td.mv-dc{background:var(--accent-soft)} .mv-disp tr.mv-nodrop{opacity:.5}
.mv-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;border:1px solid var(--accent);background:var(--accent-soft);border-radius:12px;padding:1px 3px 1px 8px;cursor:grab;font-size:12px}
.mv-chip>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .mv-chip button{border:0;background:none;cursor:pointer;color:inherit;padding:0 4px;font-size:13px;line-height:1}
.mv-pick{margin-top:4px;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--panel);max-height:220px;overflow:auto}
.mv-empty{display:block;border:1px dashed var(--line);border-radius:12px;padding:1px 8px;color:var(--muted);font-size:11.5px}
.mv-lvbtn{border:1px solid var(--line);background:var(--panel);border-radius:5px;cursor:pointer;font-size:11px;padding:0 5px;color:inherit;margin-top:3px}
[data-mvpalette].mv-drop{outline:2px dashed var(--accent);outline-offset:2px;border-radius:6px}`;
  document.head.appendChild(st); }
const levelTags = (k) => LEVELS.filter((L) => L.get() === k).map((L) => `<span title="Shown as ${esc(L.label)}">${lvIcon(L.id, 12)}</span>`).join(" ");
function levelRowsHTML() { lvStyle(); const carto = MAPV.layout === "carto";
  return LEVELS.map((L) => { const k = L.get(), on = lvOn(L.id), f = statOf(k);
    const open = MAPV.lvPick === L.id && !(L.size && !carto);
    const chip = k ? `<span class="mv-chip" draggable="true" data-mvlvchip="${L.id}" data-mvlvpick="${L.id}" role="button" tabindex="0" aria-expanded="${open}" title="Click to choose another statistic; drag to another level to swap, or back to the statistics to remove"><span>${esc(nameOf(k))}</span><button type="button" data-mvlvclear="${L.id}" aria-label="Remove ${esc(nameOf(k))} from ${esc(L.label)}">×</button></span>`
      : `<span class="mv-empty" data-mvlvpick="${L.id}" role="button" tabindex="0" aria-expanded="${open}" style="cursor:pointer">${on ? `+ choose or drop a statistic · blank: ${esc(L.blank)}` : `hidden: ${esc(L.hidden)} · click to choose`}</span>`;
    // the statistics this level can take, as chips inside the level (click one to show it here)
    const pick = open ? `<div class="mv-pick">${MAPV.cats.size ? "" : '<span class="muted">add a kind of information below</span>'}${[...MAPV.cats].map((g) => { const items = FILLS.filter((x) => x[3] && FILL_GROUP(x) === g && compat(L, x[0])); return items.length ? `<div class="muted" style="font-size:10.5px;margin-top:3px">${esc(g)}</div>${items.map((x) => `<button type="button" class="mv-lvbtn" data-mvlvset="${L.id}|${x[0]}" aria-pressed="${x[0] === k}" style="margin:2px 3px 0 0;${x[0] === k ? "border-color:var(--accent);background:var(--accent-soft)" : ""}">${esc(x[1])}</button>`).join("")}` : ""; }).join("")}</div>` : "";
    let body = chip + pick;
    if (L.size && !carto) body = `<select data-mvsizesel aria-label="Scale suburbs by">${SIZES.map(([sk, sl]) => `<option value="${sk}" ${sk === (MAPV.sizeBy || "none") ? "selected" : ""}>${sk === "none" ? "Real area" : "Area ∝ " + esc(sl.toLowerCase())}</option>`).join("")}</select>`;
    else if (L.size) body += `<div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;align-items:center">${MEASURES.map(([mk, ml]) => `<button type="button" class="mv-lvbtn" data-mvmeasure="${mk}" aria-pressed="${k === mk}" style="margin:0;${k === mk ? "border-color:var(--accent);background:var(--accent-soft)" : ""}">${ml}</button>`).join("")}</div>
        <div style="margin-top:4px">${seg("data-mvtascale", MAPV.taScale, [["linear", "Linear"], ["log", "Log"]])}</div>${f ? `<div class="muted" style="font-size:11px;margin-top:2px">area ∝ ${esc(f[1].toLowerCase())}; no value: smallest</div>` : ""}`;
    else if (f) { const sc = scaleFor(f), cur = sc ? (sc.rank ? "rank" : sc.log ? "log" : "linear") : "";
      body += `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px">${typeof schemeHTML === "function" && !f[5] ? schemeHTML(L.id) : ""}${f[5] ? "" : seg(`data-mvlvscale="${f[0]}" data-mvscale`, cur, [["rank", "Rank"], ["linear", "Linear"], ["log", "Log"]])}</div>` + nullHTML(L.id);
      body += sc ? `<div data-spec="${sc.key}" role="img" aria-label="${esc(f[1])}: ${fmt(sc.inv(0), sc.digits)} to ${fmt(sc.inv(1), sc.digits)}" title="Hover for values; scroll to narrow or widen the range; double-click to reset" style="height:10px;margin-top:4px;border-radius:3px;border:1px solid var(--line);cursor:ew-resize;background:linear-gradient(90deg,${L.stops(f).join(",")})"></div>
        <div class="muted" data-specinfo="${sc.key}" style="height:1.35em;line-height:1.35em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px">${specInfo(sc)}</div>` : '<div class="muted" style="font-size:11px">no data yet</div>'; }
    const tgl = `<button type="button" class="mv-lvbtn" data-mvlvtoggle="${L.id}" aria-pressed="${on}" title="${on ? `Hide: ${esc(L.hidden)}` : "Show this property again"}">${on ? "⊘ hide" : "+ show"}</button>`;
    return `<tr class="mv-lv${on ? "" : " off"}" data-mvlv="${L.id}"><th scope="row" class="mv-dl">${lvIcon(L.id)} ${L.label}<div class="muted" style="font-weight:400;font-size:10.5px">${esc(L.note())}</div>${tgl}</th>
      <td class="mv-dc">${body}</td></tr>`; }).join(""); }
// dragging statistics onto levels
let LVDRAG = null;
const lvClear = () => { for (const n of document.querySelectorAll(".mv-drop,.mv-nodrop")) n.classList.remove("mv-drop", "mv-nodrop"); };
document.addEventListener("dragstart", (e) => { const t = e.target; if (!t || !t.closest) return; const s = t.closest("#mv-legend [data-mvstat]"), c = t.closest("#mv-legend [data-mvlvchip]");
  if (!s && !c) return; LVDRAG = s ? { key: s.dataset.mvstat, from: null } : { key: LV(c.dataset.mvlvchip).get(), from: c.dataset.mvlvchip };
  try { e.dataTransfer.setData("text/plain", nameOf(LVDRAG.key)); e.dataTransfer.effectAllowed = "move"; } catch (_) {}
  for (const tr of document.querySelectorAll("#mv-legend tr[data-mvlv]")) if (!compat(LV(tr.dataset.mvlv), LVDRAG.key)) tr.classList.add("mv-nodrop"); });
const lvTarget = (e) => { const t = e.target && e.target.closest ? e.target : null; if (!t || !LVDRAG) return null;
  const tr = t.closest("#mv-legend tr[data-mvlv]"); if (tr) { const L = LV(tr.dataset.mvlv); return L && L.id !== LVDRAG.from && compat(L, LVDRAG.key) ? { el: tr, L } : null; }
  const p = t.closest("#mv-legend [data-mvpalette]"); return p && LVDRAG.from ? { el: p, palette: true } : null; };
document.addEventListener("dragover", (e) => { const h = lvTarget(e); if (!h) return; e.preventDefault(); try { e.dataTransfer.dropEffect = "move"; } catch (_) {}
  for (const n of document.querySelectorAll(".mv-drop")) if (n !== h.el) n.classList.remove("mv-drop"); h.el.classList.add("mv-drop"); });
document.addEventListener("drop", (e) => { const h = lvTarget(e); if (!h) return; e.preventDefault(); lvDrop(h.palette ? null : h.L.id, LVDRAG); LVDRAG = null; lvClear(); });
document.addEventListener("dragend", () => { LVDRAG = null; lvClear(); });
// drop: onto a level (from another level: the two swap, where the other level can take it; else that level goes blank), or
// back onto the statistics (the level goes blank)
function lvDrop(toId, d) { if (!d) return;
  const M = d.from ? LV(d.from) : null;
  if (!toId) { if (M) M.set(null); return restyle(true); }
  const L = LV(toId), old = L.get(); lvSetOn(L.id, true); L.set(d.key);
  if (M) M.set(old && compat(M, old) ? old : null);
  restyle(true); }
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("#mv-legend [data-mvlvclear]"))) { e.preventDefault(); e.stopPropagation(); LV(b.dataset.mvlvclear).set(null); return restyle(true); }
  if ((b = t.closest("#mv-legend [data-mvlvtoggle]"))) { e.preventDefault(); e.stopPropagation(); lvSetOn(b.dataset.mvlvtoggle, !lvOn(b.dataset.mvlvtoggle)); return restyle(true); }
  if ((b = t.closest("#mv-legend [data-mvlvset]"))) { e.preventDefault(); e.stopPropagation(); const [id, k] = b.dataset.mvlvset.split("|"); lvSetOn(id, true); LV(id).set(k); MAPV.lvPick = null; return restyle(true); }
  if ((b = t.closest("#mv-legend [data-mvscale]"))) { e.preventDefault(); e.stopPropagation(); MAPV.scaleOf[b.dataset.mvlvscale] = b.dataset.mvscale; store.set("map-scaleof", JSON.stringify(MAPV.scaleOf)); return restyle(true); }
  if ((b = t.closest("#mv-legend [data-mvlvpick]"))) { e.preventDefault(); e.stopPropagation(); const id = b.dataset.mvlvpick; MAPV.lvPick = MAPV.lvPick === id ? null : id; return legendHTML(); }
  if ((b = t.closest("#mv-legend [data-mvmeasure]"))) { e.preventDefault(); e.stopPropagation(); lvSetOn("size", true); LV("size").set(b.dataset.mvmeasure); return restyle(true); }
  if ((b = t.closest("#mv-legend [data-mvfill]")) && !(e.ctrlKey || e.metaKey)) lvSetOn("fill", true); }, true);
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.matches || !t.matches("[data-mvsizesel]")) return; lvSetOn("size", t.value !== "none"); LV("size").set(t.value === "none" ? null : t.value); restyle(true); });
// keyboard: Delete on a level's statistic removes it
document.addEventListener("keydown", (e) => { const c = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvlvchip]"); if (c && (e.key === "Delete" || e.key === "Backspace")) { LV(c.dataset.mvlvchip).set(null); restyle(true); } });
document.addEventListener("keydown", (e) => { const c = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvstat]"); if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); c.click(); } });
document.addEventListener("keydown", (e) => { const c = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvlvpick]"); if (c && e.target === c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); c.click(); } });
// territory labels: prefix (default "T") and size (scaled with their square, or all the same: the smallest label size)
const taName = (n) => `${MSTYLE.labelPrefix == null ? "T" : MSTYLE.labelPrefix}${n}`;
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvlabelmode]"); if (!b) return;
  MSTYLE.labelFixed = b.dataset.mvlabelmode === "same"; store.set("map-style", JSON.stringify(MSTYLE)); restyle(true); });
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.matches || !t.matches("#mv-legend [data-mvlabelpfx]")) return;
  MSTYLE.labelPrefix = t.value.slice(0, 12); store.set("map-style", JSON.stringify(MSTYLE)); restyle(true); });
// annotation text: category, a short name and the value with its unit, e.g. "Census · Median income: $85,200"
const ANN_SHORT = { hh_size: "Household size", income: "Median income", owner: "Owner-occupied", separate: "Separate houses", bedrooms: "Bedrooms", density: "Titles per km²",
  lot: "Median section", garden: "Median garden", pool: "Pools", rain: "Rainfall", tmean: "Temperature", et0: "ET₀", deficit: "Rain − ET₀",
  m_cov: "Meter coverage", m_inst: "Meters installed", m_smart: "Smart metering", c_fixed: "Fixed charge", c_vol: "Volumetric charge", c_thr: "Threshold", c_volumetric: "Charged by volume" };
const ANN_CAT = (f) => { const g = FILL_GROUP(f); return g === "Water services" ? (f[0].startsWith("m_") ? "Meters" : "Charges") : g.replace(/\s*\(.*\)$/, ""); };
function annText(f, v) {
  const unit = ((f[1].match(/\(([^)]*)\)\s*$/) || [])[1] || "").replace(/^mean,?\s*/, ""), name = ANN_SHORT[f[0]] || f[1].replace(/\s*\(.*\)\s*$/, "");
  let val = "–";
  if (finite(v)) { const n = fmt(v, f[2]);
    if (/1 = yes/.test(unit)) val = v >= 0.5 ? "yes" : "no";
    else if (unit === "$") val = "$" + n; else if (/^\$\//.test(unit)) val = "$" + n + unit.slice(1);
    else if (unit === "%") val = n + "%"; else if (unit) val = `${n} ${unit}`; else val = n; }
  const id = typeof tgIdOf === "function" ? tgIdOf(f[0]) : null;   // the statistic's number in the target chart, while its panel is open
  return `${id ? `[${typeof statLetter === "function" ? statLetter(id - 1) : id}] ` : ""}${ANN_CAT(f)} · ${name}: ${val}`; }
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.matches || !t.matches("#mv-legend [data-mvlabelnum]")) return; MSTYLE.labelNum = t.checked; store.set("map-style", JSON.stringify(MSTYLE)); restyle(true); });
// how a level shows areas with no value: a colour and an opacity per level (area fill, boundary colour, water service area
// colour); defaults: the land colour, grey edges, light grey water service areas, all opaque
const NULL_DEF = { fill: ["#e8e8e4", 1], edge: ["#bbbbbb", 1], wsa: ["#dddddd", 1] };
const nullOf = (id) => { const n = ((typeof MSTYLE === "object" && MSTYLE.nulls) || {})[id] || {}; return { c: n.c || NULL_DEF[id][0], a: n.a == null || n.a === "" ? NULL_DEF[id][1] : Math.max(0, Math.min(1, +n.a)), set: !!(n.c || (n.a != null && n.a !== "")) }; };
function nullCol(id) { const n = nullOf(id); if (id === "fill" && !n.set) return "var(--land)"; if (n.a >= 1) return n.c; if (n.a <= 0) return "transparent";
  const [r, g, b] = hex(n.c); return `rgba(${r},${g},${b},${n.a})`; }
const nullHTML = (id) => { const n = nullOf(id);
  return `<div style="margin-top:4px;display:flex;gap:4px;align-items:center;flex-wrap:nowrap;font-size:11.5px;white-space:nowrap"><span class="muted">No data</span><input type="color" data-mvnull="${id}|c" value="${esc(n.c)}" aria-label="Colour for no data" style="width:28px;height:22px;padding:0"><input type="range" data-mvnull="${id}|a" min="0" max="1" step="0.05" value="${n.a}" style="width:52px;min-width:0" aria-label="Opacity for no data" title="Opacity"><span class="muted">${Math.round(n.a * 100)}%</span></div>`; };
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.mvnull) return; const [id, k] = t.dataset.mvnull.split("|");
  MSTYLE.nulls = MSTYLE.nulls || {}; MSTYLE.nulls[id] = { ...(MSTYLE.nulls[id] || {}), [k]: k === "a" ? +t.value : t.value }; store.set("map-style", JSON.stringify(MSTYLE)); restyle(true); });
document.addEventListener("input", (e) => { const t = e.target; if (t && t.dataset && t.dataset.mvnull && t.type === "range" && t.nextElementSibling) t.nextElementSibling.textContent = Math.round(t.value * 100) + "%"; });
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.matches || !t.matches("#mv-legend [data-mvannotsize]")) return;
  MSTYLE.annotSize = t.value === "" ? 1 : Math.max(0.2, Math.min(5, +t.value)); store.set("map-style", JSON.stringify(MSTYLE)); restyle(true); });
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("#mv-legend [data-mvannotshow]"); if (!b) return; e.preventDefault();
  MSTYLE.annotShow = MSTYLE.annotShow === false; store.set("map-style", JSON.stringify(MSTYLE)); restyle(true); });

// with "In this study" on: how much of the population is loaded, and a button to load every region's suburbs
function popRowHTML() { if (!studyStatOn()) return ""; const idx = (D.index || []).map((r) => r.id), have = idx.filter((id) => D.regions[id] && Array.isArray(D.regions[id].suburbs)).length;
  return `<div class="small" style="margin:4px 0"><b>Population</b>: every territory; suburbs of ${fmt(have)} of ${fmt(idx.length)} regions loaded${have < idx.length ? ` <button type="button" class="btn" data-mvpopload style="padding:0 6px;font-size:11px" title="Loads the published figures of every region (once), so all of New Zealand's suburbs are shown">${MAPV.popBusy ? esc(MAPV.popBusy) : "Load all suburbs"}</button>` : ""}</div>`; }
document.addEventListener("click", async (e) => { const b = e.target && e.target.closest && e.target.closest("[data-mvpopload]"); if (!b || MAPV.popBusy) return; e.preventDefault();
  const ids = (D.index || []).map((r) => r.id).filter((id) => !(D.regions[id] && Array.isArray(D.regions[id].suburbs)));
  try { await ensureRegions(ids, (i, n, name) => { MAPV.popBusy = `Loading ${i}/${n}: ${name}`; const el = $("[data-mvpopload]"); if (el) el.textContent = MAPV.popBusy; }); toastMsg("All regions' suburbs loaded"); }
  catch (err) { toastMsg("Not all loaded: " + err.message); } MAPV.popBusy = ""; restyle(true); });
