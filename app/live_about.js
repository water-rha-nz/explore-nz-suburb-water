// ---------------------------------------------------------------- About (before Overview): what this is, how to cite it, and the
// two segmentation schemes it serves, each as a figure in two panels (a, b) sized for print (each 600–760 px wide; text in three
// sizes, a fixed font). Spatial (S0–S5): the navy / blue / gold scheme, levels named after Di Mauro et al. (2021) scales (city,
// district, household, end use) with national and island added; panel (b) zooms a real territory (Stats NZ boundaries) down to
// one household's end uses (Mazzoni et al. 2023 categories). Temporal (T0–T4): a complementary warm scheme; panel (a) shows the
// recurring categories as crossed factors (only weekday within day group is nested), panel (b) the dated calendar periods and
// the flow from the record to time-of-day slots. The About stage is unnumbered: Overview stays stage 1.
"use strict";
STAGES.unshift(["about", "About"]);
{ const f = renderHeader; renderHeader = function (...a) { f(...a);
    document.querySelectorAll("#stages [data-stage]").forEach((b, i) => { const n = b.querySelector(".n"); if (n) n.textContent = b.dataset.stage === "about" ? "i" : String(i);
      if (b.dataset.stage === "about") { const m = b.querySelector(".flow-mark"); if (m) m.remove(); b.title = "About this tool"; b.style.opacity = ""; } }); }; }

const FONT = "Arial, Helvetica, sans-serif", FS = { h: 20, l: 15, s: 12.5 };   // three text sizes
const SP = { s0: ["#1b1b1f", "#f2b705", "#ffffff"], s1: ["#13213d", "#f2b705", "#ffffff"], s2: ["#183d68", "#f2b705", "#ffffff"],
  s3: ["#3f7fcc", "#183d68", "#ffffff"], s4: ["#a7cbee", "#3f7fcc", "#0f2440"], s5: ["#ffd84a", "#c99700", "#3a2a00"] };
const TP = { t0: ["#2a0f22", "#2ec4b6", "#ffffff"], t1: ["#5b1a3b", "#2ec4b6", "#ffffff"], t2: ["#9d2f4b", "#2ec4b6", "#ffffff"],
  t3: ["#d8574a", "#7a1f32", "#ffffff"], t4: ["#f4a261", "#b5651d", "#3a1c06"] };
const SEASONS = [["Summer", "#f4a261", [11, 0, 1]], ["Autumn", "#d8574a", [2, 3, 4]], ["Winter", "#6d2e5b", [5, 6, 7]], ["Spring", "#e9c46a", [8, 9, 10]]];
const WEEKDAY_C = "#9d2f4b", WEEKEND_C = "#2ec4b6", SLOT_C = "#f4a261";
// T4 slot groups: hours [from, to) on the 24 h clock (night wraps midnight); MNF, the minimum night flow period, sits inside night
// and takes its hours. Colours: night dark, MNF light blue (it stands out; teal is the weekend), morning yellow, shoulder pale, evening red.
const SLOT_GROUPS = [["MNF", 2, 4, "#5aa9e6", "minimum night flow (MNF)"], ["Night", 21, 6, "#2a0f22", "night"], ["Morning", 6, 9, "#ffe066", "morning"],
  ["Shoulder", 9, 17, "#f9d5b4", "shoulder"], ["Evening", 17, 21, "#d8574a", "evening"]];
const hh2 = (h) => String(h % 24).padStart(2, "0");
const slotGroup = (hr) => SLOT_GROUPS.find(([, a, b]) => (a < b ? hr >= a && hr < b : hr >= a || hr < b));
// slots coloured by group (x, top y, slot pitch, width, gap), and labels beside them: each run of hours named; night's range once
function slotColumn(x, y0, p, w, gap, lx, fs, col) { let h = ""; const runs = [];
  for (let i = 0; i < 24; i++) { const g = slotGroup(i); h += `<rect x="${x}" y="${f1(y0 + i * p + gap / 2)}" width="${w}" height="${f1(p - gap)}" fill="${g[3]}" stroke="${TP.t4[1]}" stroke-width=".6"/>`;
    if (runs.length && runs[runs.length - 1].g === g) runs[runs.length - 1].n++; else runs.push({ g, a: i, n: 1 }); }
  for (const r of runs) { const [name, a, b, c] = r.g, top = y0 + r.a * p, ht = r.n * p, range = name === "Night" && r.a !== 21 ? "" : `${hh2(a)}–${hh2(b)}`;
    h += `<rect x="${lx - 7}" y="${f1(top + 1)}" width="3" height="${f1(ht - 2)}" fill="${c}" stroke="${TP.t4[1]}" stroke-width=".5"/>`;
    const two = range && ht >= fs * 2.3, y1 = top + ht / 2 + fs * 0.35;
    h += two ? `<text x="${lx}" y="${f1(y1 - fs * 0.55)}" font-size="${fs}" font-weight="700" fill="${col}">${name}</text><text x="${lx}" y="${f1(y1 + fs * 0.6)}" font-size="${fs}" fill="${col}">${range}</text>`
      : `<text x="${lx}" y="${f1(y1)}" font-size="${fs}" font-weight="700" fill="${col}">${name}</text>` + (range ? `<text x="${f1(lx + [...name].reduce((t, ch) => t + (/[A-Z]/.test(ch) ? 0.78 : 0.62), 0) * fs + fs * 0.4)}" y="${f1(y1)}" font-size="${fs}" fill="${col}">${range}</text>` : ""); }
  return h; }
