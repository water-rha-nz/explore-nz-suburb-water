// ---------------------------------------------------------------- About (before Overview): what this is, how to cite it, and the
// two segmentation schemes it serves, each as an annotated diagram. Spatial (S codes): the navy / blue / gold scheme of the
// nested-levels slide, on a real New Zealand outline with a randomly chosen territory zoomed down to one household's end uses.
// Temporal (T codes): a complementary warm scheme (aubergine, wine, coral, amber; teal accent) with the calendar, seasons, day
// groups, weekdays and time-of-day slots as a flow. The About stage is unnumbered: Overview stays stage 1.
"use strict";
STAGES.unshift(["about", "About"]);
{ const f = renderHeader; renderHeader = function (...a) { f(...a);
    document.querySelectorAll("#stages [data-stage]").forEach((b, i) => { const n = b.querySelector(".n"); if (n) n.textContent = b.dataset.stage === "about" ? "i" : String(i);
      if (b.dataset.stage === "about") { const m = b.querySelector(".flow-mark"); if (m) m.remove(); b.title = "About this tool"; b.style.opacity = ""; } }); }; }

const SP = { s0: ["#1b1b1f", "#f2b705", "#ffffff"], sr: ["#13213d", "#f2b705", "#ffffff"], s1: ["#183d68", "#f2b705", "#ffffff"],
  s2: ["#3f7fcc", "#183d68", "#ffffff"], s3: ["#a7cbee", "#3f7fcc", "#0f2440"], se: ["#ffd84a", "#c99700", "#3a2a00"] };
const SU_RAMP = ["#e3eefa", "#a7cbee", "#5f9bd8", "#2c64a5"];
const TP = { t0: ["#2a0f22", "#2ec4b6", "#ffffff"], t1: ["#5b1a3b", "#2ec4b6", "#ffffff"], t2: ["#9d2f4b", "#2ec4b6", "#ffffff"],
  t3: ["#d8574a", "#7a1f32", "#ffffff"], t4: ["#f4a261", "#b5651d", "#3a1c06"] };
const SEASONS = [["Summer", "#f4a261", [11, 0, 1]], ["Autumn", "#d8574a", [2, 3, 4]], ["Winter", "#6d2e5b", [5, 6, 7]], ["Spring", "#e9c46a", [8, 9, 10]]];
const WEEKDAY_C = "#9d2f4b", WEEKEND_C = "#2ec4b6";
const f1 = (v) => +(+v).toFixed(1);
const chip = (x, y, code, col, size) => { const s = size || 13, w = s * 0.62 * code.length + s * 0.9;
  return `<rect x="${f1(x)}" y="${f1(y - s * 0.95)}" width="${f1(w)}" height="${f1(s * 1.35)}" rx="${f1(s * 0.3)}" fill="${col[0]}" stroke="${col[1]}" stroke-width="1.5"/><text x="${f1(x + w / 2)}" y="${f1(y)}" text-anchor="middle" font-size="${s}" font-weight="700" fill="${col[2]}">${code}</text>`; };
// a seeded random, so a page shows one place until reloaded (a new place each visit)
let ABOUT_SEED = Math.floor(Math.random() * 1e9);
const rnd = (() => { let s = ABOUT_SEED; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; })();
const inPoly = (pts, x, y) => { let ins = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; };

// the page's CSS styles svg text (fill, size): presentation attributes on <text> move into style so they apply
const inlineText = (svg) => svg.replace(/<text\b([^>]*)>/g, (m, a) => { let st = ""; a = a.replace(/\s(fill|font-size|font-weight|font-style|font-family|fill-opacity)="([^"]*)"/g, (x, k, v) => { st += `${k}:${k === "font-size" ? v + "px" : v};`; return ""; });
  return `<text${a}${st ? ` style="${st}"` : ""}>`; });
// ---- the spatial diagram
function nzRegions() { const R = ((typeof STATIC === "object" && STATIC.nz_regions) || (D && D.nz_regions) || {}), q = R.q || 1000;
  return (R.regions || []).map((g) => ({ code: g.c, name: g.n, rings: (g.r || []).map((r) => { const out = []; let x = 0, y = 0;
    for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; out.push([x / q, y / q]); } return out; }).filter((r) => r.length > 2 && r[0][0] > 160) })).filter((g) => g.rings.length); }