const SLOT_GROUPS_TEXT = "night (21:00–06:00), with the minimum night flow (MNF) period 02:00–04:00 inside it; morning (06:00–09:00); shoulder (09:00–17:00); evening (17:00–21:00)";
const f1 = (v) => +(+v).toFixed(1);
// text on a colour: black or white, whichever contrasts more (WCAG relative luminance)
const lum = (c) => { const [r, g, b] = hex(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const onCol = (c) => { const L = lum(c); return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? "#111111" : "#ffffff"; };
// a code badge: dark fill (the darker of the level's two colours), text in the contrasting colour
const chip = (x, y, code, col, size) => { const s = size || FS.s, dark = lum(col[0]) < lum(col[1]), fill = dark ? col[0] : col[1], w = s * 0.62 * code.length + s * 0.9;
  return `<rect x="${f1(x)}" y="${f1(y - s * 0.95)}" width="${f1(w)}" height="${f1(s * 1.35)}" rx="${f1(s * 0.3)}" fill="${fill}" stroke="${dark ? col[1] : col[0]}" stroke-width="1.2"/><text x="${f1(x + w / 2)}" y="${f1(y)}" text-anchor="middle" font-size="${s}" font-weight="700" fill="${onCol(fill)}">${code}</text>`; };
const halo = 'paint-order="stroke" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"';
let ABOUT_SEED = Math.floor(Math.random() * 1e9);
const rnd = (() => { let s = ABOUT_SEED; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; })();
const inPoly = (pts, x, y) => { let ins = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
// the page's CSS styles svg text (fill, size): presentation attributes on <text> move into style so they apply
const inlineText = (svg) => svg.replace(/<text\b([^>]*)>/g, (m, a) => { let st = ""; a = a.replace(/\s(fill|font-size|font-weight|font-style|font-family|fill-opacity)="([^"]*)"/g, (x, k, v) => { st += `${k}:${k === "font-size" ? v + "px" : v};`; return ""; });
  return `<text${a}${st ? ` style="${st}"` : ""}>`; });
const svgWrap = (W, H, label, h) => inlineText(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" style="width:100%;height:auto;font-family:${FONT}">${h}</svg>`);
// nested level boxes: [code, name, description, colours]; titles shrink only to fit
function nestedBoxes(levels, x0, y0, w0, bottom, step, dx) { let h = "";
  levels.forEach(([code, name, desc, c], i) => { const x = x0 + i * dx, y = y0 + i * step, w = w0 - 2 * i * dx, hh = bottom - y, fs = Math.min(FS.h, (w - 76) / (0.6 * name.length));
    h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="14" fill="${c[0]}" stroke="${c[1]}" stroke-width="3"/>` + chip(x + 12, y + 27, code, c, FS.s)
      + `<text x="${x + 58}" y="${y + 28}" font-size="${f1(fs)}" font-weight="700" fill="${c[2]}">${esc(name)}</text>`
      + `<text x="${x + 58}" y="${y + 48}" font-size="${FS.s}" fill="${c[2]}" fill-opacity=".9">${esc(desc)}</text>`; });
  return h; }

// ---- spatial (a): the levels
const S_LEVELS = [["S0", "National (database)", "all providers in the database: the whole of NZ", SP.s0], ["S1", "Island", "North or South Island (an added level)", SP.s1],
  ["S2", "City / Water service area", "one provider's service area", SP.s2], ["S3", "District / Suburb", "a statistical area; may coincide with a DMA", SP.s3],
  ["S4", "Household / Water meter", "one meter", SP.s4], ["S5", "End use / Fixture", "one fixture's water use", SP.s5]];
const spatialA = () => svgWrap(620, 540, "Spatial levels, each inside the one above: national, island, city or water service area, district or suburb, household, end use",
  nestedBoxes(S_LEVELS, 14, 14, 592, 526, 76, 18));
// ---- compact chevron forms of the level diagrams: one chevron per level, left to right, coarse to fine
function chevrons(items, W, H, title) { let h = "", x = 10; const n = items.length, cw = (W - 20 + (n - 1) * 14) / n, y = 34, ch = H - 46;
  if (title) h += `<text x="10" y="20" font-size="${FS.s}" font-weight="700" fill="var(--ink)">${title}</text>`;
  items.forEach(([code, name, c, op], i) => { const tip = 16, first = i === 0, xs = x, xe = x + cw;
    h += `<path d="M${f1(xs)},${y}L${f1(xe - tip)},${y}L${f1(xe)},${f1(y + ch / 2)}L${f1(xe - tip)},${y + ch}L${f1(xs)},${y + ch}${first ? "" : `L${f1(xs + tip)},${f1(y + ch / 2)}`}Z" fill="${c[0]}" stroke="${c[1]}" stroke-width="2"/>`
      + chip(xs + (first ? 10 : tip + 6), y + 24, code, c) + name.split("\n").map((ln, k) => `<text x="${f1(xs + (first ? 10 : tip + 6))}" y="${y + 46 + k * 16}" font-size="${FS.s}" font-weight="700" fill="${c[2]}">${esc(ln)}</text>`).join("")
      + (op ? `<circle cx="${f1(xe - 6)}" cy="${f1(y + ch / 2)}" r="13" fill="#ffffff" stroke="#1a1a1a" stroke-width="1.5"/><text x="${f1(xe - 6)}" y="${f1(y + ch / 2 + 6.5)}" text-anchor="middle" font-size="19" font-weight="700" fill="#1a1a1a">${op}</text>` : "");
    x += cw - 14; });
  return h; }
const spatialChevrons = () => svgWrap(760, 130, "Spatial levels, coarse to fine: national, island, city or water service area, district or suburb, household, end use",
  chevrons([["S0", "National\n(database)", SP.s0], ["S1", "Island", SP.s1], ["S2", "City / Water\nservice area", SP.s2], ["S3", "District /\nSuburb", SP.s3], ["S4", "Household /\nWater meter", SP.s4], ["S5", "End use /\nFixture", SP.s5]], 760, 130, "Spatial levels (coarse → fine)"));
const temporalChevrons = () => svgWrap(760, 130, "Temporal segments: the record, crossed by season, day group with weekday nested, and time of day",
  chevrons([["T0", "Record\n(full span)", TP.t0], ["T1", "Season", TP.t1], ["T2", "Day group", TP.t2], ["T3", "Weekday", TP.t3], ["T4", "Time of\nday", TP.t4]], 760, 130, "Temporal segments"));
// ---- codes-only chevrons: the smallest form (no words, transparent background, minimum width, compact markup) for inline use
function codeChevrons(items) { const cw = 46, ch = 26, tip = 8, ov = 6, n = items.length, W = n * (cw - ov) + ov + 2, H = ch + 2; let h = "", x = 1;
  items.forEach(([code, c, op], i) => { const xe = x + cw, fill = c[0], d = `M${x} 1H${xe - tip}L${xe} ${1 + ch / 2}L${xe - tip} ${1 + ch}H${x}${i ? `L${x + tip} ${1 + ch / 2}` : ""}Z`;
    h += `<path d="${d}" fill="${fill}" stroke="${c[1]}"/><text x="${x + (i ? tip : 0) + (cw - tip - (i ? tip : 0)) / 2 + (i ? 0 : 1)}" y="${1 + ch / 2 + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="${onCol(fill)}">${code}</text>`;
    if (op) h += `<circle cx="${xe + 1}" cy="${1 + ch / 2}" r="6" fill="#fff" stroke="#1a1a1a"/><text x="${xe + 1}" y="${1 + ch / 2 + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1a1a1a">${op}</text>`;
    x += cw - ov; });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">${h}</svg>`; }
// vertical codes-only chevrons: stacked downwards with the least height; the width is set by the font size alone (the code's width plus a small margin)
const CHEV_FS = { v: +(typeof store === "object" && store.get && store.get("chev-fs")) || 11 };
function codeChevronsV(items, fs) { fs = +fs || CHEV_FS.v; const r = (v) => Math.round(v * 10) / 10, cap = fs * 0.72, tw = fs * 0.62 * Math.max(...items.map(([c]) => c.length)), cw = r(tw + fs * 0.7), tip = r(fs * 0.4), pad = r(fs * 0.22), ch = r(cap + tip + 2 * pad), sw = r(Math.max(0.5, fs / 13));
  const n = items.length, cx = r(cw / 2 + sw), W = r(cw + 2 * sw), H = r(n * ch + tip + 2 * sw); let h = "", y = sw;
  items.forEach(([code, c, op], i) => { const x0 = sw, x1 = sw + cw, d = `M${x0} ${r(y)}${i ? `L${cx} ${r(y + tip)}` : ""}L${x1} ${r(y)}V${r(y + ch)}L${cx} ${r(y + ch + tip)}L${x0} ${r(y + ch)}Z`;
    h += `<path d="${d}" fill="${c[0]}" stroke="${c[1]}" stroke-width="${sw}"/><text x="${cx}" y="${r(y + (i ? tip : 0) + pad + cap + (i ? 0 : tip / 2))}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${onCol(c[0])}">${code}</text>`;
    y += ch; });
  // crossing operators (×) sit on the junction's point, between the two codes and inside the width
  y = sw; items.forEach(([, , op]) => { y += ch; if (op) { const rr = r(fs * 0.33), ox = cx, oy = r(y + tip * 0.5); h += `<circle cx="${ox}" cy="${oy}" r="${rr}" fill="#fff" stroke="#1a1a1a" stroke-width="${r(sw * 0.8)}"/><text x="${ox}" y="${r(oy + fs * 0.26)}" text-anchor="middle" font-size="${r(fs * 0.7)}" font-weight="700" fill="#1a1a1a">${op}</text>`; } });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">${h}</svg>`; }
const CODE_CHEVRONS_V = { "about-spatial-c": () => codeChevronsV([["S0", SP.s0], ["S1", SP.s1], ["S2", SP.s2], ["S3", SP.s3], ["S4", SP.s4], ["S5", SP.s5]]),
  "about-temporal-c": () => codeChevronsV([["T0", TP.t0], ["T1", TP.t1], ["T2", TP.t2], ["T3", TP.t3], ["T4", TP.t4]]) };
const CODE_CHEVRONS = { "about-spatial-c": () => codeChevrons([["S0", SP.s0], ["S1", SP.s1], ["S2", SP.s2], ["S3", SP.s3], ["S4", SP.s4], ["S5", SP.s5]]),
  "about-temporal-c": () => codeChevrons([["T0", TP.t0], ["T1", TP.t1], ["T2", TP.t2], ["T3", TP.t3], ["T4", TP.t4]]) };
// ---- spatial (b): New Zealand's territories, one zoomed to a suburb, a household and its end uses
function nzRegions() { const R = ((typeof STATIC === "object" && STATIC.nz_regions) || (D && D.nz_regions) || {}), q = R.q || 1000;
  return (R.regions || []).map((g) => ({ code: g.c, name: g.n, rings: (g.r || []).map((r) => { const out = []; let x = 0, y = 0;
    for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; out.push([x / q, y / q]); } return out; }).filter((r) => r.length > 2 && r[0][0] > 160) })).filter((g) => g.rings.length); }
const NORTH = new Set(["01", "02", "03", "04", "05", "06", "07", "08", "09"]);
const END_USES = ["shower", "bath", "faucet", "toilet", "washing machine", "dishwasher", "leakage", "other"];
function spatialB() {
  const W = 760, H = 540, mx = 14, my = 46, mh = 360, mw = 262; let h = "";   // the map fits mh tall and mw wide, clear of the service-area panel
  const regs = nzRegions(), tas = (typeof BATCH === "object" && BATCH.tas) || [], picks = tas.filter((t) => t.geom && t.geom.coordinates && !["067", "999"].includes(t.code));
  let units = [], chosen = null, credit;
  if (picks.length) { const all = picks.flatMap((t) => t.geom.coordinates.flat(2)), x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y1 = Math.max(...all.map((p) => p[1])), y0 = Math.min(...all.map((p) => p[1])), k = Math.min(mh / (y1 - y0), mw / (x1 - x0));
    const P2 = ([x, y]) => [f1(mx + (x - x0) * k), f1(my + (y1 - y) * k)];
    units = picks.map((t) => { const pts = t.geom.coordinates.flat(2), cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      return { t, name: t.name, north: cy > 5500000 || (cx > 1720000 && cy > 5350000 && cx < 2100000), rings: t.geom.coordinates.flatMap((poly) => poly.map((r) => r.map(P2))), nztm: t.geom.coordinates }; });
    chosen = units[Math.floor(rnd() * units.length)]; credit = "Boundaries: Stats NZ, Territorial Authority 2023 (generalised), CC BY 4.0"; }
  else { const B = [166.3, -47.4, 178.7, -34.3], cosl = Math.cos(41 * Math.PI / 180), k = Math.min(mh / (B[3] - B[1]), mw / ((B[2] - B[0]) * cosl)), P = ([lon, lat]) => [f1(mx + (lon - B[0]) * cosl * k), f1(my + (B[3] - lat) * k)];
    units = regs.map((r) => ({ name: r.name, north: NORTH.has(r.code), rings: r.rings.map((rg) => rg.map(P)), lonlat: r.rings })); chosen = units.length ? units[Math.floor(rnd() * units.length)] : null;
    credit = "Boundaries: Stats NZ, Regional Council 2025 (clipped), CC BY 4.0"; }
  // a provider's service area: every territory it serves. A provider serving several councils is preferred (one at random), so the
  // figure shows that case; without one, the random territory's provider
  const provs = (u) => (u && u.t && u.t.prvdrs) || [], count = new Map();
  for (const u of units) for (const p of provs(u)) count.set(p, (count.get(p) || 0) + 1);
  const multi = [...count.keys()].filter((p) => count.get(p) > 1);
  let prov = provs(chosen)[0];
  if (multi.length) { prov = multi[Math.floor(rnd() * multi.length)]; chosen = units.find((u) => provs(u).includes(prov)); }
  const served = prov ? units.filter((u) => provs(u).includes(prov)) : chosen ? [chosen] : [];
  const provName = (p) => ((((typeof BATCH === "object" && BATCH.providers) || []).find((x) => x.prvdr === p)) || {}).name || p;
  const north = chosen ? chosen.north : true, ring = (r) => "M" + r.map((p) => p.join(",")).join("L") + "Z";
  // a zoom: a translucent wedge from a source box's two corners to the enlarged box's two corners (solid edges; dashes are kept for S1)
  const wedge = (p1, p2, q1, q2, col) => `<path d="M${f1(p1[0])},${f1(p1[1])}L${f1(q1[0])},${f1(q1[1])}L${f1(q2[0])},${f1(q2[1])}L${f1(p2[0])},${f1(p2[1])}Z" fill="${col}" fill-opacity=".12"/>`
    + `<path d="M${f1(p1[0])},${f1(p1[1])}L${f1(q1[0])},${f1(q1[1])}M${f1(p2[0])},${f1(p2[1])}L${f1(q2[0])},${f1(q2[1])}" stroke="${col}" stroke-opacity=".7" stroke-width="1" fill="none"/>`;
  h += `<text x="${mx}" y="20" font-size="${FS.l}" font-weight="700" fill="var(--ink)">New Zealand</text>`;
  for (const u of units) { const isl = u.north === north, me = served.includes(u);
    h += `<path d="${u.rings.map(ring).join("")}" fill="${me ? SP.s2[0] : isl ? "#c9d6e6" : "#e2e5ea"}" stroke="#ffffff" stroke-width=".5"/>`; }
  { const isl = units.filter((u) => u.north === north).flatMap((u) => u.rings).flat(), xs = isl.map((p) => p[0]), ys = isl.map((p) => p[1]);
    if (xs.length) { const bx = [Math.min(...xs) - 5, Math.min(...ys) - 5, Math.max(...xs) + 5, Math.max(...ys) + 5];
      h += `<rect x="${bx[0]}" y="${bx[1]}" width="${f1(bx[2] - bx[0])}" height="${f1(bx[3] - bx[1])}" rx="10" fill="none" stroke="${SP.s1[1]}" stroke-width="2" stroke-dasharray="6 4"/>` + chip(bx[2] - 26, bx[1] + 18, "S1", SP.s1); } }
  // S0: every provider in the database, i.e. the whole of New Zealand, framed around both islands
  { const all = units.flatMap((u) => u.rings).flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    if (xs.length) { const b = [Math.max(2, Math.min(...xs) - 12), Math.max(28, Math.min(...ys) - 12), Math.max(...xs) + 12, Math.min(my + mh + 10, Math.max(...ys) + 12)];
      h += `<rect x="${f1(b[0])}" y="${f1(b[1])}" width="${f1(b[2] - b[0])}" height="${f1(b[3] - b[1])}" rx="14" fill="none" stroke="${SP.s0[1]}" stroke-width="2.5"/>` + chip(b[0] + 8, b[1] + 20, "S0", SP.s0); } }
  h += chip(mx, my + mh + 24, "S0", SP.s0) + `<text x="${mx + 32}" y="${my + mh + 23}" font-size="${FS.s}" fill="var(--ink)">all providers in the database:</text><text x="${mx + 32}" y="${my + mh + 39}" font-size="${FS.s}" fill="var(--ink)">the whole of New Zealand</text>`
    + `<text x="${mx}" y="${H - 8}" font-size="${FS.s}" fill="var(--muted)">${credit}. Suburbs, parcels and fixtures illustrative.</text>`;
  // (A) the provider's service area: its councils (numbered when several) filled with illustrative suburbs; one suburb highlighted (S3)
  const A = [298, 46, 212, 220], Bx = [530, 46, 216, 216], Cx = [530, 296, 216, 196];
  const rr = served.flatMap((u) => u.rings.flat());
  if (rr.length) { const sx = rr.map((p) => +p[0]), sy = rr.map((p) => +p[1]), sb = [Math.min(...sx) - 3, Math.min(...sy) - 3, Math.max(...sx) + 3, Math.max(...sy) + 3];
    h += wedge([sb[2], sb[1]], [sb[2], sb[3]], [A[0], A[1]], [A[0], A[1] + A[3]], SP.s2[0])
      + `<rect x="${f1(sb[0])}" y="${f1(sb[1])}" width="${f1(sb[2] - sb[0])}" height="${f1(sb[3] - sb[1])}" fill="none" stroke="${SP.s2[0]}" stroke-width="1.5"/>`; }
  const polys = served.length && served[0].t ? served.map((u) => u.nztm.map((p) => p[0]).sort((a, b) => b.length - a.length)[0])
    : chosen && chosen.lonlat ? [chosen.lonlat.slice().sort((a, b) => b.length - a.length)[0].map(([lon, lat]) => [lon * Math.cos(41 * Math.PI / 180) * 111, lat * 111])] : [];
  const several = polys.length > 1; let hiCell = null, badges = [];
  h += `<rect x="${A[0]}" y="${A[1]}" width="${A[2]}" height="${A[3]}" rx="10" fill="#f4f7fb" stroke="${SP.s2[0]}" stroke-width="1.5"/>`;
  if (polys.length) { const ps = polys.flat(), xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.min((A[2] - 20) / (x1 - x0), (A[3] - 20) / (y1 - y0));
    const T = ([x, y]) => [f1(A[0] + 10 + (x - x0) * s + ((A[2] - 20) - (x1 - x0) * s) / 2), f1(A[1] + 10 + (y1 - y) * s + ((A[3] - 20) - (y1 - y0) * s) / 2)];
    const pps = polys.map((p) => p.map(T)), d = pps.map(ring).join("");
    // a council's label point: the sampled inside point farthest from its outline
    // (badges keep 19 px apart: a small council takes its next-best point)
    if (several) for (const pp of pps) { const qx = pp.map((p) => p[0]), qy = pp.map((p) => p[1]), a = [Math.min(...qx), Math.min(...qy)], z = [Math.max(...qx), Math.max(...qy)], pts = [];
      for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) { const x = a[0] + (z[0] - a[0]) * i / 14, y = a[1] + (z[1] - a[1]) * j / 14; if (!inPoly(pp, x, y)) continue;
        pts.push([x, y, Math.min(...pp.map((p) => Math.hypot(p[0] - x, p[1] - y)))]); }
      pts.sort((u, v) => v[2] - u[2]); const free = pts.find((p) => badges.every((b) => Math.hypot(b[0] - p[0], b[1] - p[1]) >= 19)) || pts[0];
      badges.push(free ? [free[0], free[1]] : [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2]); }
    h += `<defs><clipPath id="ab-clip"><path d="${d}"/></clipPath><mask id="ab-out" maskUnits="userSpaceOnUse"><rect x="${A[0]}" y="${A[1]}" width="${A[2]}" height="${A[3]}" fill="#ffffff"/><path d="${d}" fill="#000000"/></mask></defs>`;
    const N = 7, gx = (A[2] - 20) / N, gy = (A[3] - 20) / N, G = [];
    for (let i = 0; i <= N; i++) { G[i] = []; for (let j = 0; j <= N; j++) G[i][j] = [A[0] + 10 + i * gx + (i > 0 && i < N ? (rnd() - 0.5) * gx * 0.55 : 0), A[1] + 10 + j * gy + (j > 0 && j < N ? (rnd() - 0.5) * gy * 0.55 : 0)]; }
    let cells = ""; const cands = [], inAny = (x, y) => pps.some((pp) => inPoly(pp, x, y));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]], cx = q.reduce((t, p) => t + p[0], 0) / 4, cy = q.reduce((t, p) => t + p[1], 0) / 4;
      cells += `<path d="M${q.map((p) => p.map(f1).join(",")).join("L")}Z" fill="${SP.s2[0]}" fill-opacity="${0.55 + 0.3 * ((i * 3 + j * 5) % 4) / 3}" stroke="#ffffff" stroke-width="1"/>`;
      if (q.every((p) => inAny(p[0], p[1])) && !badges.some((b) => Math.hypot(b[0] - cx, b[1] - cy) < gx * 1.1)) cands.push(q); }
    hiCell = cands.length ? cands[Math.floor(cands.length / 2)] : null;
    h += `<g clip-path="url(#ab-clip)">${cells}${hiCell ? `<path d="M${hiCell.map((p) => p.map(f1).join(",")).join("L")}Z" fill="${SP.s3[0]}" stroke="${SP.s5[0]}" stroke-width="2.5"/>` : ""}</g>`
      // council boundaries (dark dashes on a white casing: not a suburb line), then the service area's outer edge in gold (masked to the outside half)
      + (several ? pps.map((pp) => `<path d="${ring(pp)}" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round"/>`).join("") + pps.map((pp) => `<path d="${ring(pp)}" fill="none" stroke="#0f2440" stroke-width="1.6" stroke-dasharray="5 3"/>`).join("") : "")
      + `<path d="${d}" fill="none" stroke="${SP.s2[1]}" stroke-width="5" stroke-linejoin="round" mask="url(#ab-out)"/>`
      + badges.map((b, i) => `<circle cx="${f1(b[0])}" cy="${f1(b[1])}" r="8.5" fill="#ffffff" stroke="#0f2440" stroke-width="1.5"/><text x="${f1(b[0])}" y="${f1(b[1] + 4)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f2440">${i + 1}</text>`).join(""); }
  // heading and legend: the provider by name, its councils listed against their numbers
  const fit = (t, w) => { const n = Math.floor(w / (FS.s * 0.52)); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  const head = prov ? `${provName(prov)}: service area` : chosen ? chosen.name : "service area";
  h += chip(A[0], A[1] - 9, "S2", SP.s2) + `<text x="${A[0] + 32}" y="${A[1] - 10}" font-size="${FS.s}" fill="var(--ink)">${esc(fit(head, A[2] - 32))}</text>`;
  { let y = A[1] + A[3] + 20; const lx = A[0], tx = A[0] + 26, row = (sample, text, col) => { h += sample + `<text x="${tx}" y="${y + 4}" font-size="${FS.s}" fill="${col || "var(--ink)"}">${esc(fit(text, A[2] - 26))}</text>`; y += 18; };
    const gold = `<line x1="${lx}" y1="${y}" x2="${lx + 20}" y2="${y}" stroke="${SP.s2[1]}" stroke-width="3"/>`;
    if (!served.length || !served[0].t) { row(gold, "regional council outline"); row("", "councils and providers show", "var(--muted)"); row("", "after sign-in", "var(--muted)"); }
    else { row(gold, `service area: ${served.length} ${served.length > 1 ? "councils" : "council"}`);
      if (several) { row(`<line x1="${lx}" y1="${y}" x2="${lx + 20}" y2="${y}" stroke="#ffffff" stroke-width="3.5"/><line x1="${lx}" y1="${y}" x2="${lx + 20}" y2="${y}" stroke="#0f2440" stroke-width="1.6" stroke-dasharray="5 3"/>`, "council boundary");
        const show = served.length > 6 ? 5 : served.length;
        served.slice(0, show).forEach((u, i) => row(`<circle cx="${lx + 10}" cy="${y}" r="7.5" fill="#ffffff" stroke="#0f2440" stroke-width="1.3"/><text x="${lx + 10}" y="${y + 3.5}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f2440">${i + 1}</text>`, u.name));
        if (served.length > show) row("", `and ${served.length - show} more`, "var(--muted)"); }
      else row("", "a provider can serve several councils", "var(--muted)"); } }
  // (B) one suburb: parcels (households), a meter at each
  if (hiCell) { const xs = hiCell.map((p) => p[0]), ys = hiCell.map((p) => p[1]);
    h += wedge([Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Bx[0], Bx[1]], [Bx[0], Bx[1] + Bx[3]], SP.s3[0]); }
  h += `<rect x="${Bx[0]}" y="${Bx[1]}" width="${Bx[2]}" height="${Bx[3]}" rx="10" fill="#eef4fb" stroke="${SP.s3[0]}" stroke-width="1.5"/>`;
  let hiParcel = null; { const rows = 5, cols = 6, pw = (Bx[2] - 24) / cols, ph = (Bx[3] - 24 - 10) / rows;
    for (let r = 0; r < rows; r++) { const y = Bx[1] + 12 + r * ph + (r >= 2 ? 10 : 0);
      for (let c = 0; c < cols; c++) { const x = Bx[0] + 12 + c * pw, me = r === 3 && c === 2;
        h += `<rect x="${f1(x + 1)}" y="${f1(y + 1)}" width="${f1(pw - 2)}" height="${f1(ph - 2)}" fill="${me ? SP.s3[0] : SP.s4[0]}" stroke="${me ? SP.s5[1] : "#ffffff"}" stroke-width="${me ? 2.5 : 1}"/>`
          + `<rect x="${f1(x + pw * 0.28)}" y="${f1(y + ph * 0.22)}" width="${f1(pw * 0.44)}" height="${f1(ph * 0.42)}" fill="#ffffff" fill-opacity=".85" stroke="${SP.s3[0]}" stroke-width=".6"/>`
          + `<circle cx="${f1(x + pw / 2)}" cy="${f1(y + ph - 5)}" r="2.6" fill="${SP.s2[0]}"/>`;
        if (me) hiParcel = [x, y, pw, ph]; } }
    h += `<rect x="${Bx[0] + 8}" y="${Bx[1] + 12 + 2 * ph + 1}" width="${Bx[2] - 16}" height="8" fill="#c7cfd9"/>`; }
  h += chip(Bx[0], Bx[1] - 9, "S3", SP.s3) + `<text x="${Bx[0] + 32}" y="${Bx[1] - 10}" font-size="${FS.s}" fill="var(--ink)">one suburb</text>`
    + chip(Bx[0] + 110, Bx[1] - 9, "S4", SP.s4) + `<text x="${Bx[0] + 142}" y="${Bx[1] - 10}" font-size="${FS.s}" fill="var(--ink)">households</text>`;
  // (C) one household's end uses (fixtures)
  if (hiParcel) h += wedge([hiParcel[0], hiParcel[1] + hiParcel[3]], [hiParcel[0] + hiParcel[2], hiParcel[1] + hiParcel[3]], [Cx[0], Cx[1]], [Cx[0] + Cx[2], Cx[1]], SP.s5[1]);
  h += `<rect x="${Cx[0]}" y="${Cx[1]}" width="${Cx[2]}" height="${Cx[3]}" rx="10" fill="#e9f1fa" stroke="${SP.s4[1]}" stroke-width="1.5"/>`
    + `<path d="M${Cx[0] + 10},${Cx[1] + 34}L${Cx[0] + Cx[2] / 2},${Cx[1] + 8}L${Cx[0] + Cx[2] - 10},${Cx[1] + 34}" fill="none" stroke="${SP.s3[0]}" stroke-width="2"/>`
    + `<rect x="${Cx[0] + 16}" y="${Cx[1] + 30}" width="${Cx[2] - 32}" height="${Cx[3] - 42}" rx="4" fill="#ffffff" stroke="${SP.s3[0]}" stroke-width="1.5"/>`;
  // long names in the wider left column
  ["washing machine", "dishwasher", "shower", "toilet", "bath", "faucet", "leakage", "other"].forEach((n, i) => { const col = i < 4 ? 0 : 1, row = i % 4, x = Cx[0] + 24 + col * 106, y = Cx[1] + 52 + row * 30;
    h += `<circle cx="${x}" cy="${y}" r="7" fill="${SP.s5[0]}" stroke="${SP.s5[1]}" stroke-width="1.5"/><text x="${x + 11}" y="${y + 4.5}" font-size="${n.length > 10 ? 10.5 : FS.s}" fill="#0f2440">${n === "washing machine" ? "washing mach." : n}</text>`; });
  h += chip(Cx[0], Cx[1] + Cx[3] + 20, "S5", SP.s5) + `<text x="${Cx[0] + 32}" y="${Cx[1] + Cx[3] + 19}" font-size="${FS.s}" fill="var(--ink)" ${halo}>end uses (fixtures)</text>`;
  return svgWrap(W, H, `New Zealand's territories; one provider's service area${several ? ` across ${polys.length} councils` : ""}, zoomed to one suburb, one household and its end uses`, h); }

// ---- temporal (a): the recurring categories as crossed factors within the record; weekday nested in day group
function temporalA() { const W = 620, H = 540; let h = "";
  h += `<rect x="14" y="14" width="592" height="512" rx="14" fill="${TP.t0[0]}" stroke="${TP.t0[1]}" stroke-width="3"/>` + chip(26, 41, "T0", TP.t0)
    + `<text x="72" y="42" font-size="${FS.h}" font-weight="700" fill="#ffffff">Record (full span)</text><text x="72" y="62" font-size="${FS.s}" fill="#ffffff" fill-opacity=".9">segments cross: any season × any day × any time of day</text>`;
  const box = (x, y, w, hh, col, code, name, desc) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="12" fill="${col[0]}" stroke="${col[1]}" stroke-width="2.5"/>` + chip(x + 10, y + 26, code, col)
    + `<text x="${x + 52}" y="${y + 27}" font-size="${FS.l}" font-weight="700" fill="${col[2]}">${name}</text>` + (desc ? `<text x="${x + 12}" y="${y + 50}" font-size="${FS.s}" fill="${col[2]}" fill-opacity=".9">${desc}</text>` : "");
  h += box(30, 84, 170, 300, TP.t1, "T1", "Season", "Southern Hemisphere");
  SEASONS.forEach(([n, c], i) => { const y = 154 + i * 54; h += `<rect x="44" y="${y}" width="142" height="42" rx="8" fill="${c}"/><text x="56" y="${y + 18}" font-size="${FS.l}" font-weight="700" fill="${onCol(c)}">${n}</text><text x="56" y="${y + 35}" font-size="${FS.s}" fill="${onCol(c)}">${["Dec–Feb", "Mar–May", "Jun–Aug", "Sep–Nov"][i]}</text>`; });
  h += `<text x="214" y="240" text-anchor="middle" font-size="26" font-weight="700" fill="#ffffff">×</text>`;
  h += box(228, 84, 170, 300, TP.t2, "T2", "Day group", "");
  h += `<rect x="242" y="124" width="142" height="158" rx="8" fill="${WEEKDAY_C}" stroke="#ffffff" stroke-opacity=".5"/><text x="254" y="144" font-size="${FS.l}" font-weight="700" fill="#ffffff">Weekday</text>`
    + `<rect x="242" y="292" width="142" height="80" rx="8" fill="${WEEKEND_C}"/><text x="254" y="312" font-size="${FS.l}" font-weight="700" fill="${onCol(WEEKEND_C)}">Weekend</text>`;
  ["Mon", "Tue", "Wed", "Thu", "Fri"].forEach((d, i) => { h += `<rect x="254" y="${154 + i * 25}" width="118" height="21" rx="4" fill="${TP.t3[1]}"/><text x="262" y="${169 + i * 25}" font-size="${FS.s}" fill="#ffffff">${d}</text>`; });
  ["Sat", "Sun"].forEach((d, i) => { h += `<rect x="254" y="${322 + i * 25}" width="118" height="21" rx="4" fill="${TP.t3[1]}"/><text x="262" y="${337 + i * 25}" font-size="${FS.s}" fill="#ffffff">${d}</text>`; });
  h += chip(338, 145, "T3", TP.t3) + `<text x="426" y="240" text-anchor="middle" font-size="26" font-weight="700" fill="#ffffff">×</text>`;
  h += box(440, 84, 152, 300, TP.t4, "T4", "Time of day", "").replace(`font-size="${FS.l}" font-weight="700" fill="${TP.t4[2]}">Time of day`, `font-size="14" font-weight="700" fill="${TP.t4[2]}">Time of day`);
  h += slotColumn(456, 120, 9.6, 30, 1.4, 500, 11, TP.t4[2]);
  h += `<text x="456" y="${f1(120 + 24 * 9.6 + 16)}" font-size="${FS.s}" fill="${TP.t4[2]}">24 hourly slots</text>`;
  h += `<text x="30" y="414" font-size="${FS.s}" fill="#ffffff">Only weekday within day group is nested; the rest cross.</text>`
    + `<text x="30" y="436" font-size="${FS.s}" fill="#ffffff">Seasons: meteorological, Southern Hemisphere (summer = Dec–Feb).</text>`
    + `<text x="30" y="458" font-size="${FS.s}" fill="#ffffff">Slot length: 60, 30, 15, 5 or 1 min; never shorter than</text><text x="30" y="476" font-size="${FS.s}" fill="#ffffff">the logging interval of the meter data.</text>`
    + `<text x="30" y="502" font-size="${FS.s}" fill="#ffffff" fill-opacity=".85">Season × weekday × time-of-day segmentation: Xenochristou et al. (2020).</text>`;
  return svgWrap(W, H, "Temporal segments as crossed factors within the record: season, day group with weekday nested, and time of day", h); }

// ---- temporal (b): calendar periods (dated) above, recurring categories as a flow below
function temporalB() { const W = 760, H = 600; let h = "";
  const X0 = 112, X1 = 746, rh = 20, g2 = 5, MON = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"], DAYS = 365, dw = (X1 - X0) / DAYS;
  const md = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], ms = md.map((_, i) => md.slice(0, i).reduce((a, b) => a + b, 0));
  const dx = (d) => f1(X0 + d * dw), rowY = (k) => 30 + k * (rh + g2), lab = (k, code, name, col) => chip(10, rowY(k) + 15, code, col) + `<text x="42" y="${rowY(k) + 15}" font-size="${FS.s}" fill="var(--ink)">${name}</text>`;
  const CAL = { ty: TP.t0, tq: TP.t1, tm: TP.t2, tf: TP.t3, td: TP.t4 };
  h += `<text x="10" y="18" font-size="${FS.l}" font-weight="700" fill="var(--ink)">Calendar periods (dated)</text>`;
  h += lab(0, "TY", "Year", CAL.ty) + `<rect x="${X0}" y="${rowY(0)}" width="${X1 - X0}" height="${rh}" fill="${CAL.ty[0]}"/><text x="${(X0 + X1) / 2}" y="${rowY(0) + 15}" text-anchor="middle" font-size="${FS.s}" font-weight="700" fill="#ffffff">2025</text>`;
  h += lab(1, "TQ", "Quarter", CAL.tq); [0, 3, 6, 9].forEach((m, i) => { const a = ms[m], b = i < 3 ? ms[m + 3] : DAYS; h += `<rect x="${dx(a) + 1}" y="${rowY(1)}" width="${f1((b - a) * dw - 2)}" height="${rh}" fill="${CAL.tq[0]}"/><text x="${f1((+dx(a) + +dx(b)) / 2)}" y="${rowY(1) + 15}" text-anchor="middle" font-size="${FS.s}" fill="#ffffff">Q${i + 1}</text>`; });
  h += lab(2, "TM", "Month", CAL.tm); MON.forEach((m, i) => { h += `<rect x="${dx(ms[i]) + 0.5}" y="${rowY(2)}" width="${f1(md[i] * dw - 1)}" height="${rh}" fill="${CAL.tm[0]}"/><text x="${f1(+dx(ms[i]) + md[i] * dw / 2)}" y="${rowY(2) + 15}" text-anchor="middle" font-size="${FS.s}" fill="#ffffff">${m}</text>`; });
  h += lab(3, "TF", "Fortnight", CAL.tf); for (let i = 0; i * 14 < DAYS; i++) { const a = i * 14, b = Math.min(DAYS, a + 14); h += `<rect x="${dx(a) + 0.5}" y="${rowY(3)}" width="${f1((b - a) * dw - 1)}" height="${rh}" fill="${CAL.tf[1]}" fill-opacity="${i % 2 ? 0.75 : 1}"/>`; }
  // days: January enlarged (365 stripes can't be read), weekends in the weekend colour (1 Jan 2025 is a Wednesday)
  h += lab(4, "TD", "Day", CAL.td); { const cw = (X1 - X0) / 31; for (let d = 0; d < 31; d++) { const we = (d + 2) % 7 >= 5, fc = we ? WEEKEND_C : CAL.td[0];
      h += `<rect x="${f1(X0 + d * cw + 0.5)}" y="${rowY(4)}" width="${f1(cw - 1)}" height="${rh}" fill="${fc}"/>` + ((d + 1) % 5 === 1 ? `<text x="${f1(X0 + d * cw + cw / 2)}" y="${rowY(4) + 15}" text-anchor="middle" font-size="${FS.s}" fill="${onCol(fc)}">${d + 1}</text>` : ""); }
    h += `<path d="M${dx(0)},${rowY(2) + rh}L${X0},${rowY(4)}M${dx(31)},${rowY(2) + rh}L${X1},${rowY(4)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3" fill="none"/>`; }
  h += `<text x="${X0}" y="${rowY(5) + 8}" font-size="${FS.s}" fill="var(--muted)">January's days shown, weekends in teal. Fortnights: 14 days from the record's start.</text>`;
  const top = 230, FH = 330, cx = [20, 180, 340, 480, 620], nw = 14;
  h += `<text x="10" y="${top - 34}" font-size="${FS.l}" font-weight="700" fill="var(--ink)">Recurring categories</text>`;
  const rib = (xa, a0, a1, xb, b0, b1, col, op) => { const m = (xa + xb) / 2; return `<path d="M${xa},${f1(a0)}C${m},${f1(a0)} ${m},${f1(b0)} ${xb},${f1(b0)}L${xb},${f1(b1)}C${m},${f1(b1)} ${m},${f1(a1)} ${xa},${f1(a1)}Z" fill="${col}" fill-opacity="${op}"/>`; };
  const gap = 8, sh = (FH - 3 * gap) / 4, sy = SEASONS.map((_, i) => top + i * (sh + gap)), dh = [(FH - gap) * 5 / 7, (FH - gap) * 2 / 7], dy = [top, top + dh[0] + gap];
  const wy = [], wh = []; { const g = 5, wk = (dh[0] - 4 * g) / 5, we = (dh[1] - g) / 2; for (let i = 0; i < 5; i++) { wy.push(dy[0] + i * (wk + g)); wh.push(wk); } for (let i = 0; i < 2; i++) { wy.push(dy[1] + i * (we + g)); wh.push(we); } }
  SEASONS.forEach(([, col], i) => { h += rib(cx[0] + nw, top + i * FH / 4, top + (i + 1) * FH / 4, cx[1], sy[i], sy[i] + sh, col, 0.35); });
  const off = [0, 0]; SEASONS.forEach(([, col], i) => { const a = sh * 5 / 7, pa = dh[0] / 4, pb = dh[1] / 4;
    h += rib(cx[1] + nw, sy[i], sy[i] + a, cx[2], dy[0] + off[0], dy[0] + off[0] + pa, col, 0.32) + rib(cx[1] + nw, sy[i] + a, sy[i] + sh, cx[2], dy[1] + off[1], dy[1] + off[1] + pb, col, 0.32); off[0] += pa; off[1] += pb; });
  for (let i = 0; i < 7; i++) { const g = i < 5 ? 0 : 1, n = i < 5 ? 5 : 2, k = i < 5 ? i : i - 5, part = dh[g] / n; h += rib(cx[2] + nw, dy[g] + k * part, dy[g] + (k + 1) * part, cx[3], wy[i], wy[i] + wh[i], g ? WEEKEND_C : WEEKDAY_C, 0.22); }
  const day = 2, slh = FH / 24; h += rib(cx[3] + nw, wy[day], wy[day] + wh[day], cx[4], top, top + FH, TP.t3[0], 0.16);
  h += slotColumn(cx[4], top, slh, nw + 18, 1, cx[4] + nw + 30, FS.s, "var(--ink)");
  h += `<rect x="${cx[0]}" y="${top}" width="${nw}" height="${FH}" fill="${TP.t0[0]}"/>`;
  SEASONS.forEach(([n, col], i) => { h += `<rect x="${cx[1]}" y="${f1(sy[i])}" width="${nw}" height="${f1(sh)}" fill="${col}"/><text x="${cx[1] + nw + 5}" y="${f1(sy[i] + 16)}" font-size="${FS.s}" fill="var(--ink)" ${halo}>${n}</text>`; });
  [["Weekday", WEEKDAY_C], ["Weekend", WEEKEND_C]].forEach(([n, col], i) => { h += `<rect x="${cx[2]}" y="${f1(dy[i])}" width="${nw}" height="${f1(dh[i])}" fill="${col}"/><text x="${cx[2] + nw + 5}" y="${f1(dy[i] + 16)}" font-size="${FS.s}" fill="var(--ink)" ${halo}>${n}</text>`; });
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((n, i) => { h += `<rect x="${cx[3]}" y="${f1(wy[i])}" width="${nw}" height="${f1(wh[i])}" fill="${i < 5 ? WEEKDAY_C : WEEKEND_C}"/><text x="${cx[3] + nw + 5}" y="${f1(wy[i] + 16)}" font-size="${FS.s}" fill="var(--ink)"${i === day ? ' font-weight="700"' : ""} ${halo}>${n}</text>`; });
  [["T0", "Record", TP.t0], ["T1", "Season", TP.t1], ["T2", "Day group", TP.t2], ["T3", "Weekday", TP.t3], ["T4", "Slot", TP.t4]].forEach(([c, n, col], i) => { h += chip(cx[i], top - 10, c, col) + `<text x="${cx[i] + 30}" y="${top - 11}" font-size="${FS.s}" fill="var(--muted)">${n}</text>`; });
  h += `<text x="${W - 10}" y="${top + FH + 22}" text-anchor="end" font-size="${FS.s}" fill="var(--muted)">one weekday's 24 hourly slots, in slot groups</text>`;
  return svgWrap(W, H, "Calendar periods (year, quarter, month, fortnight, day) and recurring categories as a flow from the record to season, day group, weekday and time-of-day slots", h); }

const SEG_ROWS = { S: [["S0", "S0", "national (database)", "all providers in the database, covering the whole of New Zealand"], ["S1", "SR", "island", "North or South Island: an added level, not one of Di Mauro et al.'s (2021) scales"],
    ["S2", "S1", "city / water service area", "one provider's service area (it can span several councils)"], ["S3", "S2", "district / suburb", "a statistical area; may coincide with a district metered area (a hydraulic unit)"],
    ["S4", "S3", "household / water meter", "one meter (household)"], ["S5", "SE", "end use / fixture", "one fixture: shower, bath, faucet, toilet, washing machine, dishwasher, leakage, other (Mazzoni et al. 2023)"]],
  T: [["T0", "T0", "record (full span)", "the full span of the record"], ["T1", "T1", "season (recurring)", "each season, or none; meteorological, Southern Hemisphere"], ["T2", "T2", "day group (recurring)", "weekday and weekend, or none"],
    ["T3", "T3", "weekday (recurring)", "each weekday Mon–Sun, or none; within its day group"], ["T4", "T4", "time-of-day slot (recurring)", "each slot (60, 30, 15, 5, 1 min …), or none; no shorter than the logging interval. Slot groups: " + SLOT_GROUPS_TEXT],
    ["TY", "", "year (dated)", "one calendar year"], ["TQ", "", "quarter (dated)", "one quarter"], ["TM", "", "month (dated)", "one month"], ["TF", "", "fortnight (dated)", "14 days from the record's start"], ["TD", "", "day (dated)", "one day; a dated slot is a T4 slot on one day"]] };
const segTable = (rows, col) => `<table class="small" style="margin-top:6px"><thead><tr><th class="l">Code</th><th class="l" title="The code in the segmentation matrix">Matrix</th><th class="l">Level</th><th class="l">Unit</th></tr></thead><tbody>${rows.map(([c, m, l, u]) => `<tr><td class="l"><b style="color:${col}">${c}</b></td><td class="l"><code>${esc(m)}</code></td><td class="l">${esc(l)}</td><td class="l">${esc(u)}</td></tr>`).join("")}</tbody></table>`;
// a panel as a standalone SVG file: namespaced, the page's colour variables resolved, a white background, a fixed font
// ---- edited text: any text in a diagram can be rewritten for the page, Copy SVG and Download SVG; saved per diagram, keyed by the
// original wording (every text with that wording changes together); the original is kept on the element (data-orig)
const ABOUT_TXT = jget("about-text", {});
const txtSave = () => store.set("about-text", JSON.stringify(ABOUT_TXT));
function txtApply(root, id) { const m = ABOUT_TXT[id] || {};
  for (const t of root.querySelectorAll("text")) { if (t.querySelector("tspan")) continue; if (t.dataset.orig == null) t.dataset.orig = t.textContent; const o = t.dataset.orig; t.textContent = m[o] != null ? m[o] : o; } }
const txtAll = () => { for (const id of ABOUT_IDS) { const el = document.querySelector("#" + id + " svg"); if (el) txtApply(el, id); } };
const ABOUT_IDS = ["about-spatial-a", "about-spatial-b", "about-spatial-c", "about-temporal-a", "about-temporal-b", "about-temporal-c"];
function txtEditorHTML(id) { const el = document.querySelector("#" + id + " svg"); if (!el) return ""; txtApply(el, id); const m = ABOUT_TXT[id] || {}, seen = new Set(), L = [];
  for (const t of el.querySelectorAll("text")) { const o = t.dataset.orig; if (o == null || !o.trim() || seen.has(o)) continue; seen.add(o); L.push(o); }
  return `<div class="card" style="padding:6px 8px;margin:0 0 6px"><div class="row" style="justify-content:space-between;align-items:baseline;gap:6px"><b class="small">Text in this diagram</b><span class="small muted">${Object.keys(m).length} changed · <button type="button" class="btn" data-txtreset="${id}" style="padding:0 6px;font-size:11px">Reset text</button> <button type="button" class="btn" data-txtedit="${id}" style="padding:0 6px;font-size:11px">Done</button></span></div>
    <p class="small muted" style="margin:2px 0 4px">Changes show here and in Copy SVG / Download SVG (and the components). Clear a box to go back to the original.</p>
    <div style="max-height:260px;overflow:auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:3px 8px;align-items:center">${L.map((o) => `<span class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(o)}">${esc(o)}</span><input type="text" class="small" data-txtid="${id}" data-txtorig="${esc(o)}" value="${esc(m[o] != null ? m[o] : o)}" style="width:100%;font-size:12px${m[o] != null ? ";background:var(--accent-soft)" : ""}">`).join("")}</div></div>`; }
const TXT_OPEN = new Set();
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-txtedit]"))) { const id = b.dataset.txtedit, box = document.querySelector(`[data-txtbox="${id}"]`); if (!box) return;
    if (TXT_OPEN.has(id)) { TXT_OPEN.delete(id); box.innerHTML = ""; } else { TXT_OPEN.add(id); box.innerHTML = txtEditorHTML(id); } return; }
  if ((b = t.closest("[data-txtreset]"))) { const id = b.dataset.txtreset; delete ABOUT_TXT[id]; txtSave(); txtAll(); const box = document.querySelector(`[data-txtbox="${id}"]`); if (box) box.innerHTML = txtEditorHTML(id); toastMsg("Original text restored"); } });