const NORTH = new Set(["01", "02", "03", "04", "05", "06", "07", "08", "09"]);
function spatialSVG() {
  const W = 1200, H = 600; let h = "";
  // the nested levels (Euler): each level inside the one above, coded
  const L = [["S0", "National", "the whole fleet", SP.s0], ["SR", "Region / Island", "North or South Island: its providers rolled up", SP.sr], ["S1", "Water service area / Provider", "one provider", SP.s1],
    ["S2", "District metered area / Suburb", "one suburb", SP.s2], ["S3", "Water meter / Household", "one meter (household)", SP.s3], ["SE", "End-use activity / Fixture", "a CNZ event within a meter", SP.se]];
  const EY = [40, 104, 168, 232, 300, 420];
  L.forEach(([code, name, desc, c], i) => { const x = 20 + i * 18, y = EY[i], w = 450 - i * 36, hh = 560 - y;
    h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="14" fill="${c[0]}" stroke="${c[1]}" stroke-width="3"/>`
      + chip(x + 12, y + 26, code, [c[1], c[0], c[0]], 14)
      + `<text x="${x + 58}" y="${y + 27}" font-size="${f1(Math.min(19, (w - 72) / (0.6 * name.length)))}" font-weight="700" fill="${c[2]}"${i === 5 ? ' font-style="italic"' : ""}>${esc(name)}</text>`
      + `<text x="${x + 58}" y="${y + 47}" font-size="12" fill="${c[2]}" fill-opacity=".8">${esc(desc)}</text>`; });
  // SU: use bands cut across the households (Q1–Q4)
  { const x = 100, y = 378, w = 290; h += `<text x="${x}" y="${y - 6}" font-size="11.5" font-weight="700" fill="${SP.s3[2]}">SU · use band: households grouped by use (Q1–Q4)</text>`;
    SU_RAMP.forEach((c, i) => { h += `<rect x="${x + i * (w / 4)}" y="${y}" width="${w / 4 - 4}" height="18" rx="4" fill="${c}" stroke="${SP.s2[0]}" stroke-width="1"/><text x="${x + i * (w / 4) + (w / 4 - 4) / 2}" y="${y + 13}" text-anchor="middle" font-size="11" font-weight="700" fill="${i > 1 ? "#fff" : "#0f2440"}">Q${i + 1}</text>`; }); }
  // New Zealand: the islands (SR), the chosen place's region shaded, the chosen provider's area (S1) highlighted
  const regs = nzRegions(); const B = [166.3, -47.4, 178.7, -34.3], mx = 500, my = 52, mh = 330, k = mh / (B[3] - B[1]), cosl = Math.cos(41 * Math.PI / 180), mw = (B[2] - B[0]) * cosl * k;
  const P = ([lon, lat]) => [f1(mx + (lon - B[0]) * cosl * k), f1(my + (B[3] - lat) * k)], ring = (r) => "M" + r.map((p) => P(p).join(",")).join("L") + "Z";
  const tas = (typeof BATCH === "object" && BATCH.tas) || [], picks = tas.filter((t) => t.geom && t.geom.coordinates && t.rc && t.code !== "067");
  const ta = picks.length ? picks[Math.floor(rnd() * picks.length)] : null;
  const reg = ta ? regs.find((r) => r.name === ta.rc) : regs.length ? regs[Math.floor(rnd() * regs.length)] : null, north = reg ? NORTH.has(reg.code) : true;
  h += `<text x="${mx}" y="${my - 18}" font-size="13" font-weight="700" fill="var(--ink)">New Zealand</text>`;
  for (const r of regs) { const isl = NORTH.has(r.code) === north, me = reg && r.code === reg.code;
    h += `<path d="${r.rings.map(ring).join("")}" fill="${me ? SP.s2[0] : isl ? "#c9d6e6" : "#e2e5ea"}" fill-opacity="${me ? 0.55 : 1}" stroke="#ffffff" stroke-width=".6"/>`; }
  { const isl = regs.filter((r) => NORTH.has(r.code) === north).flatMap((r) => r.rings).flat().map(P), xs = isl.map((p) => p[0]), ys = isl.map((p) => p[1]);
    if (xs.length) { const bx = [Math.min(...xs) - 6, Math.min(...ys) - 6, Math.max(...xs) + 6, Math.max(...ys) + 6];
      h += `<rect x="${bx[0]}" y="${bx[1]}" width="${f1(bx[2] - bx[0])}" height="${f1(bx[3] - bx[1])}" rx="10" fill="none" stroke="${SP.sr[1]}" stroke-width="2" stroke-dasharray="6 4"/>` + chip(bx[0], bx[1] - 6, "SR", SP.sr, 12)
        + `<text x="${bx[0] + 36}" y="${bx[1] - 8}" font-size="11.5" fill="var(--ink)">${north ? "North" : "South"} Island</text>`; } }
  h += chip(mx, my + mh + 26, "S0", SP.s0, 12) + `<text x="${mx + 34}" y="${my + mh + 24}" font-size="11.5" fill="var(--ink)">national: every provider in the database</text>`;
  // inset A: the provider's area (a territory), divided into illustrative suburbs, one highlighted (S2)
  const A = [740, 52, 200, 200], Bx = [975, 52, 200, 200], Cx = [975, 330, 200, 200];
  let poly = null, label = "";
  if (ta) { const mp = ta.geom.coordinates, big = mp.map((p) => p[0]).sort((a, b) => b.length - a.length)[0]; poly = big; label = ta.name; }
  else if (reg) { const big = reg.rings.slice().sort((a, b) => b.length - a.length)[0]; poly = big.map(([lon, lat]) => [lon * cosl * 111, lat * 111]); label = reg.name; }
  let hiCell = null;
  if (poly) { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.min((A[2] - 20) / (x1 - x0), (A[3] - 20) / (y1 - y0));
    const T = ([x, y]) => [f1(A[0] + 10 + (x - x0) * s + ((A[2] - 20) - (x1 - x0) * s) / 2), f1(A[1] + 10 + (y1 - y) * s + ((A[3] - 20) - (y1 - y0) * s) / 2)];
    const pp = poly.map(T), d = "M" + pp.map((p) => p.join(",")).join("L") + "Z";
    h += `<defs><clipPath id="ab-clip"><path d="${d}"/></clipPath></defs><rect x="${A[0]}" y="${A[1]}" width="${A[2]}" height="${A[3]}" rx="10" fill="#f4f7fb" stroke="${SP.s1[0]}" stroke-width="1.5"/>`;
    // a jittered grid as suburbs (clipped to the area); the highlighted one is a cell whose centre is inside the area
    const N = 7, gx = (A[2] - 20) / N, G = [];
    for (let i = 0; i <= N; i++) { G[i] = []; for (let j = 0; j <= N; j++) G[i][j] = [A[0] + 10 + i * gx + (i > 0 && i < N ? (rnd() - 0.5) * gx * 0.55 : 0), A[1] + 10 + j * gx + (j > 0 && j < N ? (rnd() - 0.5) * gx * 0.55 : 0)]; }
    let cells = "", cands = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]], cx = q.reduce((t, p) => t + p[0], 0) / 4, cy = q.reduce((t, p) => t + p[1], 0) / 4;
      cells += `<path d="M${q.map((p) => p.map(f1).join(",")).join("L")}Z" fill="${SP.s1[0]}" fill-opacity="${0.55 + 0.3 * ((i * 3 + j * 5) % 4) / 3}" stroke="#ffffff" stroke-width="1"/>`;
      if (inPoly(pp, cx, cy) && q.every((p) => inPoly(pp, p[0], p[1]))) cands.push(q); }
    hiCell = cands.length ? cands[Math.floor(cands.length / 2)] : null;
    h += `<g clip-path="url(#ab-clip)">${cells}${hiCell ? `<path d="M${hiCell.map((p) => p.map(f1).join(",")).join("L")}Z" fill="${SP.s2[0]}" stroke="${SP.se[0]}" stroke-width="2.5"/>` : ""}</g><path d="${d}" fill="none" stroke="${SP.s1[1]}" stroke-width="2"/>`;
    // zoom lines from the region on the map to the inset
    const rr = reg ? reg.rings.flat().map(P) : []; if (rr.length) { const rx = Math.max(...rr.map((p) => p[0])), ry0 = Math.min(...rr.map((p) => p[1])), ry1 = Math.max(...rr.map((p) => p[1]));
      h += `<path d="M${rx},${ry0}L${A[0]},${A[1]}M${rx},${ry1}L${A[0]},${A[1] + A[3]}" stroke="${SP.s1[1]}" stroke-width="1.2" stroke-dasharray="4 4" fill="none"/>`; } }
  h += chip(A[0], A[1] - 8, "S1", SP.s1, 12) + `<text x="${A[0] + 32}" y="${A[1] - 10}" font-size="11.5" fill="var(--ink)">${esc(String(label || "a provider").replace(/ (District|Region|City)$/, "").slice(0, 22))}: service area</text>`
    + `<text x="${A[0]}" y="${A[1] + A[3] + 16}" font-size="10.5" fill="var(--muted)">suburbs drawn illustratively</text>`;
  // inset B: one suburb: streets, parcels coloured by use band (SU), a meter at each household (S3)
  h += `<rect x="${Bx[0]}" y="${Bx[1]}" width="${Bx[2]}" height="${Bx[3]}" rx="10" fill="#eef4fb" stroke="${SP.s2[0]}" stroke-width="1.5"/>`;
  let hiParcel = null; { const rows = 5, cols = 6, pw = (Bx[2] - 24) / cols, ph = (Bx[3] - 24 - 10) / rows;   // two rows, a street, three rows
    for (let r = 0; r < rows; r++) { const y = Bx[1] + 12 + r * ph + (r >= 2 ? 10 : 0);
      for (let c = 0; c < cols; c++) { const x = Bx[0] + 12 + c * pw, band = Math.floor(rnd() * 4), yy = y, me = r === 3 && c === 2;
        h += `<rect x="${f1(x + 1)}" y="${f1(yy + 1)}" width="${f1(pw - 2)}" height="${f1(ph - 2)}" fill="${SU_RAMP[band]}" stroke="${me ? SP.se[1] : "#ffffff"}" stroke-width="${me ? 2.5 : 1}"/>`
          + `<rect x="${f1(x + pw * 0.28)}" y="${f1(yy + ph * 0.22)}" width="${f1(pw * 0.44)}" height="${f1(ph * 0.42)}" fill="#ffffff" fill-opacity=".85" stroke="${SP.s2[0]}" stroke-width=".6"/>`
          + `<circle cx="${f1(x + pw / 2)}" cy="${f1(yy + ph - 5)}" r="2.6" fill="${SP.s1[0]}"/>`;
        if (me) hiParcel = [x, yy, pw, ph]; } }
    h += `<rect x="${Bx[0] + 8}" y="${Bx[1] + 12 + 2 * ph + 1}" width="${Bx[2] - 16}" height="8" fill="#c7cfd9"/>`; }
  if (hiCell) { const xs = hiCell.map((p) => p[0]), ys = hiCell.map((p) => p[1]);
    h += `<path d="M${f1(Math.max(...xs))},${f1(Math.min(...ys))}L${Bx[0]},${Bx[1]}M${f1(Math.max(...xs))},${f1(Math.max(...ys))}L${Bx[0]},${Bx[1] + Bx[3]}" stroke="${SP.s2[0]}" stroke-width="1.2" stroke-dasharray="4 4" fill="none"/>`; }
  h += chip(Bx[0], Bx[1] - 8, "S2", SP.s2, 12) + `<text x="${Bx[0] + 32}" y="${Bx[1] - 10}" font-size="11.5" fill="var(--ink)">one suburb</text>`
    + `<text x="${Bx[0]}" y="${Bx[1] + Bx[3] + 16}" font-size="10.5" fill="var(--muted)">colour: use band SU · dot: meter (S3)</text>`;
  // inset C: one household's end uses (SE)
  h += `<rect x="${Cx[0]}" y="${Cx[1]}" width="${Cx[2]}" height="${Cx[3]}" rx="10" fill="${SP.s3[0]}" fill-opacity=".35" stroke="${SP.s3[1]}" stroke-width="1.5"/>`
    + `<rect x="${Cx[0] + 40}" y="${Cx[1] + 40}" width="120" height="96" rx="4" fill="#ffffff" stroke="${SP.s2[0]}" stroke-width="1.5"/><path d="M${Cx[0] + 34},${Cx[1] + 44}L${Cx[0] + 100},${Cx[1] + 12}L${Cx[0] + 166},${Cx[1] + 44}" fill="none" stroke="${SP.s2[0]}" stroke-width="2"/>`
    + `<circle cx="${Cx[0] + 100}" cy="${Cx[1] + 160}" r="5" fill="${SP.s1[0]}"/><text x="${Cx[0] + 110}" y="${Cx[1] + 164}" font-size="10.5" fill="${SP.s3[2]}">meter (S3)</text>`;
  [["shower", 52, 70], ["toilet", 112, 70], ["tap", 52, 110], ["washer", 112, 110], ["garden", 24, 186]].forEach(([n, dx, dy]) => {
    h += `<circle cx="${Cx[0] + dx}" cy="${Cx[1] + dy}" r="9" fill="${SP.se[0]}" stroke="${SP.se[1]}" stroke-width="1.5"/><text x="${Cx[0] + dx + 13}" y="${Cx[1] + dy + 4}" font-size="10.5" font-style="italic" fill="${SP.s3[2]}">${n}</text>`; });
  if (hiParcel) h += `<path d="M${f1(hiParcel[0])},${f1(hiParcel[1] + hiParcel[3])}L${Cx[0]},${Cx[1]}M${f1(hiParcel[0] + hiParcel[2])},${f1(hiParcel[1] + hiParcel[3])}L${Cx[0] + Cx[2]},${Cx[1]}" stroke="${SP.se[1]}" stroke-width="1.2" stroke-dasharray="4 4" fill="none"/>`;
  h += chip(Cx[0], Cx[1] + Cx[3] + 22, "SE", SP.se, 12) + `<text x="${Cx[0] + 32}" y="${Cx[1] + Cx[3] + 20}" font-size="11.5" fill="var(--ink)">end uses (CNZ events)</text>`;
  return inlineText(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Spatial segmentation: national, island, provider, suburb, household and end use, nested; with a New Zealand territory zoomed to one household" style="width:100%;height:auto;font-family:system-ui,sans-serif">${h}</svg>`);
}