document.addEventListener("input", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.txtid) return; const id = t.dataset.txtid, o = t.dataset.txtorig, v = t.value;
  const m = ABOUT_TXT[id] = ABOUT_TXT[id] || {}; if (v === o || v === "") delete m[o]; else m[o] = v; if (!Object.keys(m).length) delete ABOUT_TXT[id]; txtSave();
  const el = document.querySelector("#" + id + " svg"); if (el) txtApply(el, id); t.style.background = m[o] != null ? "var(--accent-soft)" : ""; });
// diagrams drawn again (a new random place, a page visit) take their edited text
new MutationObserver(() => { if (!Object.keys(ABOUT_TXT).length) return; for (const id of ABOUT_IDS) { const el = document.querySelector("#" + id + " svg"); if (el && el.querySelector("text:not([data-orig])")) txtApply(el, id); } }).observe(document.body, { childList: true, subtree: true });
const svgBtns = (id, name) => `<div class="row" style="gap:6px;justify-content:flex-end;margin:0 0 4px"><button class="btn" type="button" data-txtedit="${id}" style="padding:1px 8px;font-size:12px" title="Change the wording of this diagram's text for the page and its SVG copies">Edit text</button><button class="btn" type="button" data-svgcopy="${id}" style="padding:1px 8px;font-size:12px">Copy SVG</button><button class="btn" type="button" data-svgsave="${id}|${name}" style="padding:1px 8px;font-size:12px">Download SVG</button></div>`;
function diagramSVG(id, comp) { const el = document.querySelector("#" + id + " svg"); if (!el) return null; txtApply(el, id); const c = el.cloneNode(true), crop = comp && ((ABOUT_PARTS[id] || []).find((x) => x[0] === comp) || [])[2]; c.querySelectorAll("[data-orig]").forEach((n) => n.removeAttribute("data-orig"));
  if (crop) c.setAttribute("viewBox", crop.join(" ")); const vb = (c.getAttribute("viewBox") || "0 0 600 540").split(/\s+/).map(Number);
  c.setAttribute("xmlns", "http://www.w3.org/2000/svg"); c.setAttribute("width", vb[2]); c.setAttribute("height", vb[3]); c.removeAttribute("style"); c.setAttribute("font-family", FONT);
  let out = c.outerHTML.replace(/^<svg([^>]*)>/, `<svg$1><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#ffffff"/>`);
  const cs = getComputedStyle(document.documentElement); out = out.replace(/var\((--[a-z0-9-]+)\)/gi, (m, v) => (v === "--ink" ? "#1a1a1a" : v === "--muted" ? "#555555" : cs.getPropertyValue(v).trim()) || "#888888");
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + out; }
document.addEventListener("click", async (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-svgcopy]"))) { const [cid, comp] = b.dataset.svgcopy.split("|"), svg = diagramSVG(cid, comp); if (!svg) return; let ok = false; try { await navigator.clipboard.writeText(svg); ok = true; } catch (_) {} toastMsg(ok ? "SVG copied" : "Copy failed: the browser blocked clipboard access"); return; }
  if ((b = t.closest("[data-svgsave]"))) { const [id, name, comp] = b.dataset.svgsave.split("|"), svg = diagramSVG(id, comp); if (!svg) return; const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); a.download = name + ".svg"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } });
// a panel with its own copy / download, and its components (crops of the panel) copyable on their own
const ABOUT_PARTS = { "about-spatial-b": [["map", "New Zealand", [0, 0, 290, 540]], ["provider", "Service area", [290, 24, 232, 352]], ["suburb", "Suburb", [520, 24, 240, 252]], ["household", "Household", [520, 276, 240, 240]]],
  "about-temporal-b": [["calendar", "Calendar periods", [0, 0, 760, 200]], ["flow", "Recurring categories", [0, 186, 760, 414]]] };
const compBtns = (id, name) => (ABOUT_PARTS[id] || []).length ? `<div class="row small" style="gap:4px;flex-wrap:wrap;margin-top:4px"><span class="muted">Components:</span>${ABOUT_PARTS[id].map(([k, l]) => `<span class="tag">${esc(l)} <button class="btn" type="button" data-svgcopy="${id}|${k}" style="padding:0 5px;font-size:11px">Copy</button><button class="btn" type="button" data-svgsave="${id}|${name}-${k}|${k}" style="padding:0 5px;font-size:11px">SVG</button></span>`).join("")}</div>` : "";
const codeBtns = (id, name) => CODE_CHEVRONS[id] ? `<div class="row small" style="gap:6px;align-items:center;margin-top:4px"><span class="muted">Codes only:</span><span data-codeprev="${id}">${CODE_CHEVRONS[id]()}</span><button class="btn" type="button" data-codecopy="${id}" style="padding:0 6px;font-size:11px">Copy</button><button class="btn" type="button" data-codesave="${id}|${name}-codes" style="padding:0 6px;font-size:11px">SVG</button>
    <span class="muted" style="margin-left:8px">Vertical:</span><span data-codeprevv="${id}" style="display:inline-block;vertical-align:middle">${CODE_CHEVRONS_V[id]()}</span><label class="muted">font <input type="number" data-codefs min="6" max="40" step="0.5" value="${CHEV_FS.v}" style="width:52px"> px</label><button class="btn" type="button" data-codecopy="${id}|v" style="padding:0 6px;font-size:11px">Copy</button><button class="btn" type="button" data-codesave="${id}|${name}-codes-vertical|v" style="padding:0 6px;font-size:11px">SVG</button></div>` : "";
const panel = (id, name, tag, svg) => `<div style="flex:1 1 420px;min-width:0"><div class="row" style="justify-content:space-between;align-items:center"><b>(${tag})</b>${svgBtns(id, name)}</div><div data-txtbox="${id}"></div><div class="card" id="${id}" style="padding:6px">${svg}</div>${compBtns(id, name)}${codeBtns(id, name)}</div>`;
document.addEventListener("click", async (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-codecopy]"))) { let ok = false; const [cid, cv] = b.dataset.codecopy.split("|"); try { await navigator.clipboard.writeText((cv ? CODE_CHEVRONS_V : CODE_CHEVRONS)[cid]()); ok = true; } catch (_) {} toastMsg(ok ? "SVG copied (codes only)" : "Copy failed: the browser blocked clipboard access"); return; }
  if ((b = t.closest("[data-codesave]"))) { const [id, name, cv] = b.dataset.codesave.split("|"), a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([(cv ? CODE_CHEVRONS_V : CODE_CHEVRONS)[id]()], { type: "image/svg+xml" })); a.download = name + ".svg"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } });

document.addEventListener("input", (e) => { const t = e.target; if (!t || !t.dataset || t.dataset.codefs === undefined || !(+t.value >= 6)) return; CHEV_FS.v = +t.value; try { store.set("chev-fs", String(CHEV_FS.v)); } catch (_) {}
  document.querySelectorAll("[data-codefs]").forEach((i) => { if (i !== t) i.value = t.value; }); document.querySelectorAll("[data-codeprevv]").forEach((el) => { el.innerHTML = CODE_CHEVRONS_V[el.dataset.codeprevv](); }); });