// ---- the temporal diagram
function temporalSVG() {
  const W = 1200, H = 620; let h = "";
  const L = [["T0", "Full span", "the whole record", "", TP.t0], ["T1", "Season", "each season, or none", "allseason · anyseason", TP.t1], ["T2", "Day group", "weekday and weekend, or none", "alldaytype · anyday", TP.t2],
    ["T3", "Weekday", "each weekday Mon–Sun, or none", "allday · anyday", TP.t3], ["T4", "Time-of-day slot", "60, 30, 15, 5, 1 min … (divides the day)", "allslot · anyslot", TP.t4]];
  L.forEach(([code, name, desc, tok, c], i) => { const x = 20 + i * 20, y = 40 + i * 92, w = 450 - i * 40, hh = 540 - i * 92;
    h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="14" fill="${c[0]}" stroke="${c[1]}" stroke-width="3"/>` + chip(x + 12, y + 26, code, [c[1], c[0], c[0]], 14)
      + `<text x="${x + 58}" y="${y + 27}" font-size="${f1(Math.min(19, (w - 72) / (0.6 * name.length)))}" font-weight="700" fill="${c[2]}">${esc(name)}</text><text x="${x + 58}" y="${y + 47}" font-size="12" fill="${c[2]}" fill-opacity=".85">${esc(desc)}</text>`
      + (tok ? `<text x="${x + 58}" y="${y + 64}" font-size="11.5" font-family="ui-monospace,monospace" fill="${c[2]}" fill-opacity=".9">${tok}</text>` : ""); });
  { const x = 120, y = 540; h += `<text x="${x}" y="${y}" font-size="11.5" font-weight="700" fill="${TP.t4[2]}">TS.D · a dated slot (T4 on a date);</text><text x="${x}" y="${y + 15}" font-size="11.5" fill="${TP.t4[2]}">with T1 / T2 / T3: a temporal-group slot</text>`; }
  // the calendar: months, NZ seasons beneath, the record (T0) across
  const X0 = 520, X1 = 1180, mw = (X1 - X0) / 12, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  h += `<line x1="${X0}" y1="66" x2="${X1}" y2="66" stroke="var(--ink)" stroke-width="2"/>`;
  MON.forEach((m, i) => { h += `<line x1="${f1(X0 + i * mw)}" y1="60" x2="${f1(X0 + i * mw)}" y2="72" stroke="var(--ink)"/><text x="${f1(X0 + i * mw + mw / 2)}" y="54" text-anchor="middle" font-size="13" fill="var(--ink)">${m}</text>`; });
  SEASONS.forEach(([n, col, ms]) => { for (const m of ms) h += `<rect x="${f1(X0 + m * mw + 1)}" y="74" width="${f1(mw - 2)}" height="14" fill="${col}"/>`;
    const mid = ms[1]; h += `<text x="${f1(X0 + mid * mw + mw / 2)}" y="102" text-anchor="middle" font-size="11" fill="var(--ink)">${n}</text>`; });
  h += `<rect x="${X0}" y="110" width="${X1 - X0}" height="14" rx="3" fill="${TP.t0[0]}"/><text x="${X0 + 6}" y="121" font-size="10.5" fill="#fff">T0 · the record, start to end (any number of years)</text>`;
  // the flow: record -> seasons -> day groups -> weekdays -> time-of-day slots
  const top = 160, FH = 400, cx = [540, 690, 840, 975, 1085], nw = 14, rib = (xa, a0, a1, xb, b0, b1, col, op) => { const m = (xa + xb) / 2;
    return `<path d="M${xa},${f1(a0)}C${m},${f1(a0)} ${m},${f1(b0)} ${xb},${f1(b0)}L${xb},${f1(b1)}C${m},${f1(b1)} ${m},${f1(a1)} ${xa},${f1(a1)}Z" fill="${col}" fill-opacity="${op}"/>`; };
  const gap = 8, sh = (FH - 3 * gap) / 4, sy = SEASONS.map((_, i) => top + i * (sh + gap));
  const dh = [(FH - gap) * 5 / 7, (FH - gap) * 2 / 7], dy = [top, top + dh[0] + gap];
  const wy = [], wh = []; { const g = 5; const wk = (dh[0] - 4 * g) / 5, we = (dh[1] - g) / 2; for (let i = 0; i < 5; i++) { wy.push(dy[0] + i * (wk + g)); wh.push(wk); } for (let i = 0; i < 2; i++) { wy.push(dy[1] + i * (we + g)); wh.push(we); } }
  // ribbons
  SEASONS.forEach(([, col], i) => { h += rib(cx[0] + nw, top + i * FH / 4, top + (i + 1) * FH / 4, cx[1], sy[i], sy[i] + sh, col, 0.35); });
  const off = [0, 0]; SEASONS.forEach(([, col], i) => { const a = sh * 5 / 7, b = sh * 2 / 7, pa = dh[0] / 4, pb = dh[1] / 4;
    h += rib(cx[1] + nw, sy[i], sy[i] + a, cx[2], dy[0] + off[0], dy[0] + off[0] + pa, col, 0.32) + rib(cx[1] + nw, sy[i] + a, sy[i] + sh, cx[2], dy[1] + off[1], dy[1] + off[1] + pb, col, 0.32); off[0] += pa; off[1] += pb; });
  for (let i = 0; i < 7; i++) { const g = i < 5 ? 0 : 1, n = i < 5 ? 5 : 2, k = i < 5 ? i : i - 5, part = dh[g] / n;
    h += rib(cx[2] + nw, dy[g] + k * part, dy[g] + (k + 1) * part, cx[3], wy[i], wy[i] + wh[i], g ? WEEKEND_C : WEEKDAY_C, 0.22); }
  // one weekday fanned out to its slots (an illustrative daily profile)
  const day = 2, slots = 24, slh = FH / slots, prof = [0.15, 0.1, 0.08, 0.08, 0.1, 0.25, 0.75, 0.95, 0.7, 0.45, 0.38, 0.4, 0.42, 0.38, 0.35, 0.38, 0.5, 0.7, 0.9, 0.8, 0.6, 0.45, 0.3, 0.2];
  h += rib(cx[3] + nw, wy[day], wy[day] + wh[day], cx[4], top, top + FH, TP.t3[0], 0.16);
  const ramp = ["#fde8d4", "#f8c79a", "#f4a261", "#d8574a", "#9d2f4b"];
  prof.forEach((v, i) => { h += `<rect x="${cx[4]}" y="${f1(top + i * slh + 0.5)}" width="${nw + 22}" height="${f1(slh - 1)}" fill="${interp(ramp, v)}"/>`; if (i % 6 === 0) h += `<text x="${cx[4] + nw + 26}" y="${f1(top + i * slh + slh * 0.75)}" font-size="9.5" fill="var(--muted)">${String(i).padStart(2, "0")}:00</text>`; });
  // nodes and labels
  h += `<rect x="${cx[0]}" y="${top}" width="${nw}" height="${FH}" fill="${TP.t0[0]}"/>`;
  SEASONS.forEach(([n, col], i) => { h += `<rect x="${cx[1]}" y="${f1(sy[i])}" width="${nw}" height="${f1(sh)}" fill="${col}"/><text x="${cx[1] + nw + 5}" y="${f1(sy[i] + 14)}" font-size="11.5" fill="var(--ink)">${n}</text>`; });
  [["Weekday", WEEKDAY_C], ["Weekend", WEEKEND_C]].forEach(([n, col], i) => { h += `<rect x="${cx[2]}" y="${f1(dy[i])}" width="${nw}" height="${f1(dh[i])}" fill="${col}"/><text x="${cx[2] + nw + 5}" y="${f1(dy[i] + 14)}" font-size="11.5" fill="var(--ink)">${n}</text>`; });
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((n, i) => { h += `<rect x="${cx[3]}" y="${f1(wy[i])}" width="${nw}" height="${f1(wh[i])}" fill="${i < 5 ? WEEKDAY_C : WEEKEND_C}" fill-opacity="${i === day ? 1 : 0.8}"/><text x="${cx[3] + nw + 5}" y="${f1(wy[i] + 14)}" font-size="11.5" fill="var(--ink)"${i === day ? ' font-weight="700"' : ""}>${n}</text>`; });
  [["T0", "Record", TP.t0], ["T1", "Season", TP.t1], ["T2", "Day group", TP.t2], ["T3", "Weekday", TP.t3], ["T4", "Slot", TP.t4]].forEach(([c, n, col], i) => { h += chip(cx[i], top - 12, c, col, 11) + `<text x="${cx[i] + 28}" y="${top - 14}" font-size="11" fill="var(--muted)">${n}</text>`; });
  h += `<text x="${W - 10}" y="${top + FH + 18}" text-anchor="end" font-size="10.5" fill="var(--muted)">one weekday's slots (illustrative use)</text>`;
  return inlineText(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Temporal segmentation: full span, season, day group, weekday and time-of-day slot, nested; with the calendar and a flow from the record to one day's slots" style="width:100%;height:auto;font-family:system-ui,sans-serif">${h}</svg>`);
}

const SEG_ROWS = { S: [["S0", "national", "the whole fleet", "national"], ["SR", "region (North / South Island)", "one island: its providers' outcomes rolled up, between provider and fleet", "region"], ["S1", "provider", "one provider (its water service area)", "prov"],
    ["S2", "suburb", "one suburb (district metered area)", "sub"], ["SU", "use band", "one use band (Q1–Q4)", "band"], ["S3", "meter (household)", "one meter (household)", "hh"], ["SE", "end use", "one end use: a CNZ event within a meter", "end use"]],
  T: [["T0", "full span", "the full span of the record", "full-span"], ["T1", "season", "each season, or none", "allseason · anyseason"], ["T2", "day group", "weekday and weekend, or none", "alldaytype · anyday"],
    ["T3", "weekday", "each weekday Mon–Sun, or none", "allday · anyday"], ["T4", "time-of-day slot", "each slot at the provider's resolution (60, 30, 15, 5, 1 min …), or none; dated with TS.D, or a temporal-group slot with T1 / T2 / T3", "allslot · anyslot"]] };
const segTable = (rows, col) => `<table class="small" style="margin-top:6px"><thead><tr><th class="l">Code</th><th class="l">Level</th><th class="l">Unit</th><th class="l">Tokens</th></tr></thead><tbody>${rows.map(([c, l, u, t]) => `<tr><td class="l"><b style="color:${col}">${c}</b></td><td class="l">${esc(l)}</td><td class="l">${esc(u)}</td><td class="l"><code>${esc(t)}</code></td></tr>`).join("")}</tbody></table>`;

V.about = () => `<h1>About</h1>
  <p class="lead">LINZ, Stats NZ and climate data from OpenMeteo compiled in a database for research. The following were also compiled and integrated: residential water charges 2026/27 for each council or water provider; and smart water meter deployment documents.</p>
  <div class="card small" style="border-left:4px solid var(--warn,#c99700)"><b>Vibecoded using Claude Opus 5.5.</b> This tool has been developed with minimal validation and is more a form of guidance than a source of truth. Reference with caution.</div>
  <h2>Spatial segmentation</h2>
  <p class="small muted">Each level sits inside the one above. Right: a New Zealand territory, chosen at random on each visit, zoomed from the island to one suburb, one household and its end uses.</p>
  <div class="card" id="about-spatial" style="padding:8px">${spatialSVG()}</div>${segTable(SEG_ROWS.S, SP.s1[0])}
  <h2>Temporal segmentation</h2>
  <p class="small muted">The record (T0) splits into New Zealand's seasons, day groups and weekdays, down to time-of-day slots. A slot is either dated (TS.D) or grouped with a season, day group or weekday.</p>
  <div class="card" id="about-temporal" style="padding:8px">${temporalSVG()}</div>${segTable(SEG_ROWS.T, TP.t2[0])}
  <h2>How to cite</h2>
  <p class="small">Hammond, R. (2026). <i>Explore NZ Suburb Water: source bibliography for New Zealand suburb-level water-demand variables</i> [Data set]. Zenodo. <a href="https://doi.org/10.5281/zenodo.24856529" target="_blank" rel="noopener">https://doi.org/10.5281/zenodo.24856529</a>. Every source used: <a href="https://water-rha-nz.github.io/explore-nz-suburb-water/citations.bib" target="_blank" rel="noopener">citations.bib</a>.</p>
  <p class="small muted">Code: Apache-2.0. Data, exports and labels: CC BY 4.0. LINZ, Stats NZ and Open-Meteo data under CC BY 4.0.</p>
  <p><button class="btn primary" type="button" data-stage-go="region">Go to the Overview →</button></p>`;
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-stage-go]"); if (!b) return; stage = b.dataset.stageGo; store.set("stage", stage); render(); scrollTo(0, 0); });
// the territory outlines (for a real place) load once, after sign-in; the spatial diagram redraws with them
async function aboutTas() { try { if (typeof BATCH === "object" && !BATCH.tas && typeof user !== "undefined" && user) { BATCH.tas = await q(sb.rpc("ta_outlines", { p_tol: 200 })); const el = $("#about-spatial"); if (el && stage === "about") el.innerHTML = spatialSVG(); } } catch (_) {} }
{ const f = V.about; V.about = (...a) => { setTimeout(aboutTas, 0); return f(...a); }; }