// ---- data in the database: every variable, by source. Suburb columns come from the Context tab's catalogue (CX_COLS), meter fields
// from the Smart meters table (MD_COLS), sources from the map's source list (SRC), so the list follows the code; census measures
// are listed once with their years. Each group names the spatial level (S code) its values are held at.
// a census measure's meaning: the first sentence of the map's description (the sharing-out method is said once, for the group)
const CENSUS_INFO = { hh_size_mean: "hh_size", income_median: "income", pct_owner_all: "owner", bedrooms_mean_all: "bedrooms", pct_separate: "separate" };
const censusWhat = (id) => { const f = id.replace(/^c\d{4}_/, ""), t = typeof INFO === "object" && INFO[CENSUS_INFO[f]];
  return t ? t.split(" Why it matters: ")[0].split(/(?<=\.) /)[0] : f === "pct_joined" ? "Share of households living in a joined dwelling (unit, townhouse or apartment)." : ""; };
const DATA_CITE = "Council and water provider documents (bibliography, Zenodo)";
function dataGroups() { const cx = typeof CX_COLS === "object" ? CX_COLS : [], md = typeof MD_COLS === "object" ? MD_COLS : [];
  const fromCx = (g) => { const seen = new Map();
    for (const c of cx.filter((x) => x.group === g)) { const key = c.group === "census" ? c.short : c.id;
      if (seen.has(key)) { seen.get(key).years.push(c.sub); continue; }
      seen.set(key, { name: c.group === "census" ? c.short : c.label, sub: c.sub, kind: c.kind, calc: c.group === "census" ? censusWhat(c.id) : c.calc, src: c.src, years: c.group === "census" ? [c.sub] : null }); }
    return [...seen.values()].map((r) => ({ ...r, name: r.years ? `${r.name} (${r.years.join(", ")})` : r.name, sub: r.years ? "Census" : r.sub })); };
  const mdLab = (keys) => keys.map((k) => (md.find((m) => m[0] === k) || [k, k])[1]).join(", ");
  return [
    { title: "Census (Stats NZ)", level: ["S3", "suburb, shared out from SA2 by residential sections"], note: "Each census value is a Stats NZ figure for an SA2 (statistical area 2). Every residential section takes the value of the SA2 it lies in, and the suburb gets the mean over its sections.", rows: fromCx("census") },
    { title: "Climate (Open-Meteo, ERA5 reanalysis)", level: ["S3", "suburb, from its ~9 km climate grid cell (cells are shared)"], rows: [...fromCx("climate"),
      { name: "Monthly rain, ET₀, mean and maximum temperature", sub: "Time series", kind: "series", calc: "Each month 2008–2025 for every climate grid cell; the annual and seasonal values above are made from these. Charted per suburb in Context.", src: ["openmeteo"] },
      { name: "Daily rain, ET₀ and maximum temperature", sub: "Time series", kind: "series", calc: "Each day from July 2024 for every climate grid cell.", src: ["openmeteo"] }] },
    { title: "LINZ parcels, titles and buildings", level: ["S3", "suburb, from its S4 residential sections"], rows: fromCx("linz") },
    { title: "Aerial imagery (pools and gardens)", level: ["S3", "suburb, from its S4 residential sections"], rows: [...fromCx("imagery"),
      { name: "Pool and garden points", sub: "Map items", kind: "points", calc: "Each detected pool (position, area, model score) and vegetated section (position, vegetation) as a point; shown on the map, labelled by users to tune detection.", src: ["imagery"] }] },
    { title: "Water charges 2026/27", level: ["S2", "provider, per territory it serves"], rows: [
      { name: "Charging type and class", sub: "Tariff", kind: "category", calc: "The provider's own description, and a fixed class: fixed, volumetric, value-based or a combination.", src: [DATA_CITE] },
      { name: "Fixed charge (NZD per year)", sub: "Tariff", kind: "value", calc: "The annual fixed water charge for a residential connection.", src: [DATA_CITE] },
      { name: "Volumetric charge (NZD per m³)", sub: "Tariff", kind: "value", calc: "The price per cubic metre for metered water, where charged.", src: [DATA_CITE] },
      { name: "Threshold (litres per day)", sub: "Tariff", kind: "value", calc: "An allowance or block threshold, with its rule and meaning (for example, use above it is charged).", src: [DATA_CITE] },
      { name: "Valid from, estimated date, source link", sub: "Provenance", kind: "text", calc: "When the charge applies, whether the date is estimated, and the document it was taken from; edits keep their history.", src: [DATA_CITE] }] },
    { title: "Smart water meter deployments", level: ["S2", "provider, by scheme and phase"], rows: [
      { name: mdLab(["scheme", "phase", "segment", "year_start", "year_end"]), sub: "Programme", kind: "text", calc: "Each deployment's scheme, phase, customer segment and years.", src: [DATA_CITE] },
      { name: mdLab(["connections_total", "meters_installed", "meters_planned", "coverage_pct"]), sub: "Scale", kind: "count", calc: "Connections served and meters installed or planned, with the share covered.", src: [DATA_CITE] },
      { name: mdLab(["read_method", "network", "operator", "meter_type", "meter_vendor_model", "integrator_installer", "platform"]), sub: "Technology", kind: "text", calc: "How meters are read and by whom: network, meter type and model, installer and data platform.", src: [DATA_CITE] },
      { name: mdLab(["read_interval_min", "transmit_interval_h"]), sub: "Data", kind: "value", calc: "How often a meter logs a reading and sends its data: this sets the shortest usable time-of-day slot (T4).", src: [DATA_CITE] },
      { name: mdLab(["capex_total_nzd", "capex_per_meter_nzd", "opex_per_meter_yr_nzd"]), sub: "Cost", kind: "value", calc: "Capital cost in total and per meter, and running cost per meter per year (NZD).", src: [DATA_CITE] },
      { name: mdLab(["charging", "purpose"]), sub: "Use", kind: "text", calc: "Whether meters are used for charging, and the purpose the provider states.", src: [DATA_CITE] }] },
    { title: "Boundaries", level: ["S1–S3", "region, territory and suburb outlines"], rows: [
      { name: "Suburbs and localities", sub: "S3", kind: "polygon", calc: "Each suburb's outline and land area: the unit every suburb column is held at.", src: ["linz_suburbs"] },
      { name: "Statistical Area 2 (2023)", sub: "Census unit", kind: "polygon", calc: "The census areas that census values are shared out from.", src: ["sa2"] },
      { name: "Territorial authorities (2023) and regional councils (2025)", sub: "S2 / S1", kind: "polygon", calc: "District and city councils, with the water providers serving each; regional councils for the island and region view.", src: ["Stats NZ Datafinder (CC BY 4.0)"] }] }]; }
const dataSrc = (src) => src.map((k) => (typeof SRC === "object" && SRC[k] ? srcLink(k) : esc(k))).join("; ");
function dataTypesHTML() { const gs = dataGroups(), n = gs.reduce((t, g) => t + g.rows.length, 0);
  return `<h2 id="about-data">Data in the database</h2>
  <p class="small muted">${n} kinds of data in ${gs.length} groups. Suburb values (S3) can be explored and charted in Context and downloaded from Export; water charges and smart meters are held per provider (S2).</p>
  ${gs.map((g) => `<details class="card" style="padding:6px 10px;margin:6px 0" ${g.title.startsWith("Climate") ? "open" : ""}><summary><b>${esc(g.title)}</b> <span class="small muted">${g.rows.length} · held at</span> ${chip0(g.level[0])} <span class="small muted">${esc(g.level[1])}</span></summary>
    ${g.note ? `<p class="small" style="margin:6px 0 0">${esc(g.note)}</p>` : ""}<div style="overflow-x:auto"><table class="small" style="margin-top:6px;width:100%;min-width:640px;table-layout:fixed"><colgroup><col style="width:24%"><col style="width:7%"><col style="width:46%"><col style="width:23%"></colgroup><thead><tr><th class="l">Data</th><th class="l">Kind</th><th class="l">What it is / how it is made</th><th class="l">Source</th></tr></thead><tbody>
    ${g.rows.map((r) => `<tr><td class="l" style="white-space:normal;vertical-align:top"><b>${esc(r.name)}</b>${r.sub && r.sub !== "Census" ? `<br><span class="muted">${esc(r.sub)}</span>` : ""}</td><td class="l" style="vertical-align:top">${esc(r.kind)}</td><td class="l" style="white-space:normal;vertical-align:top">${esc(r.calc)}</td><td class="l" style="white-space:normal;vertical-align:top">${dataSrc(r.src)}</td></tr>`).join("")}
    </tbody></table></div></details>`).join("")}`; }
// a small level badge in the page's text (not an SVG): the level's colours
const chip0 = (code) => { const c = SP["s" + String(code).match(/\d/)] || SP.s3; const dark = lum(c[0]) < lum(c[1]), fill = dark ? c[0] : c[1];
  return `<span style="display:inline-block;padding:0 5px;border-radius:4px;font-size:11px;font-weight:700;background:${fill};color:${onCol(fill)};border:1px solid ${dark ? c[1] : c[0]}">${esc(code)}</span>`; };

// ---- the household count: titles on built residential sections, against the other counts of homes, and a check against the
// connections providers state in their meter documents (docs/SPEC.md section 122)
const HHC_MEASURES = [
  ["Titles on built residential sections", "LINZ NZ Property Titles, Primary Parcels and Building Outlines", "A title on a residential section with at least 40 m² of building (each section counts at least once).",
    "Closest to household meter connections: keeps empty and holiday homes, leaves out vacant lots. A block of flats on one title counts once; units that share one meter count once each.", "Loaded: the household count (all titles until a region is published again)."],
  ["Occupied private dwellings", "Stats NZ Census (CEN23_HOU_020), per SA2; 2013, 2018, 2023", "A private home with people usually living in it at the census; each holds one household.",
    "Leaves out empty homes, holiday homes and other homes nobody usually lives in, and homes built since the census. Counts are randomly rounded (base 3) by Stats NZ.", "Loaded: shared out to suburbs by titles."],
  ["All residential titles", "LINZ NZ Property Titles", "A legal record of ownership: freehold, unit title or cross-lease, on a residential parcel.",
    "Also counts vacant sections, which have no home to connect.", "Loaded."],
  ["Residential sections", "LINZ NZ Primary Parcels", "A surveyed lot with a residential title.",
    "One per lot: a block of flats or a cross-leased pair is one section, so it undercounts homes where housing is dense.", "Loaded: the weight that shares census means and shares out to suburbs."],
  ["Addresses", "LINZ NZ Addresses", "An official address point: a house, a unit with its own number, or a non-residential site.",
    "Counts any addressed site: shops, businesses and empty lots as well as homes; units without their own number are missed.", "Not loaded in this database: described for comparison."]];
const hhFmt = (v) => Math.round(v).toLocaleString("en-NZ"), hhR2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
// loaded suburbs' totals, all from the same suburbs (those with the household count from built titles)
function hhTotals() { const t = { n: 0, hh: 0, cen: 0, ncen: 0, ti: 0, se: 0, bySrc: {} };
  for (const g of Object.values((typeof D === "object" && D && D.regions) || {})) for (const s of g.suburbs || []) {
    if (s.hh_count_src !== "built titles") continue; t.n++; t.hh += +s.hh_count_proxy || 0; t.ti += +s.titles || 0; t.se += +s.sections || 0;
    const c = s.census || {}, y = Object.keys(c).filter((k) => c[k].households != null).sort().pop(); if (y) { t.cen += +c[y].households; t.ncen++; } }
  return t; }
// providers' stated connections (smart meter documents) against the loaded household count of their territories
function hhCheckRows() { const md = (typeof MD === "object" && MD.rows) || [], provs = (typeof BATCH === "object" && BATCH.providers) || [], regs = Object.values((typeof D === "object" && D && D.regions) || {});
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), out = [];
  for (const p of provs) { const names = [p.name, ...(p.aliases || [])].map(norm).filter(Boolean);
    const conn = Math.max(0, ...md.filter((r) => names.includes(norm(r.provider)) && +r.connections_total > 0 && !/non.?resid|commercial/i.test(r.segment || "")).map((r) => +r.connections_total)); if (!conn) continue;
    const mine = regs.filter((g) => g.provider === p.prvdr); if (!mine.length) continue;
    let hh = 0, ti = 0, built = true; for (const g of mine) for (const s of g.suburbs || []) { hh += +s.hh_count_proxy || 0; ti += +s.titles || 0; if (s.hh_count_src !== "built titles") built = false; }
    const tas = new Set(mine.map((g) => g.ta)), all = String(p.territories || "").split(";").map((x) => x.trim()).filter(Boolean).length;
    out.push({ name: p.name, conn, hh, ti, built, cover: `${tas.size} of ${all || "?"}` }); }
  return out; }
function householdHTML() { const t = hhTotals(), chk = hhCheckRows();
  const live = t.n ? `<p class="small">In the ${hhFmt(t.n)} loaded suburbs with the count: <b>${hhFmt(t.hh)}</b> titles on built sections, against ${hhFmt(t.ti)} titles in all (${hhR2(t.hh / t.ti)} of them built on) and ${hhFmt(t.se)} residential sections${t.ncen ? `; ${hhFmt(t.cen)} occupied private dwellings at the latest census (in ${hhFmt(t.ncen)} of these suburbs)` : ""}.</p>`
    : `<p class="small muted">Totals and the check below show here for regions that are loaded: load regions from the Overview (or Context), then come back.</p>`;
  const check = chk.length ? `<p class="small" style="margin-bottom:2px"><b>Check against providers' stated connections</b> (smart meter documents; residential where the document separates it):</p>
    <div style="overflow-x:auto"><table class="small"><thead><tr><th class="l">Provider</th><th>Stated connections</th><th>Household count, loaded</th><th>Ratio</th><th>All titles</th><th class="l">Territories loaded</th></tr></thead><tbody>
    ${chk.map((r) => `<tr><td class="l">${esc(r.name)}</td><td>${hhFmt(r.conn)}</td><td>${hhFmt(r.hh)}${r.built ? "" : " *"}</td><td>${hhR2(r.hh / r.conn)}</td><td>${hhFmt(r.ti)}</td><td class="l">${esc(r.cover)}</td></tr>`).join("")}
    </tbody></table></div><p class="small muted">A ratio below 1 is expected where not all of a provider's territories, or not all of a territory, are loaded. * some suburbs still use all titles (region not yet published again).</p>`
    : (t.n ? `<p class="small muted">No loaded region belongs to a provider whose smart meter documents state its connections.</p>` : "");
  return `<h2 id="about-households">Household count: titles on built residential sections</h2>
  <p class="small">The household count is meant to be as close as the loaded sources allow to <b>residential household water meter connections</b>. A connection serves a property with a home on it, whether anyone lives there or not. So the count is the LINZ titles on residential sections that have at least 40 m² of building outline (a lone shed or a sliver of a neighbour's roof is not a home), each section counting at least once. It leaves out vacant lots, which all titles count, and keeps empty and holiday homes, which the census count of occupied dwellings leaves out. Units with their own title count once each. It is <code>M_SUBURB_HH_COUNT</code> in exports and the household weight in Context.</p>
  <div id="about-hh-live">${live}${check}</div>
  <div style="overflow-x:auto"><table class="small" style="width:100%;min-width:640px;table-layout:fixed"><colgroup><col style="width:15%"><col style="width:17%"><col style="width:22%"><col style="width:28%"><col style="width:18%"></colgroup>
  <thead><tr><th class="l">Measure</th><th class="l">Source</th><th class="l">One unit is</th><th class="l">Against meter connections</th><th class="l">In this database</th></tr></thead><tbody>
  ${HHC_MEASURES.map(([m, src, unit, diff, here], i) => `<tr><td class="l" style="white-space:normal;vertical-align:top">${i === 0 ? "<b>" + esc(m) + "</b>" : esc(m)}</td>${[src, unit, diff, here].map((x) => `<td class="l" style="white-space:normal;vertical-align:top">${esc(x)}</td>`).join("")}</tr>`).join("")}
  </tbody></table></div>`; }
const hhRefresh = () => { const el = document.getElementById("about-households"); if (el && stage === "about") { const w = document.createElement("div"); w.innerHTML = householdHTML(); const live = w.querySelector("#about-hh-live"), cur = document.getElementById("about-hh-live"); if (live && cur) cur.innerHTML = live.innerHTML; } };

V.about = () => `<h1>About</h1>
  <p class="lead">LINZ, Stats NZ and climate data from OpenMeteo compiled in a database for research. The following were also compiled and integrated: residential water charges 2026/27 for each council or water provider; and smart water meter deployment documents.</p>
  <div class="card small" style="border-left:4px solid var(--warn,#c99700)"><b>Vibecoded using Claude Opus 5.5.</b> This tool has been developed with minimal validation and is more a form of guidance than a source of truth. Reference with caution.</div>
  <h2>Spatial segmentation</h2>
  <p class="small muted">(a) Each level sits inside the one above. City, district, household and end use follow Di Mauro et al. (2021); national and island are added levels. A suburb is a statistical area and may coincide with a district metered area (a hydraulic unit). (b) New Zealand's territories (district and city councils); one water provider's service area, zoomed to one suburb, one household and its end uses (Mazzoni et al. 2023). A provider can serve several councils: when one does, it is shown (chosen at random each visit), with its councils numbered and their boundaries dashed inside the service area's gold outline; otherwise a random provider.</p>
  <div class="row" style="gap:12px;align-items:flex-start;flex-wrap:wrap">${panel("about-spatial-a", "nz-spatial-segmentation-a", "a", spatialA())}${panel("about-spatial-b", "nz-spatial-segmentation-b", "b", spatialB())}</div>
  <div style="margin-top:8px">${panel("about-spatial-c", "nz-spatial-levels-chevrons", "compact", spatialChevrons())}</div>${segTable(SEG_ROWS.S, SP.s2[0])}
  <h2>Temporal segmentation</h2>
  <p class="small muted">(a) The recurring categories are crossed: every season contains every weekday and every time of day; only weekday within day group is nested (Xenochristou et al. 2020). Time-of-day slots (T4) fall into slot groups: ${esc(SLOT_GROUPS_TEXT)}. (b) Calendar periods (dated) are a separate kind of unit from the recurring categories, shown as a flow from the record to one weekday's slots.</p>
  <div class="row" style="gap:12px;align-items:flex-start;flex-wrap:wrap">${panel("about-temporal-a", "nz-temporal-segmentation-a", "a", temporalA())}${panel("about-temporal-b", "nz-temporal-segmentation-b", "b", temporalB())}</div>
  <div style="margin-top:8px">${panel("about-temporal-c", "nz-temporal-segments-chevrons", "compact", temporalChevrons())}</div>${segTable(SEG_ROWS.T, TP.t2[0])}
  ${householdHTML()}
  ${dataTypesHTML()}
  <h2>How to cite</h2>
  <p class="small">Hammond, R. (2026). <i>Explore NZ Suburb Water: source bibliography for New Zealand suburb-level water-demand variables</i> [Data set]. Zenodo. <a href="https://doi.org/10.5281/zenodo.24856529" target="_blank" rel="noopener">https://doi.org/10.5281/zenodo.24856529</a>. Every source used: <a href="https://water-rha-nz.github.io/explore-nz-suburb-water/citations.bib" target="_blank" rel="noopener">citations.bib</a>.</p>
  <p class="small muted">Code: Apache-2.0. Data, exports and labels: CC BY 4.0. LINZ, Stats NZ and Open-Meteo data under CC BY 4.0.</p>
  <p><button class="btn primary" type="button" data-stage-go="region">Go to the Overview →</button></p>`;
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-stage-go]"); if (!b) return; stage = b.dataset.stageGo; store.set("stage", stage); render(); scrollTo(0, 0); });
// the territory outlines (a real place) and provider names load once, after sign-in; panel (b) redraws with them
async function aboutTas() { if (typeof user === "undefined" || !user || typeof BATCH !== "object") return;
  let redraw = false;
  try { if (!BATCH.tas) { BATCH.tas = await q(sb.rpc("ta_outlines", { p_tol: 200 })); redraw = true; } } catch (_) {}
  try { if (!(BATCH.providers || []).length) { BATCH.providers = await q(sb.from("providers").select("prvdr,legacy_prvdr,name,aliases,territories").order("prvdr")); redraw = true; } } catch (_) {}   // names: service-area heading, household check
  try { if (typeof MD === "object" && !MD.rows) await mdLoad(); } catch (_) {}   // stated connections, for the household check
  hhRefresh();
  const el = $("#about-spatial-b"); if (redraw && el && stage === "about") el.innerHTML = spatialB(); }
{ const f = V.about; V.about = (...a) => { setTimeout(aboutTas, 0); return f(...a); }; }
