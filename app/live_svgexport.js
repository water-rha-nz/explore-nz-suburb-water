// ---------------------------------------------------------------- data map: style settings and SVG export (docs/SPEC.md section 65)
// "Export SVG…" on the map toolbar opens the settings: fonts and sizes per field (title, subtitle, legend, territory labels,
// island labels), colours (background, area outlines, territory outlines, island outlines, labels, colour ramp), maximum spacing
// between areas in the no-map view, and what to include. Settings apply to the map at once (what you see is what is exported)
// and are kept in the browser. The exported file is a self-contained SVG of the current view with title, subtitle and legend.
"use strict";
const MSTYLE_DEFAULT = { title: "", subtitle: "", titleFont: "system-ui, sans-serif", titleSize: 28, titleColour: "#1a1a1a", subtitleSize: 15,
  labelFont: "system-ui, sans-serif", taSizeK: 1, labelSize: 1, minLabel: 1, labelColour: "#333333", islandLabelColour: "#666666", islandLabelSize: 1, islandLabelDx: 0, islandLabelDy: 0,
  legendFont: "system-ui, sans-serif", legendSize: 13, bg: "#ffffff", stroke: "#ffffff", strokeW: 1.5, taStroke: "#1a1a1a", taStrokeW: 1.4,
  island: "#1f6fd1", islandW: 2.5, ramp: "default", rampLo: "#deebf7", rampHi: "#08306b", maxGap: "", spacing: 0.12, islandGap: "", islandPad: 0.25, legend: true, titleShow: true, subtitleShow: true, width: 1600, radarFill: 0.35, radarHole: 0.3, radarChevrons: true, radarTextSize: 14, radarLegendSize: 13, annot: [], labelPrefix: "T", labelFixed: false };
const MSTYLE = Object.assign({}, MSTYLE_DEFAULT, jget("map-style", {}));
// colour schemes, one per colour level (chosen in each Display level): a preset, or a custom "from → to"
const SCHEMES = { blues: ["Blues", ["#c6dbef", "#9ecae1", "#6baed6", "#3182bd", "#08519c"]], oranges: ["Oranges", ["#fdd0a2", "#fdae6b", "#fd8d3c", "#e6550d", "#a63603"]],
  greens: ["Greens", ["#e5f5e0", "#a1d99b", "#74c476", "#31a354", "#006d2c"]], purples: ["Purples", ["#efedf5", "#bcbddc", "#9e9ac8", "#756bb1", "#54278f"]],
  reds: ["Reds", ["#fee0d2", "#fc9272", "#fb6a4a", "#de2d26", "#a50f15"]], greys: ["Greys", ["#f0f0f0", "#bdbdbd", "#969696", "#636363", "#252525"]],
  viridis: ["Viridis", ["#fde725", "#5ec962", "#21918c", "#3b528b", "#440154"]], magma: ["Magma", ["#fcfdbf", "#fc8961", "#b73779", "#51127c", "#000004"]], custom: ["Custom (from → to)", null] };
const SCHEME_DEFAULT = { fill: "blues", edge: "oranges", wsa: "greens" };
const LEVEL_STOPS = () => ({ fill: RAMP, edge: ORANGE, wsa: GREEN });
const schemeOf = (id) => { const sc = (MSTYLE.schemes || {})[id] || {}; return { preset: sc.preset || (id === "fill" && MSTYLE.ramp === "custom" ? "custom" : SCHEME_DEFAULT[id]), lo: sc.lo || (id === "fill" ? MSTYLE.rampLo : "#ffffff") || "#ffffff", hi: sc.hi || (id === "fill" ? MSTYLE.rampHi : "#333333") || "#333333" }; };
function applyRamp() { const T = LEVEL_STOPS();
  for (const id of Object.keys(T)) { const sc = schemeOf(id), arr = T[id]; let stops;
    if (sc.preset === "custom") { const a = hex(sc.lo), b = hex(sc.hi); stops = [0, 0.25, 0.5, 0.75, 1].map((t) => "#" + a.map((x, i) => Math.round(x + (b[i] - x) * t).toString(16).padStart(2, "0")).join("")); }
    else stops = (SCHEMES[sc.preset] || SCHEMES[SCHEME_DEFAULT[id]])[1];
    arr.splice(0, arr.length, ...stops); } }
const schemeHTML = (id) => { const sc = schemeOf(id);
  return `<div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap"><select data-mvscheme="${id}" aria-label="Colour scheme" style="font-size:12px">${Object.entries(SCHEMES).map(([k, [l]]) => `<option value="${k}" ${k === sc.preset ? "selected" : ""}>${l}</option>`).join("")}</select>${sc.preset === "custom" ? `<input type="color" data-mvschemec="${id}|lo" value="${esc(sc.lo)}" aria-label="From colour" style="width:28px;height:22px;padding:0"> → <input type="color" data-mvschemec="${id}|hi" value="${esc(sc.hi)}" aria-label="To colour" style="width:28px;height:22px;padding:0">` : ""}</div>`; };
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset) return; let id, k;
  if (t.dataset.mvscheme) { id = t.dataset.mvscheme; MSTYLE.schemes = MSTYLE.schemes || {}; MSTYLE.schemes[id] = { ...schemeOf(id), preset: t.value }; }
  else if (t.dataset.mvschemec) { [id, k] = t.dataset.mvschemec.split("|"); MSTYLE.schemes = MSTYLE.schemes || {}; MSTYLE.schemes[id] = { ...schemeOf(id), [k]: t.value }; }
  else return;
  store.set("map-style", JSON.stringify(MSTYLE)); applyRamp(); restyle(true); });
applyRamp();
const FONTS = [["system-ui, sans-serif", "System sans"], ["Georgia, serif", "Serif (Georgia)"], ["'Helvetica Neue', Arial, sans-serif", "Helvetica / Arial"], ["'Courier New', monospace", "Monospace"]];
function msField(k, label, type, extra) {
  const v = MSTYLE[k];
  if (type === "font") return `<label class="small" style="display:block">${label} <select data-ms="${k}">${FONTS.map(([f, l]) => `<option value="${esc(f)}" ${f === v ? "selected" : ""}>${l}</option>`).join("")}${FONTS.some(([f]) => f === v) ? "" : `<option selected value="${esc(v)}">${esc(v)}</option>`}</select></label>`;
  if (type === "colour") return `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">${label} <input type="color" data-ms="${k}" value="${esc(v)}"></label>`;
  if (type === "check") return `<label class="small" style="display:block"><input type="checkbox" data-ms="${k}" ${v ? "checked" : ""}> ${label}</label>`;
  if (type === "sel") return `<label class="small" style="display:block;margin:2px 0">${label} <select data-ms="${k}">${extra.map(([o, l]) => `<option value="${esc(o)}" ${String(v) === o ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
  if (type === "text") return `<label class="small" style="display:block">${label} <input type="text" data-ms="${k}" value="${esc(v)}" style="width:100%"></label>`;
  return `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">${label} <input type="number" data-ms="${k}" value="${esc(v)}" ${extra || ""} style="width:70px"></label>`;
}
let exportDialogHTML = function () {
  return `<div id="ms-panel"><div class="row" style="justify-content:space-between;align-items:center;gap:6px"><b>Export settings</b><button class="btn" type="button" data-msclose style="padding:0 8px">← Back to legend</button></div>
    <p class="small muted" style="margin:2px 0 8px">Changes show on the map as you make them: what you see is what is exported.</p>
    <div style="display:flex;flex-direction:column;gap:10px">
      <div><b class="small">Text</b>${msField("title", "Header (title)", "text")}${msField("titleShow", "Show the header", "check")}${msField("subtitle", "Subheader (subtitle)", "text")}${msField("subtitleShow", "Show the subheader", "check")}
        ${msField("titleFont", "Title font", "font")}${msField("titleSize", "Title size", "num", 'min="8" max="96"')}${msField("subtitleSize", "Subtitle size", "num", 'min="6" max="64"')}${msField("titleColour", "Title colour", "colour")}
        ${msField("labelFont", "Area label font", "font")}${msField("labelSize", "Territory label size ×", "num", 'min="0.2" max="4" step="0.1"')}${msField("minLabel", "Smallest label × (smaller areas: label outside, with a line)", "num", 'min="0.2" max="4" step="0.1"')}${msField("labelColour", "Label colour", "colour")}
        ${msField("subLabelPx", "Suburb names (map view), px", "num", 'min="6" max="40" step="1"')}${msField("islandLabelSize", "Island label size ×", "num", 'min="0.2" max="4" step="0.1"')}${msField("islandLabelColour", "Island label colour", "colour")}
        ${msField("legendFont", "Legend font", "font")}${msField("legendSize", "Legend size", "num", 'min="6" max="48"')}${msField("legend", "Include legend", "check")}</div>
      <div><b class="small">Exploded regions</b> <span class="small muted">(map view)</span>${msField("explode", "Explode pieces of the map out of New Zealand", "check")}
        ${MSTYLE.explode ? `${MAPV.layout !== "geo" ? '<p class="small muted" style="margin:2px 0">Shown in the map view (Show: + Map).</p>' : ""}
        ${msField("exPieces", "Pieces", "sel", [["regions", "Each regional council"], ["study", "This study's area (one inset)"]])}
        ${msField("exPlace", "Placement", "sel", [["radial", "Out from the centre"], ["right", "In a column to the right"], ["left", "In a column to the left"]])}
        ${msField("exShape", "Shape", "sel", [["outline", "The region's outline"], ["box", "A rectangular panel (background and frame)"]])}
        <div>${msField("exDist", MSTYLE.exPlace === "radial" ? "Distance ×" : "Gap ×", "num", 'min="0" max="3" step="0.05"')}${msField("exScale", "Size ×", "num", 'min="0.2" max="40" step="0.1"')}${MSTYLE.exPlace !== "radial" ? msField("exInsetH", "Height (× NZ)", "num", 'min="0.05" max="1" step="0.05"') : ""}</div>
        ${MSTYLE.exPieces === "regions" ? `${msField("exSizeBy", "Region size by", "sel", [["none", "Their real area"], ["map", `As the suburbs are sized (Size by: ${esc((SIZES.find((x) => x[0] === MAPV.sizeBy) || SIZES[0])[1])})`], ...SIZES.filter((x) => x[2]).map((x) => [x[0], x[1] + " (total over the region's suburbs)"])])}
        <div>${msField("exEqual", "Enlarge small regions (0–1)", "num", 'min="0" max="1" step="0.05"')}${msField("exGhost", "Ghost in place (opacity, 0: none)", "num", 'min="0" max="1" step="0.05"')}</div>
        ${MSTYLE.exPlace === "radial" ? msField("exCentre", "Out from", "sel", [["nz", "New Zealand's centre"], ["island", "Each island's centre"]]) : ""}${msField("exOnly", "Regions that move", "sel", [["all", "All regional councils"], ["study", "Only this study's (others stay in place)"]])}` : ""}
        ${msField("exLeaders", "Leader lines from where each piece is", "check")}${msField("exLabels", "Names", "check")}
        <div>${msField("exLabelSize", "Name size ×", "num", 'min="0.2" max="4" step="0.1"')}${msField("exLabelColour", "Names and lines", "colour")}</div>
        <div>${msField("exOutline", "Outline / frame", "colour")}${msField("exOutlineW", "width (0: none)", "num", 'min="0" max="10" step="0.5"')}</div>
        <p class="small muted" style="margin:2px 0">While this panel is open, drag a region or a blow-up on the map to move it. <button type="button" class="btn" data-exposreset style="padding:0 6px;font-size:11px">Reset positions</button></p>
        <p class="small muted" style="margin:2px 0">Each piece keeps every layer; suburbs can't be clicked while exploded. Reset zoom frames the exploded map.</p>` : ""}</div>
      <div><b class="small">Colours and lines</b><div>${msField("bg", "Background", "colour")}${msField("stroke", "Suburb outlines", "colour")}${msField("strokeW", "width (0: none)", "num", 'min="0" max="10" step="0.1"')}</div>
        <div>${msField("taStroke", "Territory outlines", "colour")}${msField("taStrokeW", "width", "num", 'min="0" max="10" step="0.1"')}</div>
        <div>${msField("island", "Island outlines", "colour")}${msField("islandW", "width", "num", 'min="0" max="10" step="0.1"')}</div>
        <p class="small muted" style="margin:4px 0">Colour schemes: one per colour level, in the Display panel.</p>
        <div style="margin-top:8px">${msField("taSizeK", "Territory size × (no-map view: each square scaled in place, relative sizes kept)", "num", 'min="0.1" max="4" step="0.05"')}</div>
        <p class="small muted" style="margin:8px 0 2px">No-map view: spacing is set automatically; drag squares, labels and island names on the map to move them (<i>Reset positions</i> in the Display panel).</p>
        <label class="small" style="display:block;margin-top:8px"><input type="checkbox" data-msonmap ${tgOpt().onMap === true ? "checked" : ""}> Include the mini targets (no-map view; set them up under Export → Target chart…)</label>
        <b class="small" style="display:block;margin-top:8px">Annotate water service areas (no-map view)</b>
        <p class="small muted" style="margin:2px 0">Each area's own figure (territory figures, or the mean over its suburbs), written by its number; never per suburb. Small areas: outside, with a line.</p>
        <div style="max-height:160px;overflow:auto;border:1px solid var(--line);border-radius:6px;padding:3px 6px">${[...MAPV.cats].map((g) => { const items = FILLS.filter((x) => x[3] && FILL_GROUP(x) === g); return items.length ? `<div class="muted small" style="margin-top:3px">${esc(g)}</div>${items.map((x) => `<label class="small" style="display:block"><input type="checkbox" data-msannot="${x[0]}" ${(MSTYLE.annot || []).includes(x[0]) ? "checked" : ""}> ${esc(x[1])}</label>`).join("")}` : ""; }).join("")}</div>
        <b class="small" style="display:block;margin-top:8px">File</b>${msField("width", "Width (px)", "num", 'min="200" max="10000" step="50"')}</div></div>
    <div class="row" style="gap:6px;margin-top:10px;position:sticky;bottom:0;background:var(--panel);padding:6px 0"><button class="btn primary" type="button" data-msdownload>Download SVG</button><button class="btn" type="button" data-htmlexport="map" title="The same map as one HTML file with zoom, pan and hover details">Interactive HTML</button><button class="btn" type="button" data-msreset>Reset settings</button></div></div>`;
};
const MSP = { open: false };
function openExport() { if (typeof TGP === "object") TGP.open = false; if (typeof TBP === "object" && TBP.open) tbClose(); MSP.open = true; msPanel(true); setTimeout(() => { try { drawDecor(); if (typeof exOn === "function" && exOn()) exApply(); } catch (_) {} }, 0); const m = $("#datamap"); if (m && m.scrollIntoView) m.scrollIntoView({ block: "start", behavior: "smooth" }); }
function msPanel(force) { const el = $("#mv-legend"); if (!el) return; if (!force && el.querySelector("#ms-panel")) return; el.innerHTML = exportDialogHTML(); }
// while the panel is open the legend column shows it (and isn't re-rendered under the cursor while settings change)
{ const f = legendHTML; legendHTML = function () { if (MSP.open) return msPanel(false); return f(); }; }
let msT = 0;
const msSave = () => { store.set("map-style", JSON.stringify(MSTYLE)); applyRamp(); clearTimeout(msT); msT = setTimeout(() => drawDataMap(), 120); };
for (const ev of ["input", "change"]) document.addEventListener(ev, (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.ms) return; const k = t.dataset.ms;
  const v = t.type === "checkbox" ? t.checked : t.type === "number" ? (t.value === "" ? "" : +t.value) : t.value; if (MSTYLE[k] === v) return; MSTYLE[k] = v; msSave(); if (["explode", "exPieces", "exPlace"].includes(k) && ev === "change") msPanel(true); });
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return;
  if (t.closest("[data-msopen]")) { e.preventDefault(); return openExport(); }
  if (t.closest("[data-msclose]")) { MSP.open = false; MCROP.edit = false; drawCrop(); drawDecor(); legendHTML(); if (exOn()) exApply(); return; }
  if (t.closest("[data-msreset]")) { delete MSTYLE.schemes; delete MSTYLE.nulls; const crop = MSTYLE.crop; for (const k of Object.keys(MSTYLE)) delete MSTYLE[k]; Object.assign(MSTYLE, MSTYLE_DEFAULT); if (crop) MSTYLE.crop = crop; msSave(); msPanel(true); return; }
  if (t.closest("[data-msdownload]")) { try { downloadSVG(); } catch (err) { toastMsg("Export failed: " + err.message); } } });
// toolbar button
{ const f = drawDataMap; drawDataMap = async function () { await f(); const row = $("#mv-map .zmap > .row"); if (row && !row.querySelector(".mv-export")) row.insertAdjacentHTML("beforeend", exportMenu("map"));
    const help = $("#mv-help"); if (help) { if (!help.dataset.geo) help.dataset.geo = help.innerHTML;
      help.innerHTML = MAPV.layout === "carto" ? "No-map view: scroll to zoom; drag the background to pan; drag a square, label or island name to move it; click a suburb for its figures. Choose what each visual property shows in the Display panel." : help.dataset.geo; } }; }
// the file: the current view, CSS variables resolved, interaction removed, with title, subtitle and legend bands
// title, subtitle and legend for an export of box b (map units) at W px wide: drawn as scaled text (browsers cap font sizes in
// map units), the legend centred under the map, one colour bar per colour level in use. Returns the space they take above and
// below the box and their markup; the same markup previews on the map while Export settings is open.
function exportDecor(b, W) {
  const u = b[2] / W, tf = MSTYLE.titleFont, lf = MSTYLE.legendFont, col = MSTYLE.titleColour;
  const T = (x, y, px, txt, extra, css) => svgText(x, y, px * u, txt, extra || "", `fill:${col};font-family:${tf};${css || ""}`).replace("pointer-events:none;", "");
  const L = (x, y, px, txt, extra, css) => svgText(x, y, px * u, txt, extra || "", `fill:${col};font-family:${lf};${css || ""}`).replace("pointer-events:none;", "");
  const ts = +MSTYLE.titleSize || 28, ss = +MSTYLE.subtitleSize || 15, ls = +MSTYLE.legendSize || 13;
  let head = "", y = b[1], top = 0;
  // header and subheader, each with its own show / hide (the text is kept while hidden)
  const HT = MSTYLE.titleShow === false ? "" : MSTYLE.title, HS = MSTYLE.subtitleShow === false ? "" : MSTYLE.subtitle;
  if (HT || HS) { top = 12 + (HT ? ts * 1.3 : 0) + (HS ? ss * 1.4 : 0) + 8; let yy = b[1] - top * u + 12 * u;
    if (HT) { yy += ts * u; head += T(b[0] + 16 * u, yy, ts, HT, 'font-weight="700"'); yy += ts * 0.3 * u; }
    if (HS) { yy += ss * 1.1 * u; head += T(b[0] + 16 * u, yy, ss, HS, 'fill-opacity=".8"'); } }
  const bars = [];
  if (MSTYLE.legend) for (const [lv, stops] of [["fill", null], ["edge", ORANGE], ["wsa", GREEN]]) { const L0 = LV(lv), k = L0 && L0.get(), f = k && statOf(k); if (!f) continue;
    const vals = allSubs().map(({ s }) => f[3](s)).filter(finite).sort((p, q) => p - q), sc = scaleFor(f);
    bars.push({ f, stops: stops || (f[5] ? DIV : RAMP), lo: vals[0], hi: vals[vals.length - 1], mode: sc ? (sc.rank ? " (by rank)" : sc.log ? " (log)" : "") : "" }); }
  let leg = "", bottom = 0;
  // legend layout scales with its font size: each bar at least as wide as its label (and its end values), gaps of two
  // characters' width; bars that don't fit across the width wrap onto further rows, each row centred
  if (bars.length) { const cw = ls * 0.56, gap = Math.max(16, ls * 2.2), rowH = ls * 4.6 + 6, avail = W - 32;
    for (const r of bars) { const lab = (r.f[1] + r.mode).length * cw, ends = (fmt(r.lo, r.f[2]).length + fmt(r.hi, r.f[2]).length) * cw * 0.9 + ls * 2;
      r.w = Math.min(avail, Math.max(ls * 12, lab, ends)); }
    const rows = []; let cur = [], cw0 = 0;
    for (const r of bars) { const add = (cur.length ? gap : 0) + r.w; if (cur.length && cw0 + add > avail) { rows.push(cur); cur = []; cw0 = 0; } cur.push(r); cw0 += (cur.length > 1 ? gap : 0) + r.w; }
    if (cur.length) rows.push(cur);
    bottom = 12 + rows.length * rowH + 4;
    let k = 0;
    rows.forEach((row, ri) => { const tot = row.reduce((t, r) => t + r.w, 0) + gap * (row.length - 1); let x = b[0] + ((W - tot) / 2) * u; const y0 = b[1] + b[3] + (12 + ri * rowH) * u;
      for (const r of row) { const bw = r.w, id = "mslg" + (k++);
        leg += `<defs><linearGradient id="${id}">${r.stops.map((c, j) => `<stop offset="${j / (r.stops.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient></defs>`
          + L(x + bw * u / 2, y0 + ls * u, ls, r.f[1] + r.mode, 'text-anchor="middle"')
          + `<rect x="${x}" y="${y0 + ls * 1.5 * u}" width="${bw * u}" height="${ls * u}" fill="url(#${id})"/>`
          + (finite(r.lo) ? L(x, y0 + ls * 3.6 * u, ls * 0.9, fmt(r.lo, r.f[2])) + L(x + bw * u, y0 + ls * 3.6 * u, ls * 0.9, fmt(r.hi, r.f[2]), 'text-anchor="end"') : "");
        x += (bw + gap) * u; } }); }
  return { top, bottom, head, leg, u };
}
let EXPORT_TITLES = false;   // keep the hover texts (<title>) in the export: the interactive HTML
let mapSVGText = function () {
  const src = $("#mv-map svg"); if (!src) throw new Error("no map to export");
  const vb = src.getAttribute("viewBox").split(/[ ,]+/).map(Number), W = +MSTYLE.width || 1600, D = exportDecor(vb, W), u = D.u;
  const vb2 = [vb[0], vb[1] - D.top * u, vb[2], vb[3] + (D.top + D.bottom) * u], H = Math.round(W * vb2[3] / vb2[2]);
  const c = src.cloneNode(true); c.removeAttribute("style"); c.removeAttribute("role"); c.querySelectorAll(EXPORT_TITLES ? "[data-zoom],#ms-decor,#ms-crop" : "title,[data-zoom],#ms-decor,#ms-crop").forEach((n) => n.remove());
  for (const n of c.querySelectorAll("*")) { for (const a of [...n.attributes]) if (/^data-|^aria-/.test(a.name)) n.removeAttribute(a.name); if (n.style) { n.style.cursor = ""; n.style.pointerEvents = ""; } }
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb2.join(" ")}" width="${W}" height="${H}" font-family="${esc(MSTYLE.labelFont)}"><rect x="${vb2[0]}" y="${vb2[1]}" width="${vb2[2]}" height="${vb2[3]}" fill="${MSTYLE.bg}"/>${D.head}${c.innerHTML}${D.leg}</svg>`;
  const cs = getComputedStyle(document.documentElement);   // CSS variables are not available outside the page: resolve them
  return out.replace(/var\((--[a-z0-9-]+)\)/gi, (m, v) => cs.getPropertyValue(v).trim() || "#888888"); };
let downloadSVG = function () { const out = mapSVGText();
  const blob = new Blob([out], { type: "image/svg+xml" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `nz-water-map-${MAPV.fill}-${new Date().toISOString().slice(0, 10)}.svg`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); toastMsg("SVG exported");
};
// preview while Export settings is open: title above and legend below the crop area (or inside the view's edges)
function drawDecor() { const svg = $("#mv-map svg"); if (!svg) return; let g = svg.querySelector("#ms-decor");
  if (!MSP.open) { if (g) g.remove(); return; }
  if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "ms-decor"; g.style.pointerEvents = "none"; } svg.appendChild(g);
  const W = +MSTYLE.width || 1600, crop = cropNow(); let b = crop ? crop.slice() : vbOf(svg).slice(); let D = exportDecor(b, W);
  if (!crop) { b = [b[0], b[1] + D.top * D.u, b[2], b[3] - (D.top + D.bottom) * D.u]; D = exportDecor(b, W); }
  g.innerHTML = D.head + D.leg; }
// ---- crop area: placed on the map from the export settings (draw by dragging; drag inside it to move); the export uses it
const MCROP = { edit: false, drag: null };
const cropNow = () => MSTYLE.crop && MSTYLE.crop.layout === MAPV.layout ? MSTYLE.crop.box : null;
const svgXY = (svg, e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const r = p.matrixTransform(svg.getScreenCTM().inverse()); return [r.x, r.y]; };
function drawCrop() { const svg = $("#mv-map svg"); if (!svg) return; let g = svg.querySelector("#ms-crop"); const b = cropNow();
  if (!b && !MCROP.edit) { if (g) g.remove(); return; }
  if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "ms-crop"; svg.appendChild(g); } else svg.appendChild(g);
  const vb = vbOf(svg); g.style.pointerEvents = MCROP.edit ? "auto" : "none";
  g.innerHTML = b ? `<path d="M${vb[0] - vb[2] * 5},${vb[1] - vb[3] * 5}h${vb[2] * 11}v${vb[3] * 11}h${-vb[2] * 11}Z M${b[0]},${b[1]}v${b[3]}h${b[2]}v${-b[3]}Z" fill="#000" fill-opacity="${MCROP.edit ? 0.35 : 0.15}" fill-rule="evenodd" style="pointer-events:none"/>`
    + `<rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" fill="transparent" stroke="#e34948" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" style="cursor:${MCROP.edit ? "move" : "default"}"/>` : "";
  let bar = $("#ms-cropbar"); if (MCROP.edit && !bar) { $("#mv-map").insertAdjacentHTML("afterbegin", `<div id="ms-cropbar" class="row small" style="position:absolute;left:8px;top:8px;z-index:3;gap:6px;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:4px 8px"><span>Drag to draw the export area; drag inside it to move it.</span><button class="btn primary" type="button" data-mscropdone style="padding:0 8px">Done</button></div>`); $("#mv-map").style.position = "relative"; }
  if (!MCROP.edit && bar) bar.remove(); }
{ const f = dynLayers; dynLayers = function (svg, box) { f(svg, box); drawCrop(); try { drawDecor(); } catch (_) {}
    if (svg && svg.isConnected) { svg.setAttribute("font-family", MSTYLE.labelFont); svg.style.background = MSTYLE.bg; } }; }
document.addEventListener("pointerdown", (e) => { if (!MCROP.edit || e.button !== 0) return; const svg = e.target.closest && e.target.closest("#mv-map svg"); if (!svg) return;
  e.stopPropagation(); e.preventDefault(); const p = svgXY(svg, e), b = cropNow();
  MCROP.drag = b && p[0] >= b[0] && p[0] <= b[0] + b[2] && p[1] >= b[1] && p[1] <= b[1] + b[3] ? { mode: "move", p, b: b.slice() } : { mode: "draw", p };
  try { svg.setPointerCapture(e.pointerId); } catch (_) {} }, true);
document.addEventListener("pointermove", (e) => { const d = MCROP.drag; if (!d) return; const svg = $("#mv-map svg"); if (!svg) return; const p = svgXY(svg, e);
  const box = d.mode === "move" ? [d.b[0] + p[0] - d.p[0], d.b[1] + p[1] - d.p[1], d.b[2], d.b[3]] : [Math.min(d.p[0], p[0]), Math.min(d.p[1], p[1]), Math.abs(p[0] - d.p[0]), Math.abs(p[1] - d.p[1])];
  if (box[2] > 0 && box[3] > 0) { MSTYLE.crop = { layout: MAPV.layout, box }; drawCrop(); } }, true);
document.addEventListener("pointerup", () => { if (MCROP.drag) { MCROP.drag = null; store.set("map-style", JSON.stringify(MSTYLE)); } }, true);
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return;
  if (t.closest("[data-mscrop]")) { e.preventDefault(); MCROP.edit = true;
    if (!cropNow()) { const svg = $("#mv-map svg"), vb = vbOf(svg); MSTYLE.crop = { layout: MAPV.layout, box: [vb[0] + vb[2] * 0.1, vb[1] + vb[3] * 0.1, vb[2] * 0.8, vb[3] * 0.8] }; }
    drawCrop(); msPanel(true); return; }
  if (t.closest("[data-mscropdone]")) { MCROP.edit = false; store.set("map-style", JSON.stringify(MSTYLE)); drawCrop(); msPanel(true); return; }
  if (t.closest("[data-mscropclear]")) { delete MSTYLE.crop; store.set("map-style", JSON.stringify(MSTYLE)); drawCrop(); msPanel(true); } }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && MCROP.edit && !(e.target && e.target.matches && e.target.matches("input,select,textarea"))) { MCROP.edit = false; drawCrop(); msPanel(true); } });
// the settings: a crop section; the export uses the crop area (else the current view) and leaves the crop overlay out
{ const f = exportDialogHTML; exportDialogHTML = function () { const b = cropNow();
    return f().replace('<b class="small" style="display:block;margin-top:8px">File</b>', `<b class="small" style="display:block;margin-top:8px">Export area</b>
      <p class="small muted" style="margin:2px 0">${b ? MCROP.edit ? "Drag on the map to draw it; drag inside it to move it; then Done." : "A crop area is placed on the map (red dashed box)." : "No crop area: the current view is exported."}</p>
      <div class="row" style="gap:6px"><button class="btn" type="button" data-mscrop>${MCROP.edit ? "Placing…" : b ? "Adjust crop area on the map" : "Place a crop area on the map"}</button>${b ? '<button class="btn" type="button" data-mscropclear>Clear crop</button>' : ""}</div>
      <b class="small" style="display:block;margin-top:8px">File</b>`); }; }
{ const f = mapSVGText; mapSVGText = function () { const svg = $("#mv-map svg"), b = cropNow(); if (!svg || !b) return f();
    const keep = svg.getAttribute("viewBox"), g = svg.querySelector("#ms-crop"); if (g) g.remove();
    svg.setAttribute("viewBox", b.join(" ")); try { return f(); } finally { svg.setAttribute("viewBox", keep); drawCrop(); } }; }
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.msannot) return; const k = t.dataset.msannot, a = (Array.isArray(MSTYLE.annot) ? MSTYLE.annot : []).filter((x) => x !== k);
  if (t.checked) a.push(k); MSTYLE.annot = a; msSave(); });
// ---- description under the map (and at the foot of the export): where the figures come from. Automatic from the statistics
// shown (levels, annotations, radar wedges), or written by hand (MSTYLE.footnote); "Automatic" goes back to the generated text.
const SRC_EXTRA = { meters: "council and water provider documents on smart meter deployments", rates: "council and water provider charging documents for residential water charges" };
function statsInUse(radar) { if (radar) return MAPV.axes.map(fillOf).filter((x) => x[3]); const ks = new Set([MAPV.fill, MAPV.fill2, MAPV.fill3, MAPV.layout === "carto" ? MAPV.taSize : null].filter(Boolean));
  for (const k of (Array.isArray(MSTYLE.annot) ? MSTYLE.annot : [])) ks.add(k);
  if (MAPV.layout !== "carto" && MAPV.glyph === "radar") for (const k of MAPV.axes) ks.add(k);
  return FILLS.filter((x) => x[3] && ks.has(x[0])); }
function autoFootnote(radar) {
  const stats = statsInUse(radar), keys = new Set(stats.flatMap((x) => [].concat(x[4] || [])));
  if (radar || MAPV.layers.has("suburbs") || MAPV.layout !== "carto") keys.add("linz_suburbs");
  const names = [...keys].map((k) => SRC[k] ? SRC[k][0] : SRC_EXTRA[k]).filter(Boolean);
  const census = stats.some((x) => FILL_GROUP(x) === "Census"), img = keys.has("imagery"), carto = !radar && MAPV.layout === "carto";
  const parts = [`Sources: ${names.join("; ") || "LINZ NZ Suburbs and Localities"}.`];
  if (census) parts.push(`Census figures are Stats NZ's${MAPV.year ? ` ${MAPV.year}` : ""} counts${carto ? " for each territory, and for suburbs from the Statistical Area 2 areas they overlap" : ", for suburbs from the Statistical Area 2 areas they overlap"}.`);
  if (carto) parts.push("Water service areas (territories) are unnamed and numbered in the study's order; their values are territory figures where published, otherwise means over their suburbs weighted by residential sections. Area positions are schematic, not geographic.");
  if (img) parts.push("Pools and garden area are estimated from aerial imagery by automated detection with sampled human and AI review, and may miss or misclassify some features.");
  if (radar) parts.push("Each wedge's reach is 20% plus 80% of the suburb's position among the suburbs shown for that statistic (rank or value, as set on the map).");
  if (keys.has("meters") || keys.has("rates")) parts.push("Water service figures are territory-level and apply to every suburb in the territory.");
  const per = periodsNote(radar, stats, keys); if (per) parts.push(per);
  parts.push(`Stats NZ, LINZ and Open-Meteo data are used under CC BY 4.0. Full references, including each council's and provider's documents: ${BIB_URL}. Prepared ${new Date().toISOString().slice(0, 10)} with NZ Suburb Water Profiles.`);
  return parts.join(" "); }
const footnote = () => (MSTYLE.footnote || "").trim() || autoFootnote();
function footHTML() { const auto = !(MSTYLE.footnote || "").trim();
  return `<div class="row" style="justify-content:space-between;align-items:baseline;gap:6px;margin-top:8px"><b class="small">Description</b><span class="small muted">${auto ? "automatic: follows the statistics shown · edit to write your own" : `written by hand · <button type="button" class="btn" data-msfootauto style="padding:0 6px;font-size:11px">Automatic</button>`}</span></div>
    <textarea id="mv-foot" rows="2" style="width:100%;font:inherit;font-size:12px;resize:vertical" aria-label="Description under the map (also in the export)">${esc(footnote())}</textarea>`; }
function drawFoot() { const map = $("#mv-map"); if (!map) return; let el = $("#mv-desc");
  if (!el) { el = document.createElement("div"); el.id = "mv-desc"; const cap = map.parentElement && map.parentElement.querySelector("p.small.muted"); (cap || map).after(el); }
  if (document.activeElement && document.activeElement.id === "mv-foot") return; el.innerHTML = footHTML(); }
{ const f = legendHTML; legendHTML = function () { f(); try { drawFoot(); } catch (_) {} }; }
document.addEventListener("change", (e) => { if (!e.target || e.target.id !== "mv-foot") return; const v = e.target.value.trim();
  MSTYLE.footnote = v && v !== autoFootnote() ? v : ""; store.set("map-style", JSON.stringify(MSTYLE)); drawFoot(); });
document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("[data-msfootauto]")) { MSTYLE.footnote = ""; store.set("map-style", JSON.stringify(MSTYLE)); drawFoot(); } });
// wrap text to lines of about n characters
const wrapText = (t, n) => { const out = []; let line = ""; for (const w of t.split(/\s+/)) { if ((line + " " + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + " " + w).trim(); } if (line) out.push(line); return out; };
// ---- radar chart as its own SVG: one chart, a spoke per statistic selected on the map (the Display levels' statistics, the
// size statistic and annotations, in that order; with fewer than 3, the radar wedges' statistics), and a line per water service
// area (territory) joining its values. Each value is the area's own figure (territory figures, or the section-weighted mean of
// its suburbs), placed among the areas shown by the statistic's scale (rank, linear or log). Areas unnamed, numbered as on the map.
// the target's statistics from the map: the annotated statistics first, in the order of the annotation lines (so their
// numbers run 1, 2, 3 … down each annotation), then the levels' statistics not annotated
function radarStats() { const ks = [];
  for (const k of (Array.isArray(MSTYLE.annot) ? MSTYLE.annot : [])) if (statOf(k) && !ks.includes(k)) ks.push(k);
  for (const id of ["fill", "edge", "wsa", "size"]) { const L0 = LV(id), k = L0 && lvOn(id) && L0.get(); if (k && statOf(k) && !ks.includes(k)) ks.push(k); }
  if (ks.length < 3) for (const k of MAPV.axes) if (statOf(k) && !ks.includes(k)) ks.push(k);   // too few: add the radar wedges' statistics after them
  return ks.map(statOf); }
const AREA_COL = ["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"];
const TG_PALETTES = { dark2: ["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"], set2: ["#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3", "#a6d854", "#ffd92f", "#e5c494", "#b3b3b3"],
  tableau: ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7"], slate: ["#5f7480", "#8aa3b0", "#3e5562", "#a9b8c0", "#6f8f7f", "#2f3e46", "#94a89a", "#c3ccd1"] };
const tgOpt = () => MSTYLE.target || (MSTYLE.target = {});
// the data behind the targets: the statistics (chosen in the panel, or the map's levels and annotations), the water service
// areas shown (or those chosen), each area's values, and one scale per statistic across all of them (so the mini targets are
// comparable: the same scale for every area)
function targetData() { const TG = tgOpt(), AREA_COL = TG_PALETTES[TG.palette] || TG_PALETTES.dark2;
  const axes = Array.isArray(TG.stats) && TG.stats.length ? TG.stats.map(statOf).filter(Boolean) : radarStats(); if (axes.length < 3) throw new Error("choose at least 3 statistics (Target chart → Statistics, or levels and annotations on the map)");
  const cells = carto().cells.filter((c) => (!Array.isArray(TG.areas) || !TG.areas.length || TG.areas.includes(c.code)) && axes.some((a) => finite(taValue(a, c.code, c.subs)))).sort((p, q) => p.rank - q.rank);
  if (!cells.length) throw new Error("no water service areas with data");
  const vals = cells.map((c) => axes.map((a) => { const v = taValue(a, c.code, c.subs); return finite(v) ? v : null; }));
  const norm = axes.map((a, j) => { const v = vals.map((r) => r[j]).filter((x) => x != null).sort((p, q) => p - q); if (!v.length) return () => null;
    // from 0 (default): wedge length in proportion to the value (statistics with negative values keep their lowest)
    const mode = (TG.scales || {})[a[0]] || (TG.scale && TG.scale !== "map" ? TG.scale : null) || (MAPV.scaleOf || {})[a[0]] || (MAPV.stretch === "rank" ? "rank" : "linear"), lo = TG.zero !== false ? Math.min(0, v[0]) : v[0], hi = v[v.length - 1];
    if (mode === "rank") return (x) => x == null ? null : v.length < 2 ? 0.5 : v.filter((y) => y < x).length / (v.length - 1);
    if (mode === "log") { const sh = lo <= 0 ? 1 - lo : 0, g = (x) => Math.log(x + sh); return (x) => x == null ? null : hi > lo ? (g(x) - g(lo)) / (g(hi) - g(lo)) : 0.5; }
    return (x) => x == null ? null : hi > lo ? (x - lo) / (hi - lo) : 0.5; });
  const ts = cells.map((c, i) => norm.map((fn, j) => fn(vals[i][j])));
  // each wedge's legend colour: the colour its value has on the map, from the level showing that statistic (none: not on a
  // colour level), as the annotation squares
  const legendCol = (f, v) => { if (v == null || !finite(v)) return null;
    if (lvOn("fill") && LV("fill").get() === f[0]) return colourOf(v, scaleFor(f)); if (lvOn("edge") && LV("edge").get() === f[0]) return col2(v); if (lvOn("wsa") && LV("wsa").get() === f[0]) return col3(v); return null; };
  const own = (a, t) => { const k = (TG.schemes || {})[a[0]]; const st = k && SCHEMES[k] && SCHEMES[k][1]; return st && t != null ? interp(st, t) : null; };
  const wcols = (TG.colour || "legend") === "legend" ? cells.map((c, i) => axes.map((a, j) => legendCol(a, vals[i][j]) || own(a, ts[i][j]))) : cells.map(() => null);
  // each statistic's spectrum (its map level's ramp, else its own scheme): wedges are filled with it from the centre (lowest)
  // to the rim (highest), so a short wedge shows the low end and a full one the whole spectrum
  const rampFor = (a) => { for (const [id, st] of [["fill", RAMP], ["edge", ORANGE], ["wsa", GREEN]]) if (lvOn(id) && LV(id).get() === a[0]) return a[5] && id === "fill" ? DIV : st; const k = (TG.schemes || {})[a[0]]; return k && SCHEMES[k] && SCHEMES[k][1] || null; };
  const wramps = (TG.colour || "legend") === "legend" && TG.gradient !== false ? axes.map(rampFor) : axes.map(() => null);
  return { TG, axes, cells, vals, ts, wcols, wramps, col: (i) => TG.colour === "single" ? (TG.single || "#5f7480") : AREA_COL[i % AREA_COL.length] }; }
// the wedge label: the statistic's number (its id in the key and in annotations) or its short name
// statistic ids are letters (A, B, C …), so they don't clash with the water service areas' numbers (T1, T2 …)
const statLetter = (j) => { let s = "", n = j; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };
const wedgeLabels = (axes) => tgVal("wedgeLabel", "id") === "name" ? axes.map(axisName) : axes.map((_, j) => statLetter(j));
// the id of a statistic among the target's statistics (for annotations), while the target panel is open
function tgIdOf(key) { if (typeof TGP !== "object" || !(TGP.open || tgOpt().onMap === true)) return null; try { const T = tgOpt(), ks = Array.isArray(T.stats) && T.stats.length ? T.stats : radarStats().map((f) => f[0]); const i = ks.indexOf(key); return i >= 0 ? i + 1 : null; } catch (_) { return null; } }
const axisName = (a) => (typeof ANN_SHORT === "object" && ANN_SHORT[a[0]]) || a[1].replace(/\s*\(.*\)\s*$/, "");
const axisUnit = (a) => { const u = ((a[1].match(/\(([^)]*)\)\s*$/) || [])[1] || "").replace(/^mean,?\s*/, ""); return /1 = yes/.test(u) ? "" : u; };
// one mini target: a wedge per statistic (the first centred at 12 o'clock), banded in thirds, a pale hollow centre, each
// wedge filled from the centre to the area's value (heavier arc at the value), faint chevrons outward, a dashed empty wedge
// where there is no value, and the wedge numbers round the rim (sizes in the units given)
let TG_GID = 0;
function miniTarget(cx, cy, R, ts, col, o) { o = o || {}; const n = ts.length, U = 2 * Math.PI / n, f2d = (v) => +(+v).toFixed(2), P = (r, a) => [f2d(cx + Math.cos(a) * r), f2d(cy + Math.sin(a) * r)];
  const R0 = R * Math.max(0.05, Math.min(0.6, MSTYLE.radarHole === "" || MSTYLE.radarHole == null ? 0.3 : +MSTYLE.radarHole)), FOP = MSTYLE.radarFill === "" || MSTYLE.radarFill == null ? 0.35 : +MSTYLE.radarFill;
  const bands = o.bands == null || o.bands === "" ? 1 : +o.bands, ink = o.ink || "#333", bg = o.bg || "#fff", muted = "#8a8a8a", sw = o.sw || 1;
  const a0 = (j) => -Math.PI / 2 - U / 2 + j * U, rr = (t) => R0 + (R - R0) * (0.04 + 0.96 * t);
  const ann = (r1, r2, b0, b1) => { const lg = b1 - b0 > Math.PI ? 1 : 0, [x1, y1] = P(r2, b0), [x2, y2] = P(r2, b1), [x3, y3] = P(r1, b1), [x4, y4] = P(r1, b0); return `M${x1},${y1}A${f2d(r2)},${f2d(r2)} 0 ${lg} 1 ${x2},${y2}L${x3},${y3}A${f2d(r1)},${f2d(r1)} 0 ${lg} 0 ${x4},${y4}Z`; };
  // the wedges' outer edge (the arc at each value) and the target's outer ring: automatic, one colour, or none (Target chart panel)
  const EM = tgVal("edgeMode", "auto"), EC = tgVal("edgeColour", "#333333"), EW = Math.max(0, +tgVal("edgeW", 1)), RM = tgVal("ringMode", "auto"), RC = tgVal("ringColour", "#333333");
  let h = "";
  for (let j = 0; j < n; j++) for (let k = 1; k <= 3; k++) h += `<path d="${ann(rr((k - 1) / 3), rr(k / 3), a0(j), a0(j + 1))}" fill="${muted}" fill-opacity="${f2d((k % 2 ? 0.06 : 0.11) * bands)}" stroke="${bg}" stroke-width="${f2d(1.5 * sw)}"/>`;
  ts.forEach((t, j) => { const b0 = a0(j) + U * 0.04, b1 = a0(j + 1) - U * 0.04, bm = (b0 + b1) / 2;
    if (t == null) { h += `<path d="${ann(R0, R, b0, b1)}" fill="none" stroke="${col}" stroke-opacity=".4" stroke-width="${f2d(sw)}" stroke-dasharray="${f2d(3 * sw)} ${f2d(3 * sw)}"/>`; return; }
    const r = rr(t), [p1, q1] = P(r, b0), [p2, q2] = P(r, b1);
    // a wedge in its legend colour (the value's colour on the map) where it has one: drawn solid, outlined in ink so pale
    // colours stay visible; else in the area's colour at the fill opacity
    const lc = o.wedgeCols && o.wedgeCols[j], rp = o.wedgeRamps && o.wedgeRamps[j], edge = lc || rp ? ink : col; let wc = lc || col;
    if (rp) { const gid = "tgr" + (++TG_GID), off = (u) => f2d(rr(u) / R);   // a radial gradient over the target: the spectrum from the band floor to the rim
      h += `<defs><radialGradient id="${gid}" gradientUnits="userSpaceOnUse" cx="${f2d(cx)}" cy="${f2d(cy)}" r="${f2d(R)}"><stop offset="${off(0)}" stop-color="${rp[0]}"/>${rp.map((c, q) => `<stop offset="${off(q / (rp.length - 1))}" stop-color="${c}"/>`).join("")}</radialGradient></defs>`;
      wc = `url(#${gid})`; }
    const solid = !!(lc || rp);
    h += `<path d="${ann(R0, r, b0, b1)}" fill="${wc}" fill-opacity="${solid ? 1 : FOP}" stroke="${edge}" stroke-opacity="${solid ? 0.35 : 0.8}" stroke-width="${f2d(sw)}"/>${EM === "none" ? "" : `<path d="M${p1},${q1}A${f2d(r)},${f2d(r)} 0 0 1 ${p2},${q2}" fill="none" stroke="${EM === "colour" ? EC : solid ? ink : col}" stroke-opacity="${EM === "colour" ? 1 : solid ? 0.7 : 1}" stroke-width="${f2d(2.4 * EW * sw)}"/>`}`;
    if (MSTYLE.radarChevrons !== false) for (let k = 1; k <= 2; k++) { const rc = R0 + (R - R0) * (0.15 + 0.7 * k / 3), sz = R * 0.07 * (0.7 + 0.5 * k / 2), da = Math.min((b1 - b0) * 0.3, sz * 0.9 / rc), [ax, ay] = P(rc - sz * 0.5, bm - da), [tx, ty] = P(rc + sz * 0.5, bm), [ex, ey] = P(rc - sz * 0.5, bm + da);
      h += `<path d="M${ax},${ay}L${tx},${ty}L${ex},${ey}" fill="none" stroke="${ink}" stroke-opacity="${f2d(0.4 * (0.2 + 0.8 * t))}" stroke-width="${f2d(1.2 * sw)}" stroke-linecap="round" stroke-linejoin="round"/>`; } });
  h += `${RM === "none" ? "" : `<circle cx="${f2d(cx)}" cy="${f2d(cy)}" r="${f2d(R)}" fill="none" stroke="${RM === "colour" ? RC : ink}" stroke-opacity="${RM === "colour" ? 1 : 0.3}" stroke-width="${f2d(sw * (RM === "colour" ? Math.max(0, +tgVal("ringW", 1)) : 1))}"/>`}<circle cx="${f2d(cx)}" cy="${f2d(cy)}" r="${f2d(R0)}" fill="#e9edf2" stroke="${ink}" stroke-opacity=".25" stroke-width="${f2d(sw)}"/>`;
  if (o.numbers || o.wedgeLabels) { const fs = o.numSize || R * 0.16, labs = o.wedgeLabels || ts.map((_, j) => statLetter(j)), tx = o.text || ((x, y, size, t, anchor) => `<text x="${x}" y="${y}" font-size="${f2d(size)}" font-family="${esc(o.font || "sans-serif")}" fill="${ink}" fill-opacity=".8" text-anchor="${anchor}" dominant-baseline="middle">${esc(t)}</text>`);
    for (let j = 0; j < n; j++) { const am = a0(j) + U / 2, c = Math.cos(am), anchor = c > 0.3 ? "start" : c < -0.3 ? "end" : "middle", [x, y] = P(R + fs * (anchor === "middle" ? 0.8 : 0.5), am); h += tx(x, y, fs, labs[j], anchor); } }
  if (o.label) { const fs = o.labelSize || R * 0.22; h += `<text x="${f2d(cx)}" y="${f2d(cy + R + (o.numbers || o.wedgeLabels ? (o.numSize || R * 0.16) * 1.6 : 0) + fs * 1.1)}" font-size="${f2d(fs)}" font-family="${esc(o.font || "sans-serif")}" font-weight="600" fill="${ink}" text-anchor="middle">${esc(o.label)}</text>`; }
  return h; }
// the export: the header and subheader (each its own; empty means none), a key of the numbered statistics, then a mini
// target per water service area on the same scales, in a grid
async function targetSVG() { if (!BATCH.tas) BATCH.tas = await q(sb.rpc("ta_outlines", { p_tol: 200 }));
  const T = targetData(), TG = T.TG, lf = +MSTYLE.radarLegendSize || 13, tf = +MSTYLE.radarTextSize || 14, tsz = +tgVal("titleSize", 0) || +MSTYLE.titleSize || 28, ssz = +tgVal("subtitleSize", 0) || +MSTYLE.subtitleSize || 15;
  const ff = MSTYLE.legendFont, ink = MSTYLE.titleColour, W = Math.max(500, Math.min(3000, +TG.width || 1000)), MR = Math.max(30, Math.min(300, +TG.miniR || 70));
  const TT = TG.titleShow === false ? "" : TG.title == null ? MSTYLE.title : TG.title, TS = TG.subtitleShow === false ? "" : TG.subtitle == null ? MSTYLE.subtitle : TG.subtitle;
  let h = "", y = 16;
  if (TT) { y += tsz; h += `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${esc(MSTYLE.titleFont)}" font-size="${tsz}" font-weight="700" fill="${ink}">${esc(TT)}</text>`; y += tsz * 0.3; }
  if (TS) { y += ssz * 1.2; h += `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${esc(MSTYLE.titleFont)}" font-size="${ssz}" fill="${ink}" fill-opacity=".8">${esc(TS)}</text>`; }
  // key: a small target with the wedge numbers, beside the list of statistics (and their units)
  if (TG.key !== false) { y += 14; const kr = Math.max(28, lf * 2.6), kx = 16 + kr + lf * 1.5, ky = y + kr + lf * 1.2;
    h += miniTarget(kx, ky, kr, T.axes.map(() => 0.66), "#9aa5ad", { numbers: true, numSize: lf * 0.9, font: ff, ink, bg: MSTYLE.bg, bands: TG.bands });
    const rampOf = (a) => { for (const [id, st] of [["fill", RAMP], ["edge", ORANGE], ["wsa", GREEN]]) if (lvOn(id) && LV(id).get() === a[0]) return a[5] && id === "fill" ? DIV : st; const k = (TG.schemes || {})[a[0]]; return k && SCHEMES[k] && SCHEMES[k][1]; };
    let ly = y + lf * 0.8; T.axes.forEach((a, j) => { ly += lf * 1.35; const rp = (TG.colour || "legend") === "legend" ? rampOf(a) : null, sx = kx + kr + lf * 2.5;
      if (rp) h += `<defs><linearGradient id="tgk${j}">${rp.map((c, q) => `<stop offset="${q / (rp.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient></defs><rect x="${sx - lf * 2.1}" y="${ly - lf * 0.75}" width="${lf * 1.7}" height="${lf * 0.8}" fill="url(#tgk${j})" stroke="${ink}" stroke-opacity=".3" stroke-width="0.6"/>`;
      h += `<text x="${sx}" y="${ly}" font-family="${esc(ff)}" font-size="${lf}" fill="${ink}"><tspan font-weight="600">${statLetter(j)}</tspan>  ${esc(axisName(a))}${TG.units !== false && axisUnit(a) ? ` <tspan fill-opacity=".7">(${esc(axisUnit(a))})</tspan>` : ""}</text>`; });
    if (TG.ringLabels !== false) { ly += lf * 1.35; h += `<text x="${kx + kr + lf * 2.5}" y="${ly}" font-family="${esc(ff)}" font-size="${lf * 0.85}" fill="${ink}" fill-opacity=".65">Bands: thirds of the range${TG.zero !== false ? " from 0 to the highest" : ""} among the areas shown${TG.scale && TG.scale !== "map" ? ` (${TG.scale})` : ""}.</text>`; }
    y = Math.max(ky + kr + lf * 1.5, ly + lf); }
  const wl = +tgVal("wedgeSize", 0) || tf * 0.75, wname = tgVal("wedgeLabel", "id") === "name" ? Math.max(...T.axes.map((a) => axisName(a).length)) * wl * 0.55 : wl, lab = tf, cellW = 2 * MR + Math.max(24, wname * 2 + wl), cellH0 = 2 * MR + wl * 2.4 + lab * 1.4, cellH = cellH0 + tf * 0.8, cols = Math.max(1, Math.floor((W - 32) / cellW)), x0 = (W - Math.min(cols, T.cells.length) * cellW) / 2;
  T.cells.forEach((c, i) => { const cx = x0 + (i % cols) * cellW + cellW / 2, cy = y + 12 + Math.floor(i / cols) * cellH + MR + tf * 1.2;
    h += miniTarget(cx, cy, MR, T.ts[i], T.col(i), { wedgeCols: T.wcols[i], wedgeRamps: T.wramps, wedgeLabels: wedgeLabels(T.axes), numSize: +tgVal("wedgeSize", 0) || tf * 0.75, label: taName(c.rank), labelSize: lab, font: ff, ink, bg: MSTYLE.bg, bands: TG.bands }); });
  const H = Math.round(y + 12 + Math.ceil(T.cells.length / cols) * cellH + 8);
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="${MSTYLE.bg}"/>${h}</svg>`;
  const cs = getComputedStyle(document.documentElement); out = out.replace(/var\((--[a-z0-9-]+)\)/gi, (m, v) => cs.getPropertyValue(v).trim() || "#888888");
  return { out, areas: T.cells.length, stats: T.axes.length }; }
async function downloadRadarSVG() { const r = await targetSVG(); const blob = new Blob([r.out], { type: "image/svg+xml" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `nz-water-target-${new Date().toISOString().slice(0, 10)}.svg`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); toastMsg(`Target chart exported (${r.areas} water service areas, ${r.stats} statistics)`); return r.out; }
// (the target chart has its own panel: Export → Target chart…)
// ---- Copy LaTeX table / Copy BibTeX for the data map and the region view.
// Data map: the statistics shown (levels, annotations; at least the area fill) per water service area (no-map view: unnamed,
// numbered as on the map) or per suburb (map view). Region view: the same statistics per suburb of the region (the chosen
// suburbs, if any). BibTeX: the sources of the data shown, or every source in the database (the source list, each provider's
// water charges page, each smart meter deployment's documents).
function shownStats() { const st = statsInUse(); return st.length ? st : [fillOf(MAPV.fill)].filter((x) => x && x[3]); }
const cellOf = (f, v) => finite(v) ? String(+(+v).toFixed(f[2] ?? 2)) : "";
// island of a point (NZTM), by the same rule as the no-map view: north of Cook Strait, or the lower North Island east of it
const islandAt = (x, y) => y > 5500000 || (x > 1720000 && y > 5350000 && x < 2100000) ? "North Island" : "South Island";
const islandOfSub = (s) => { try { const [x, y] = centroid(s); return isFinite(x) && isFinite(y) ? islandAt(x, y) : ""; } catch (_) { return ""; } };
const byIsland = (a, b) => (a[0] === b[0] ? 0 : a[0] === "North Island" ? -1 : 1);
function mapTable() { const stats = shownStats();
  if (MAPV.layout === "carto") { const C = carto(), cells = C.cells.slice().sort((a, b) => a.rank - b.rank);
    // pivoted: a column per water service area (North Island first, then in number order), a row per statistic
    const cs = cells.slice().sort((a, b) => (a.isl === b.isl ? a.rank - b.rank : a.isl === "N" ? -1 : 1));
    return { caption: "Water service areas: " + stats.map((f) => f[1]).join(", "), head: ["Statistic"].concat(cs.map((c) => taName(c.rank))), nums: [false].concat(cs.map(() => true)),
      rows: [["Island"].concat(cs.map((c) => c.isl === "N" ? "North" : "South")), ["Suburbs"].concat(cs.map((c) => String(c.subs.length)))].concat(stats.map((f) => [f[1]].concat(cs.map((c) => cellOf(f, taValue(f, c.code, c.subs)))))),
      notes: ["Water service areas (territories) are unnamed and numbered in the study's order; values are territory figures where published, otherwise means over their suburbs weighted by residential sections."], stats, tas: cells.map((c) => c.code) }; }
  const subs = allSubs().filter(({ s }) => typeof resident !== "function" || resident(s));
  return { caption: "Suburbs: " + stats.map((f) => f[1]).join(", "), head: ["Island", "Region", "Suburb"].concat(stats.map((f) => f[1])), nums: [false, false, false].concat(stats.map(() => true)),
    rows: subs.map(({ s, g }) => [islandOfSub(s), g.label || "", s.name].concat(stats.map((f) => cellOf(f, f[3](s))))).sort((a, b) => byIsland(a, b) || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2])), notes: [], stats,
    tas: [...new Set(subs.map(({ s, g }) => taOfSub(s, g)).filter(Boolean))] }; }
function regionTable() { const k = RGV.k, g = D.regions[k]; if (!g) throw new Error("no region open"); const stats = shownStats(), ch = rgChosen(k);
  const subs = g.suburbs.filter((s) => !ch.size || ch.has(s.linz_id));
  return { caption: `${regLabel ? regLabel(k, g.label) : g.label}: ${ch.size ? "chosen suburbs" : "suburbs"}`, head: ["Island", "Suburb"].concat(stats.map((f) => f[1])), nums: [false, false].concat(stats.map(() => true)),
    rows: subs.map((s) => [islandOfSub(s), s.name].concat(stats.map((f) => cellOf(f, f[3](s))))).sort((a, b) => byIsland(a, b) || a[1].localeCompare(b[1])), notes: [], stats, tas: [...new Set(subs.map((s) => taOfSub(s, g)).filter(Boolean))] }; }
// BibTeX
// BibTeX. Names in their official form with macrons, written as LaTeX accents ({\=a}) so they print and sort correctly
// (Ō sorts under O). Years are the document's (from its address where it shows one; otherwise n.d.), never the access year
// for a dated publication; the access date goes in note (apalike doesn't print urldate). Links that can't be cited (login
// pages, folders) are left out with a comment saying why; archive copies cite the original with the archive link in note;
// documents that look like proposals or news are flagged in note.
const MACRON_NAMES = [["Kapiti", "Kāpiti"], ["Taupo", "Taupō"], ["Whangarei", "Whangārei"], ["Opotiki", "Ōpōtiki"], ["Otorohanga", "Ōtorohanga"], ["Whakatane", "Whakatāne"],
  ["Manawatu", "Manawatū"], ["Rangitikei", "Rangitīkei"], ["Kaikoura", "Kaikōura"], ["Tamaki", "Tāmaki"], ["Waitaha", "Waitaha"], ["Pa\\b", "Pā"]];
const officialName = (t) => MACRON_NAMES.reduce((s, [a, b]) => s.replace(new RegExp("\\b" + a + (a.endsWith("\\b") ? "" : "\\b"), "g"), b), String(t || ""));
const texAcc = (t) => String(t).replace(/–/g, "--").replace(/[āēīōūĀĒĪŌŪ]/g, (c) => `{\\=${"aeiouAEIOU"["āēīōūĀĒĪŌŪ".indexOf(c)]}}`);
const bibEsc = (t) => texAcc(String(t ?? "").replace(/[{}]/g, "").replace(/([&%#_$])/g, "\\$1"));
const asciiKey = (t) => String(t).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
function bibEntry(key, f) { return `@misc{${key},\n${Object.entries(f).filter(([, v]) => v).map(([k, v]) => `  ${k.padEnd(12)} = {${v}}`).join(",\n")}\n}`; }
const SRC_AUTH = (k) => /^linz|^imagery$/.test(k) ? "{Toit{\\=u} Te Whenua Land Information New Zealand}" : /^cen_|^sa2$/.test(k) ? "{Stats NZ Tatauranga Aotearoa}" : k === "openmeteo" ? "Zippenfenig, Patrick" : "{Unknown}";
// a source's year as published: Stats NZ 2023 Census tables (released 2024); SA2 2023 boundaries (2023); LINZ layers and the
// imagery are updated continually (the access year, said so in note); Open-Meteo's software record (2023)
const SRC_YEAR = (k, now) => /^cen_/.test(k) ? "2024" : k === "sa2" ? "2023" : k === "openmeteo" ? "2023" : now;
const SRC_NOTE = (k, today) => (/^cen_/.test(k) ? "2023 Census. " : /^linz|^imagery$/.test(k) ? "Dataset updated continually. " : k === "openmeteo" ? "Historical Weather API, ERA5 reanalysis data (see Hersbach et al., 2020). " : "") + `Licensed under CC BY 4.0. Accessed ${today}`;
const NEWS = [["nzherald.co.nz", "{NZ Herald}"], ["stuff.co.nz", "{Stuff}"], ["rnz.co.nz", "{RNZ}"], ["odt.co.nz", "{Otago Daily Times}"], ["valleyprofile", "{Valley Profile}"], ["sunlive.co.nz", "{SunLive}"], ["localmatters", "{Local Matters}"], ["nzdoctor", "{NZ Doctor}"]];
// what an address is: citable or not, the original behind an archive copy, the publisher for news, a proposal flag, its year
function srcInfo(url) { let u = String(url || "").trim(), archive = null; const m = u.match(/^https?:\/\/web\.archive\.org\/web\/\d+[a-z_]*\/(.+)$/i); if (m) { archive = u; u = m[1].replace(/^(https?:)\/+/i, "$1//"); }
  const low = u.toLowerCase(), path = low.replace(/[?#].*$/, ""), file = decodeURIComponent(path.split("/").pop() || "");
  const bad = /login\.aspx|\/login\b|signin|sharepoint\.com\/.*\/forms\//.test(low) ? "a login page that readers can't reach" : /(document-?library|\/folder|\/documents\/?$|\/files\/?$)/.test(path) && !/\.\w{2,4}$/.test(path) ? "a folder, not a document" : null;
  const news = NEWS.find(([d]) => low.includes(d)), proposal = /consult|proposed|proposal|draft|agenda|minutes|submission|have-your-say|\bnews\b|media-release/.test(low) || !!news;
  const yrs = (file + " " + path).match(/(?:19|20)\d\d/g), yNow = new Date().getFullYear(), year = yrs ? String(Math.min(...yrs.map(Number).filter((y) => y >= 1990 && y <= yNow).concat([9999]))).replace("9999", "") : "";
  // a title from the file name, when the name says what the document is (at least three words); otherwise the caller describes it
  let title = /\.(pdf|docx?|xlsx?)$/.test(file) ? file.replace(/\.(pdf|docx?|xlsx?)$/, "").replace(/(\d)-(\d)/g, "$1–$2").replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim() : "";
  if ((title.match(/[a-z]{2,}/gi) || []).length < 3) title = ""; else title = title.charAt(0).toUpperCase() + title.slice(1);
  return { url: u, archive, bad, news: news ? news[1] : null, proposal, year: year || "n.d.", title }; }
const orgOfTa = (code, fallback) => { const w = (D.water_rates || []).find((x) => x.TA_CODE === code && x.name); return officialName((w && w.name) || fallback || ""); };
// the curated bibliography (docs/citations.bib, corrected by the author; keys unchanged): parsed once into entries with their
// "% CHECK" comments and section; matched by key (source list, rates_<provider>) or by address (meters, rates)
const normUrl = (u) => String(u || "").trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase();
// the archived source bibliography itself (Zenodo), cited in LaTeX tables' source notes
const HAMMOND2026 = String.raw`@misc{hammond2026sources,
  author       = {Hammond, Rory},
  title        = {{Explore NZ Suburb Water: source bibliography for New Zealand suburb-level water-demand variables}},
  year         = {2026},
  howpublished = {Dataset. Zenodo},
  doi          = {10.5281/zenodo.24856529},
  note         = {\url{https://doi.org/10.5281/zenodo.24856529}}
}`;
let CITES = null;
function cites() { if (CITES) return CITES; CITES = { head: [], list: [], byKey: {}, byUrl: {} };
  const txt = typeof CITATIONS_BIB === "string" ? CITATIONS_BIB : ""; let sec = "", check = [], i = 0, started = false;
  const lines = txt.split("\n");
  while (i < lines.length) { const l = lines[i];
    if (/^@\w+\{/.test(l)) { started = true; const key = l.replace(/^@\w+\{/, "").replace(/,\s*$/, "").trim(); const body = [l]; let depth = (l.match(/\{/g) || []).length - (l.match(/\}/g) || []).length; i++;
      while (i < lines.length && depth > 0) { body.push(lines[i]); depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length; i++; }
      const text = body.join("\n"), urls = [...text.matchAll(/\\url\{([^}]+)\}/g)].map((m) => m[1]);
      const e = { key, text, check: check.slice(), sec, urls }; CITES.list.push(e); CITES.byKey[key] = e; for (const u of urls) { const nu = normUrl(u); if (!CITES.byUrl[nu]) CITES.byUrl[nu] = e; } check = []; continue; }
    const m = l.match(/^%\s*---\s*(.+?)\s*---/); if (m) sec = m[1];
    else if (/^%\s*CHECK/.test(l)) check.push(l);
    else if (!started && /^%/.test(l) && l.trim() !== "%") CITES.head.push(l);
    i++; }
  return CITES; }
// fallback keys for sources not in the curated file (the original scheme, so later curation keeps them)
const oldKey = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
function bibOf(all, ctx) { const C = cites(), today = new Date().toISOString().slice(0, 10), year = today.slice(0, 4), picked = new Set(), gen = [], skipped = [], keys = new Set(C.list.map((e) => e.key));
  const pick = (e) => { if (e) picked.add(e); return !!e; };
  const uniq = (k) => { let x = k, i = 2; while (keys.has(x)) x = k + (i++); keys.add(x); return x; };
  const srcKeys = all ? Object.keys(SRC) : [...new Set(["linz_suburbs"].concat((ctx.stats || []).flatMap((f) => [].concat(f[4] || []))))].filter((k) => SRC[k]);
  for (const k of srcKeys) if (!pick(C.byKey[k])) gen.push(bibEntry(uniq(k), { author: SRC_AUTH(k), title: `{${bibEsc(SRC[k][0])}}`, year: SRC_YEAR(k, year), howpublished: `\\url{${SRC[k][1]}}`, note: SRC_NOTE(k, today) }));
  if (srcKeys.includes("openmeteo") && C.byKey.munozsabater2021) pick(C.byKey.munozsabater2021);   // ERA5-Land (Open-Meteo's best match mixes ERA5 and ERA5-Land)
  if (srcKeys.includes("openmeteo") && C.byKey.hersbach2020) pick(C.byKey.hersbach2020);   // the ERA5 data behind Open-Meteo
  else if (srcKeys.includes("openmeteo")) gen.push("% CHECK hersbach2020: added for the ERA5 data behind Open-Meteo; check against Open-Meteo's citation guidance.\n" + bibEntry(uniq("hersbach2020"), { author: "Hersbach, Hans and Bell, Bill and Berrisford, Paul and others", title: "{The ERA5 global reanalysis}", journal: "Quarterly Journal of the Royal Meteorological Society", year: "2020", volume: "146", number: "730", pages: "1999--2049", doi: "10.1002/qj.3803" }).replace("@misc", "@article"));
  const usesRates = all || (ctx.stats || []).some((f) => [].concat(f[4] || []).includes("rates")), usesMeters = all || (ctx.stats || []).some((f) => [].concat(f[4] || []).includes("meters"));
  if (usesRates) for (const w of (D.water_rates || [])) { if (!w.source || (!all && !(ctx.tas || []).includes(w.TA_CODE))) continue;
    const key = "rates_" + String(w.PROVIDER || "").toLowerCase(); if (pick(C.byKey[key + "_2627"]) || pick(C.byKey[key]) || pick(C.byUrl[normUrl(w.source)]) || keys.has(key) && gen.some((g) => g.includes("{" + key + ","))) continue;
    const I = srcInfo(w.source), org = officialName(w.name || w.PROVIDER); if (I.bad) { skipped.push(`${org}, water charges: ${I.url} is ${I.bad}`); continue; }
    gen.push(bibEntry(uniq(key), { author: I.news || `{${bibEsc(org)}}`, title: `{${bibEsc(I.title || (I.news ? "News report on " + org + " water charges" : "Water charges, " + org))}}`, year: I.year, howpublished: `\\url{${I.url}}`,
      note: [I.news ? `About ${bibEsc(org)}` : "", I.proposal ? "Proposed or reported charges, not an adopted rates resolution" : "", I.archive ? `Archived copy: \\url{${I.archive}}` : "", `Accessed ${w.DATE_EST || today}`].filter(Boolean).join(". ") })); }
  if (usesMeters) { const done = new Set();
    for (const r of (MD.rows || [])) { if (!all && !(ctx.tas || []).includes(r.ta_code)) continue;
      for (const x of Object.values(r.sources || {})) { if (!x || !x.url || x.grade === "manual") continue; const I = srcInfo(x.url), nu = normUrl(x.url);
        if (pick(C.byUrl[nu]) || pick(C.byUrl[normUrl(I.url)]) || done.has(nu)) continue; done.add(nu);
        const org = orgOfTa(r.ta_code, r.provider); if (I.bad) { skipped.push(`${org}, smart meters: ${I.url} is ${I.bad}`); continue; }
        gen.push(bibEntry(uniq("meters_" + oldKey(r.provider) + "_" + oldKey(x.url.replace(/^https?:\/\/(www\.)?/, "")).slice(0, 16)), { author: I.news || `{${bibEsc(org || r.provider)}}`, title: `{${bibEsc(I.title || `${org} smart water metering: ${r.scheme || r.provider}`)}}`, year: I.year, howpublished: `\\url{${I.url}}`,
          note: [I.news ? `About ${bibEsc(org)}` : "", I.proposal ? "Proposal, agenda or news item" : "", I.archive ? `Archived copy: \\url{${I.archive}}` : "", `Accessed ${today}`].filter(Boolean).join(". ") })); } } }
  // curated entries in the file's order and sections (all of them for "all sources"), then entries not yet curated
  const use = all ? C.list : C.list.filter((e) => picked.has(e)); let out = (C.head.length ? C.head.join("\n") + "\n" : ""), sec = null;
  if (!all) out += `% Sources of the data shown, ${today}.\n`;
  out += "\n% --- The archived source bibliography (cite in tables as \\citet{hammond2026sources}) ---\n" + HAMMOND2026 + "\n";
  for (const e of use) { if (e.sec !== sec) { sec = e.sec; out += `\n% --- ${sec} ---\n`; } out += (e.check.length ? e.check.join("\n") + "\n" : "") + e.text + "\n\n"; }
  if (gen.length || skipped.length) out += `\n% --- Not yet in the curated bibliography (generated: check before use) ---\n` + skipped.map((x) => "% Not included: " + x).join("\n") + (skipped.length ? "\n" : "") + gen.join("\n\n") + "\n";
  return out.replace(/\n{3,}/g, "\n\n"); }
async function copyText(txt, what) { let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch (_) { ok = false; } toastMsg(ok ? what : "Copy failed: the browser blocked clipboard access"); return txt; }
// one Export menu per map: image exports (data map), the data as a LaTeX table, and BibTeX of the sources
function exportMenu(where) { const it = (inner) => `<div style="padding:2px 0">${inner}</div>`, hd = (t) => `<div class="muted small" style="margin:6px 0 2px">${t}</div>`;
  return `<details class="mv-export" style="display:inline-block;position:relative"><summary class="btn" style="list-style:none;cursor:pointer">Export ▾</summary><div class="card" style="position:absolute;z-index:20;right:0;min-width:260px;margin-top:4px;padding:6px 10px;box-shadow:0 4px 16px rgba(0,0,0,.15);text-align:left">
    ${where === "map" ? hd("Image") + it(`<button class="btn" type="button" data-msopen style="width:100%" title="Export this view as an SVG file, with fonts, colours and layout settings">SVG image…</button>`) + it(`<button class="btn" type="button" data-tgopen style="width:100%" title="A target chart of the water service areas: a wedge per statistic, with its own settings and preview">Target chart…</button>`) : ""}
    ${hd("Interactive")}${it(`<button class="btn" type="button" data-htmlexport="${where}" style="width:100%" title="A single HTML file: the map with zoom, pan and hover details, its title, legend and description; opens in any browser, offline">Interactive HTML</button>`)}
    ${hd("Data")}${it(`<button class="btn" type="button" data-tbopen="${where}" style="width:100%" title="The data shown as an SVG table with databars: settings, preview and download">SVG table…</button>`)}${it(`<button class="btn" type="button" data-texcopy="${where}" style="width:100%" title="Copy the data shown as a LaTeX table description (caption, layout, tab-separated rows, notes)">Copy LaTeX table</button>`)}
    ${hd("Sources (BibTeX)")}${it(`<button class="btn" type="button" data-bibcopy="${where}|shown" style="width:100%">Copy sources of the data shown</button>`)}${it(`<button class="btn" type="button" data-bibcopy="${where}|all" style="width:100%">Copy all sources in the database</button>`)}</div></details>`; }
{ const f = rgButtonsHTML; rgButtonsHTML = function () { const h = f(), p = typeof ptProgHTML === "function" ? ptProgHTML() : "", m = " " + exportMenu("region");
    return p && h.endsWith(p) ? h.slice(0, h.length - p.length) + m + p : h + m; }; }
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return; const b = t.closest(".mv-export button"); if (b) { const d = b.closest("details"); if (d) d.open = false; } });
document.addEventListener("click", async (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-texcopy]"))) { e.preventDefault(); try { const T = b.dataset.texcopy === "region" ? regionTable() : mapTable();
      await copyText(texTable(T.caption, T.head, T.rows, T.nums, T.notes), `Copied a LaTeX table: ${T.rows.length} rows × ${T.head.length} columns`); } catch (err) { toastMsg("Copy failed: " + err.message); } return; }
  if ((b = t.closest("[data-bibcopy]"))) { e.preventDefault(); const [where, scope] = b.dataset.bibcopy.split("|"); const d = b.closest("details"); if (d) d.open = false;
    try { if (MD.rows == null && typeof mdLoad === "function") await mdLoad(); const T = scope === "all" ? {} : where === "region" ? regionTable() : mapTable();
      const txt = bibOf(scope === "all", T); await copyText(txt, `Copied ${(txt.match(/^@misc/gm) || []).length} BibTeX entries (${scope === "all" ? "all sources in the database" : "sources of the data shown"})`); } catch (err) { toastMsg("Copy failed: " + err.message); } } });
// the periods behind the figures shown: census year, the months each climate average covers (per water service area in the
// no-map view, when they differ), imagery capture dates, the date charges were in force, and the years of meter deployments
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monTxt = (m) => m ? `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : "";
function periodsNote(radar, stats, keys) {
  const grp = (f) => FILL_GROUP(f), carto = !radar && MAPV.layout === "carto", out = [];
  // the suburbs behind what is shown: per water service area (no-map view) or all suburbs shown
  let groups;
  try { groups = carto ? carto().cells.filter((c) => c.subs.length).sort((a, b) => a.rank - b.rank).map((c) => ({ name: taName(c.rank), subs: c.subs })) : [{ name: "", subs: allSubs().filter(({ s }) => typeof resident !== "function" || resident(s)) }]; } catch (_) { groups = [{ name: "", subs: allSubs() }]; }
  if (stats.some((f) => grp(f) === "Census")) { const ys = [...new Set(allSubs().flatMap(({ s }) => Object.keys(s.census || {})))].sort(); const y = MAPV.year || ys[ys.length - 1] || "2023";
    out.push(`Census figures are from the ${y} Census.`); }
  if (stats.some((f) => grp(f) === "Climate")) {
    const rng = (subs) => { const a = subs.map(({ s }) => s.climate_annual).filter((c) => c && c.from); if (!a.length) return null; const f = a.map((c) => c.from).sort()[0], t = a.map((c) => c.to).sort().pop(); return `${monTxt(f)} to ${monTxt(t)}`; };
    const per = groups.map((g) => [g.name, rng(g.subs)]).filter(([, r]) => r), uniq = [...new Set(per.map(([, r]) => r))];
    if (uniq.length === 1) out.push(`Climate figures are annual means of daily Open-Meteo (ERA5) data from ${uniq[0]}${carto ? " for every water service area shown" : ""}.`);
    else if (uniq.length) out.push(`Climate figures are annual means of daily Open-Meteo (ERA5) data over the months held for each ${carto ? "water service area" : "region"}: ${per.map(([n, r]) => `${n || ""} ${r}`.trim()).join("; ")}.`); }
  if (keys.has("imagery")) { const caps = [...new Set(allSubs().map(({ g }) => g.cap_date).filter(Boolean).map(String))].sort();
    const on = (d) => (/^\d{4}$/.test(d) ? "in " : "on ") + d;
    if (caps.length) out.push(`Aerial imagery was captured ${caps.length === 1 ? on(caps[0]) : "between " + caps[0] + " and " + caps[caps.length - 1]}.`); }
  if (keys.has("rates")) { const t = new Date().toISOString().slice(0, 10);
    // the charges used: each shown territory's charge in force today
    const codes = carto ? (() => { try { return carto().cells.map((c) => c.code); } catch (_) { return []; } })() : [...new Set(allSubs().map(({ s, g }) => taOfSub(s, g)).filter(Boolean))];
    const vf = codes.map((c) => (D.water_rates || []).filter((w) => w.TA_CODE === c && (!w.VALID_FROM || w.VALID_FROM <= t)).map((w) => w.VALID_FROM).filter(Boolean).sort().pop()).filter(Boolean).sort();
    out.push(`Water charges are those in force on ${t}${vf.length ? ` (valid from ${vf[0] === vf[vf.length - 1] ? vf[0] : vf[0] + " to " + vf[vf.length - 1]})` : ""}.`); }
  if (keys.has("meters")) { const ys = (MD.rows || []).flatMap((r) => [r.year_start, r.year_end]).filter((y) => y != null).map(Number).sort((a, b) => a - b);
    if (ys.length) out.push(`Smart meter figures cover deployments from ${ys[0]}${ys[ys.length - 1] !== ys[0] ? " to " + ys[ys.length - 1] : ""}.`); }
  return out.join(" "); }

// ---- Target chart panel (Export → Target chart…): its own settings, a live preview and the download. Opens in the legend
// column like Export settings; settings are kept with the export settings (MSTYLE.target and the radar* sizes).
const TGP = { open: false, t: 0 };
const tgVal = (k, d) => { const v = tgOpt()[k]; return v == null || v === "" ? d : v; };
function tgPanelHTML() {
  const T = tgOpt(), chosen = Array.isArray(T.stats) ? T.stats : [], map = radarStats().map((f) => f[0]);
  let cells = []; try { cells = carto().cells.slice().sort((a, b) => a.rank - b.rank); } catch (_) {}
  const areas = Array.isArray(T.areas) ? T.areas : [];
  const num = (k, label, extra, d, ms) => `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin:2px 10px 2px 0">${label} <input type="number" ${ms ? `data-tgms="${k}"` : `data-tg="${k}"`} value="${esc(ms ? (MSTYLE[k] ?? d) : tgVal(k, d))}" ${extra} style="width:70px"></label>`;
  const chk = (k, label) => `<label class="small" style="display:block"><input type="checkbox" data-tg="${k}" ${tgVal(k, true) !== false ? "checked" : ""}> ${label}</label>`;
  const sel = (k, label, opts, d) => `<label class="small" style="display:block;margin:2px 0">${label} <select data-tg="${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(tgVal(k, d)) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
  return `<div id="tg-panel"><div class="row" style="justify-content:space-between;align-items:center;gap:6px"><b>Target chart</b><button class="btn" type="button" data-tgclose style="padding:0 8px">← Back to legend</button></div>
    <p class="small muted" style="margin:2px 0 8px">A mini target per water service area, all on the same scales; on the map each sits beside its area (drag to move). Clear the header or subheader to leave it out.</p>
    <div id="tg-prev" style="border:1px solid var(--line);border-radius:6px;background:${MSTYLE.bg};min-height:120px;padding:4px"><p class="small muted">Drawing…</p></div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px">
      <div><b class="small">Text</b>
        <label class="small" style="display:block">Header (title) <input type="text" data-tg="title" value="${esc(T.title == null ? (MSTYLE.title || "") : T.title)}" placeholder="(none)" style="width:100%"></label>
        ${chk("titleShow", "Show the header")}
        <label class="small" style="display:block">Subheader (subtitle) <input type="text" data-tg="subtitle" value="${esc(T.subtitle == null ? (MSTYLE.subtitle || "") : T.subtitle)}" placeholder="(none)" style="width:100%"></label>${chk("subtitleShow", "Show the subheader")}
        <div>${num("titleSize", "Title size", 'min="8" max="96"', MSTYLE.titleSize || 28)}${num("subtitleSize", "Subtitle size", 'min="6" max="64"', MSTYLE.subtitleSize || 15)}</div>
        <div>${num("radarTextSize", "Area names and wedge numbers size", 'min="6" max="48"', 14, true)}${num("radarLegendSize", "Legend size", 'min="6" max="48"', 13, true)}</div>
        ${chk("units", "Units in the key")}${chk("ringLabels", "Note on the bands (low, mid, high)")}${chk("key", "Key of the numbered statistics")}</div>
      <div><b class="small">Statistics</b> <span class="small muted">${chosen.length ? `${chosen.length} chosen` : "following the map's levels and annotations"}</span>
        <div style="max-height:150px;overflow:auto;border:1px solid var(--line);border-radius:6px;padding:3px 6px">${[...MAPV.cats].map((g) => { const items = FILLS.filter((x) => x[3] && FILL_GROUP(x) === g); return items.length ? `<div class="muted small" style="margin-top:3px">${esc(g)}</div>${items.map((x) => `<label class="small" style="display:block"><input type="checkbox" data-tgstat="${x[0]}" ${(chosen.length ? chosen.includes(x[0]) : map.includes(x[0])) ? "checked" : ""}> ${esc(x[1])}</label>`).join("")}` : ""; }).join("")}</div>
        ${chosen.length ? '<button class="btn" type="button" data-tgstatsmap style="padding:0 6px;margin-top:3px;font-size:12px">Follow the map again</button>' : ""}</div>
      <div><b class="small">Statistics not on the map</b> <span class="small muted">(not on a map colour level)</span>
        ${(() => { let ax = []; try { ax = Array.isArray(T.stats) && T.stats.length ? T.stats.map(statOf).filter(Boolean) : radarStats(); } catch (_) {}
          const free = ax.filter((a) => !["fill", "edge", "wsa"].some((id) => lvOn(id) && LV(id).get() === a[0])), leg = tgVal("colour", "legend") === "legend";
          return free.length ? free.map((a) => `<div class="small" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:3px 0"><span style="flex:1 1 140px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(statLetter(ax.indexOf(a)))} · ${esc(axisName(a))}</span>
            ${leg ? `<select data-tgscheme="${a[0]}" aria-label="Colour scheme"><option value="">Area colour</option>${Object.entries(SCHEMES).filter(([k]) => k !== "custom").map(([k, [l]]) => `<option value="${k}" ${(T.schemes || {})[a[0]] === k ? "selected" : ""}>${l}</option>`).join("")}</select>` : ""}
            <select data-tgscale="${a[0]}" aria-label="Scale"><option value="">Scale as set</option>${[["rank", "Rank"], ["linear", "Linear"], ["log", "Log"]].map(([k, l]) => `<option value="${k}" ${(T.scales || {})[a[0]] === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>`).join("") : '<span class="small muted">All the target\'s statistics are on map colour levels (their scale is set in the Display panel).</span>'; })()}</div>
      <div><b class="small">Water service areas</b> <span class="small muted">${areas.length ? `${areas.length} chosen` : "all shown"}</span>
        <div style="max-height:110px;overflow:auto;border:1px solid var(--line);border-radius:6px;padding:3px 6px;display:flex;flex-wrap:wrap;gap:2px 10px">${cells.map((c) => `<label class="small"><input type="checkbox" data-tgarea="${esc(c.code)}" ${!areas.length || areas.includes(c.code) ? "checked" : ""}> ${esc(taName(c.rank))}</label>`).join("") || '<span class="small muted">No-map view only</span>'}</div></div>
      <div><b class="small">Scale and shading</b>
        ${sel("scale", "Scale", [["map", "As on the map"], ["rank", "Rank"], ["linear", "Linear"], ["log", "Log"]], "map")}
        ${chk("zero", "Scales start at 0 (linear and log)")}
        ${sel("palette", "Palette", [["dark2", "Dark 2"], ["set2", "Set 2 (soft)"], ["tableau", "Tableau"], ["slate", "Slate"]], "dark2")}
        <div>${num("radarFill", "Fill opacity", 'min="0" max="1" step="0.05"', 0.35, true)}${num("radarHole", "Centre size × radius", 'min="0.05" max="0.6" step="0.05"', 0.3, true)}${num("bands", "Band shading ×", 'min="0" max="3" step="0.1"', 1)}</div>
        <label class="small" style="display:block"><input type="checkbox" data-tgms="radarChevrons" ${MSTYLE.radarChevrons !== false ? "checked" : ""}> Chevrons (direction of higher values)</label></div>
      <div><b class="small">Mini targets</b>
        ${sel("colour", "Colour", [["legend", "Legend colours (each wedge as its value on the map; others by area)"], ["area", "A colour per area (as the palette)"], ["single", "One colour"]], "legend")}${tgVal("colour", "legend") === "legend" ? chk("gradient", "Fill wedges with their spectrum (centre to rim)") : ""}${tgVal("colour", "legend") === "single" ? `<label class="small" style="display:inline-flex;gap:4px;align-items:center">colour <input type="color" data-tg="single" value="${esc(tgVal("single", "#5f7480"))}"></label>` : ""}
        <div>${num("miniR", "Radius in the file (px)", 'min="30" max="300" step="5"', 70)}${num("mapR", "Size on the map × square", 'min="0.1" max="3" step="0.05"', 0.6)}</div>
        <div style="margin:4px 0"><b class="small">Edges</b>
          ${sel("edgeMode", "Wedge outer edge", [["auto", "Automatic (ink on legend colours, else the area colour)"], ["colour", "One colour"], ["none", "None"]], "auto")}
          ${tgVal("edgeMode", "auto") === "none" ? "" : `<div>${tgVal("edgeMode", "auto") === "colour" ? `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">Colour <input type="color" data-tg="edgeColour" value="${esc(tgVal("edgeColour", "#333333"))}"></label>` : ""}${num("edgeW", "Width ×", 'min="0" max="5" step="0.1"', 1)}</div>`}
          ${sel("ringMode", "Outer ring", [["auto", "Automatic (faint ink)"], ["colour", "One colour"], ["none", "None"]], "auto")}
          ${tgVal("ringMode", "auto") === "colour" ? `<div><label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">Colour <input type="color" data-tg="ringColour" value="${esc(tgVal("ringColour", "#333333"))}"></label>${num("ringW", "Width ×", 'min="0" max="5" step="0.1"', 1)}</div>` : ""}</div>
        ${sel("wedgeLabel", "Wedge labels", [["id", "Statistic letter (as in the key and annotations)"], ["name", "Short name"]], "id")}
        <div>${num("wedgeSize", "Wedge label size in the file (px)", 'min="5" max="48"', Math.round((+MSTYLE.radarTextSize || 14) * 0.75))}${num("mapWedgeSize", "on the map × target", 'min="0.05" max="1" step="0.01"', 0.18)}</div>
        ${chk("mapWedges", "Wedge labels on the map")}
        <label class="small" style="display:block"><input type="checkbox" data-tg="onMap" ${tgOpt().onMap === true ? "checked" : ""}> Keep the mini targets on the map after closing this panel (they are then in the SVG export)</label>
        <button class="btn" type="button" data-tgposreset style="padding:0 6px;font-size:12px">Reset positions on the map</button></div>
      <div><b class="small">File</b> ${num("width", "Width (px)", 'min="500" max="3000" step="50"', 1000)}</div></div>
    <div class="row" style="gap:6px;margin-top:10px;position:sticky;bottom:0;background:var(--panel);padding:6px 0"><button class="btn primary" type="button" data-tgdownload>Download target chart (SVG)</button><button class="btn" type="button" data-tgreset>Reset</button></div></div>`; }
async function tgPreview() { const el = $("#tg-prev"); if (!el) return;
  try { if (!BATCH.tas) BATCH.tas = await q(sb.rpc("ta_outlines", { p_tol: 200 })); const r = await targetSVG();
    el.innerHTML = r.out.replace(/^<\?xml[^>]*>\s*/, "").replace("<svg ", '<svg style="width:100%;height:auto;display:block" '); }
  catch (err) { el.innerHTML = `<p class="small muted" style="margin:6px">${esc(err.message)}</p>`; } }
function tgPanel() { const el = $("#mv-legend"); if (!el) return; el.innerHTML = tgPanelHTML(); tgPreview(); }
{ const f = legendHTML; legendHTML = function () { if (TGP.open) { if (!$("#tg-panel")) tgPanel(); return; } return f(); }; }
const tgSave = (redraw) => { store.set("map-style", JSON.stringify(MSTYLE)); clearTimeout(TGP.t); TGP.t = setTimeout(() => { if (redraw) tgPanel(); else tgPreview(); tgMapRedraw(); }, 150); };
const tgMapRedraw = () => { const svg = $("#mv-map svg"); if (svg && BATCH.view && BATCH.view.id === "ovw") dynLayers(svg, BATCH.view.box); };
for (const ev of ["input", "change"]) document.addEventListener(ev, (e) => { const t = e.target; if (!t || !t.closest || !t.closest("#tg-panel") || !t.dataset) return; const T = tgOpt();
  if (t.dataset.tg) { const k = t.dataset.tg; T[k] = t.type === "checkbox" ? t.checked : t.type === "number" ? (t.value === "" ? "" : +t.value) : t.value; return tgSave(ev === "change" && (k === "colour" || k === "wedgeLabel" || k === "edgeMode" || k === "ringMode")); }
  if (t.dataset.tgms) { const k = t.dataset.tgms; MSTYLE[k] = t.type === "checkbox" ? t.checked : (t.value === "" ? "" : +t.value); return tgSave(false); }
  if (ev === "change" && t.dataset.tgscale) { T.scales = T.scales || {}; if (t.value) T.scales[t.dataset.tgscale] = t.value; else delete T.scales[t.dataset.tgscale]; return tgSave(false); }
  if (ev === "change" && t.dataset.tgscheme) { T.schemes = T.schemes || {}; if (t.value) T.schemes[t.dataset.tgscheme] = t.value; else delete T.schemes[t.dataset.tgscheme]; return tgSave(false); }
  if (ev === "change" && t.dataset.tgstat) { const all = [...document.querySelectorAll("#tg-panel [data-tgstat]")].filter((x) => x.checked).map((x) => x.dataset.tgstat); T.stats = all; return tgSave(true); }
  if (ev === "change" && t.dataset.tgarea) { const box = [...document.querySelectorAll("#tg-panel [data-tgarea]")], on = box.filter((x) => x.checked).map((x) => x.dataset.tgarea); T.areas = on.length === box.length ? [] : on; return tgSave(true); } });
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return;
  if (t.closest("[data-tgopen]")) { e.preventDefault(); MSP.open = false; if (typeof TBP === "object" && TBP.open) tbClose(); TGP.open = true; const T0 = tgOpt(); if (T0.title == null) T0.title = MSTYLE.title || ""; if (T0.subtitle == null) T0.subtitle = MSTYLE.subtitle || ""; if (T0.onMap == null) T0.onMap = true; store.set("map-style", JSON.stringify(MSTYLE)); tgPanel(); tgMapRedraw(); const m = $("#datamap"); if (m && m.scrollIntoView) m.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
  if (t.closest("[data-tgclose]")) { TGP.open = false; legendHTML(); tgMapRedraw(); return; }
  if (t.closest("[data-tgposreset]")) { const P = posGet(); P.tg = {}; store.set(posKey(), JSON.stringify(P)); tgMapRedraw(); return; }
  if (t.closest("[data-tgdownload]")) { downloadRadarSVG().catch((err) => toastMsg("Export failed: " + err.message)); return; }
  if (t.closest("[data-tgstatsmap]")) { tgOpt().stats = []; tgSave(true); return; }
  if (t.closest("[data-tgreset]")) { MSTYLE.target = {}; for (const k of ["radarFill", "radarHole", "radarChevrons", "radarTextSize", "radarLegendSize"]) MSTYLE[k] = MSTYLE_DEFAULT[k]; tgSave(true); } });

{ const f = dynLayers; dynLayers = function (svg, box) { f(svg, box); try { tgOnMap(svg); } catch (_) { const g = svg && svg.querySelector("#mv-tg"); if (g) g.innerHTML = ""; } }; }
function tgOnMap(svg) { if (!svg || !svg.isConnected) return; let g = svg.querySelector("#mv-tg");
  if (!(TGP.open || tgOpt().onMap === true) || MAPV.layout !== "carto") { if (g) g.remove(); return; }
  if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "mv-tg"; svg.appendChild(g); }
  const T = targetData(), C = carto(), med = C.cells.map((c) => c.s).sort((a, b) => a - b)[Math.floor(C.cells.length / 2)] || 1, R = med * (+tgVal("mapR", 0.6)), P = posGet().tg || {}, byCode = new Map(C.cells.map((c) => [c.code, c]));
  g.innerHTML = T.cells.map((c0, i) => { const c = byCode.get(c0.code); if (!c) return ""; const o = P[c.code] || [0, 0], cx = c.r[0] + c.r[2] + R * 1.25 + o[0], cy = c.r[1] + c.r[3] / 2 + o[1];
    return `<g data-mvdrag="tg|${esc(c.code)}" style="cursor:move"><title>${esc(taName(c.rank))}</title><circle cx="${cx}" cy="${cy}" r="${R * 1.05}" fill="${MSTYLE.bg}" fill-opacity=".85"/>${miniTarget(cx, cy, R, T.ts[i], T.col(i), { wedgeCols: T.wcols[i], wedgeRamps: T.wramps, ink: MSTYLE.labelColour, bg: MSTYLE.bg, bands: T.TG.bands, sw: R * 0.012, wedgeLabels: tgVal("mapWedges", true) !== false ? wedgeLabels(T.axes) : null, numSize: R * (+tgVal("mapWedgeSize", 0.18)),
      text: (x, y, size, t, anchor) => svgText(x, y, size, t, `text-anchor="${anchor}" dominant-baseline="middle" paint-order="stroke" stroke="${MSTYLE.bg}" stroke-width="3"`, `fill:${MSTYLE.labelColour};font-family:${MSTYLE.labelFont}`) })}</g>`; }).join(""); }
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || t.dataset.msonmap === undefined) return; tgOpt().onMap = t.checked; store.set("map-style", JSON.stringify(MSTYLE)); tgMapRedraw(); });

// ---- SVG table panel (Export → SVG table…): the table of the data shown, formatted with settings; the preview fills the main view
const TBP = { open: false, where: "map", t: 0, fit: true, show: "auto", url: "" };
function tableParts(where) { const T = where === "region" ? regionTable() : mapTable(), pivot = T.head[0] === "Statistic";
  const statFor = (i, j) => pivot ? T.stats[i - 2] : T.stats[j - (T.head.length - T.stats.length)];
  const legendColour = (f, v) => { if (!f || v == null) return null; if (lvOn("fill") && LV("fill").get() === f[0]) return colourOf(v, scaleFor(f)); if (lvOn("edge") && LV("edge").get() === f[0]) return col2(v); if (lvOn("wsa") && LV("wsa").get() === f[0]) return col3(v); return null; };
  const source = `Source: compiled from the sources listed in Hammond (2026), https://doi.org/10.5281/zenodo.24856529; data as displayed on ${new Date().toISOString().slice(0, 10)}.`;
  // transposed, the first column holds what the columns were: providers (water service areas) in the pivot, else statistics
  return { parts: { cap: T.caption, head: T.head, rows: T.rows, nums: T.nums, notes: T.notes, source, transHead: pivot ? "Provider" : "Statistic" }, opts: { byRow: pivot, colour: (i, j, v) => legendColour(statFor(i, j), v) } }; }
const tbOrderKey = (w) => (w || TBP.where) + (TSTYLE.transpose ? "|t" : "");
const tbOrder = (w) => ((TSTYLE.rowOrder || {})[tbOrderKey(w)] || []);
// rows in provider id order (T1, T2, … by number) where the rows are providers, else as listed; or a custom order
const tbRowsAreProviders = (parts, w) => (w || TBP.where) === "map" && (parts.transHead === "Provider" ? !!TSTYLE.transpose : !TSTYLE.transpose);
function tbIdOrder(parts, w) { const L = tableRowLabels(parts); return tbRowsAreProviders(parts, w) ? L.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : L; }
const tbOrderFor = (parts, w) => TSTYLE.rowSort === "custom" && tbOrder(w).length ? tbOrder(w) : tbIdOrder(parts, w);
// the table as drawn everywhere (panel, download, copy, and on the map export): the settings and the row order
const tbTableSVG = (w) => { const { parts, opts } = tableParts(w); return tableSVG(parts, { ...opts, order: tbOrderFor(parts, w) }); };
function tbSVG() { return tbTableSVG(TBP.where); }
// row order: the rows as drawn, dragged (or ▲▼) into the order wanted; saved per table and orientation
function tbRowsHTML() { let labels = [], parts; try { parts = tableParts(TBP.where).parts; labels = tableRowLabels(parts); } catch (_) { return ""; }
  const custom = TSTYLE.rowSort === "custom", prov = tbRowsAreProviders(parts);
  const head = `<label class="small" style="display:block;margin:3px 0">Row order <select data-tbsort><option value="id" ${custom ? "" : "selected"}>${prov ? "Provider id (T1, T2, …)" : "As listed"}</option><option value="custom" ${custom ? "selected" : ""}>Custom (drag to reorder)</option></select></label>`;
  if (!custom) return head;
  const o = tbOrder().length ? tbOrder() : tbIdOrder(parts), pos = new Map(o.map((l, i) => [l, i])), L = labels.map((l, i) => [l, i]).sort((a, b) => (pos.get(a[0]) ?? 1e6 + a[1]) - (pos.get(b[0]) ?? 1e6 + b[1])).map(([l]) => l);
  const list = `<div id="tb-rows" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:6px;padding:2px 4px">${L.map((l, i) => `<div class="small" draggable="true" data-tbrow="${esc(l)}" style="display:flex;align-items:center;gap:4px;padding:2px 0;border-bottom:1px solid var(--line);cursor:grab"><span class="muted" aria-hidden="true">⠿</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l)}</span><button type="button" class="btn" data-tbmove="${i}|-1" ${i ? "" : "disabled"} style="padding:0 5px;font-size:11px" aria-label="Move up">▲</button><button type="button" class="btn" data-tbmove="${i}|1" ${i < L.length - 1 ? "" : "disabled"} style="padding:0 5px;font-size:11px" aria-label="Move down">▼</button></div>`).join("")}</div>
    <div class="row small" style="gap:6px;margin-top:4px"><button type="button" class="btn" data-tbordreset style="padding:0 6px;font-size:11px">Start again from ${prov ? "id order" : "the listed order"}</button><span class="muted">Drag rows, or use ▲▼.</span></div>`;
  return head + list; }
const tbRowList = () => [...document.querySelectorAll("#tb-rows [data-tbrow]")].map((el) => el.dataset.tbrow);
function tbSetOrder(list) { TSTYLE.rowOrder = Object.assign({}, TSTYLE.rowOrder || {}, { [tbOrderKey()]: list }); store.set("table-style", JSON.stringify(TSTYLE)); const el = $("#tb-rowsbox"); if (el) el.innerHTML = tbRowsHTML(); tbPreview(); }
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || t.dataset.tbsort === undefined) return; TSTYLE.rowSort = t.value; store.set("table-style", JSON.stringify(TSTYLE)); const el = $("#tb-rowsbox"); if (el) el.innerHTML = tbRowsHTML(); tbPreview(); });
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-tbmove]"))) { const [i, d] = b.dataset.tbmove.split("|").map(Number), L = tbRowList(), j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; tbSetOrder(L); return; }
  if (t.closest("[data-tbordreset]")) { const o = Object.assign({}, TSTYLE.rowOrder || {}); delete o[tbOrderKey()]; TSTYLE.rowOrder = o; store.set("table-style", JSON.stringify(TSTYLE)); const el = $("#tb-rowsbox"); if (el) el.innerHTML = tbRowsHTML(); tbPreview(); } });
{ let drag = null;
  document.addEventListener("dragstart", (e) => { const r = e.target && e.target.closest && e.target.closest("#tb-rows [data-tbrow]"); if (!r) return; drag = r; r.style.opacity = ".5"; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.dataset.tbrow); } catch (_) {} });
  document.addEventListener("dragover", (e) => { if (!drag) return; const r = e.target && e.target.closest && e.target.closest("#tb-rows [data-tbrow]"); if (!r || r === drag) return; e.preventDefault();
    const bb = r.getBoundingClientRect(); r.parentNode.insertBefore(drag, e.clientY > bb.top + bb.height / 2 ? r.nextSibling : r); });
  document.addEventListener("dragend", () => { if (!drag) return; drag.style.opacity = ""; drag = null; tbSetOrder(tbRowList()); }); }
// the map export with the table beside it (above, below, left or right), each as a nested SVG on one canvas
const svgSize = (t) => { const m = /viewBox="([^"]+)"/.exec(t); const v = m ? m[1].split(/[ ,]+/).map(Number) : [0, 0, 100, 100]; const w = /<svg[^>]*\swidth="([\d.]+)"/.exec(t), h = /<svg[^>]*\sheight="([\d.]+)"/.exec(t); return [w ? +w[1] : v[2], h ? +h[1] : v[3]]; };
const svgAt = (t, x, y, w, h) => t.replace(/^<\?xml[^>]*>\s*/, "").replace(/^<svg\b([^>]*)>/, (m, a) => `<svg${a.replace(/\s(width|height|x|y)="[^"]*"/g, "")} x="${tbn(x)}" y="${tbn(y)}" width="${tbn(w)}" height="${tbn(h)}">`);
function withTable(mapT, tabT) { const S = TSTYLE, [mw, mh] = svgSize(mapT), [tw0, th0] = svgSize(tabT), k = +S.mapScale > 0 ? +S.mapScale : mw / 1000, tw = tw0 * k, th = th0 * k, g = +S.mapGap || 0, pos = S.mapPos || "below";
  const side = pos === "left" || pos === "right", W = side ? mw + g + tw : Math.max(mw, tw), H = side ? Math.max(mh, th) : mh + g + th;
  const al = (room, size) => S.mapAlign === "center" ? (room - size) / 2 : S.mapAlign === "end" ? room - size : 0;
  const mx = pos === "left" ? tw + g : side ? 0 : al(W, mw), my = pos === "above" ? th + g : side ? al(H, mh) : 0;
  const tx = pos === "right" ? mw + g : pos === "left" ? 0 : al(W, tw), ty = pos === "below" ? mh + g : pos === "above" ? 0 : al(H, th);
  const bg = typeof MSTYLE === "object" && MSTYLE.bg ? MSTYLE.bg : "#ffffff";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tbn(W)} ${tbn(H)}" width="${tbn(W)}" height="${tbn(H)}"><rect width="${tbn(W)}" height="${tbn(H)}" fill="${bg}"/>${svgAt(mapT, mx, my, mw, mh)}${svgAt(tabT, tx, ty, tw, th)}</svg>`; }
{ const f = mapSVGText; mapSVGText = function () { const m = f(); if (!TSTYLE.onMap) return m; try { return withTable(m, tbTableSVG("map")); } catch (_) { return m; } }; }

const TB_FONTS = [["Arial, Helvetica, sans-serif", "Arial / Helvetica"], ["'Helvetica Neue', Helvetica, Arial, sans-serif", "Helvetica Neue"], ["Verdana, Geneva, sans-serif", "Verdana"], ["'Trebuchet MS', sans-serif", "Trebuchet"], ["Calibri, Carlito, sans-serif", "Calibri"],
  ["'Times New Roman', Times, serif", "Times"], ["Georgia, serif", "Georgia"], ["Garamond, 'EB Garamond', serif", "Garamond"], ["'Courier New', monospace", "Courier"], ["system-ui, sans-serif", "System (varies)"]];
function tbPanelHTML() { const S = TSTYLE, sel = (k, label, opts) => `<label class="small" style="display:block;margin:3px 0">${label} <select data-tb="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(S[k]) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
  const chk = (k, label) => `<label class="small" style="display:block"><input type="checkbox" data-tb="${k}" ${S[k] ? "checked" : ""}> ${label}</label>`, num = (k, label, extra) => `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin:2px 10px 2px 0">${label} <input type="number" data-tb="${k}" value="${esc(S[k])}" ${extra} style="width:64px"></label>`;
  const col = (k, label) => `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">${label} <input type="color" data-tb="${k}" value="${esc(S[k])}"></label>`;
  const AL = [["left", "Left"], ["center", "Centre"], ["right", "Right"]], sec = (t, body, open) => `<details ${open ? "open" : ""} style="border-top:1px solid var(--line);padding-top:4px"><summary class="small"><b>${t}</b></summary>${body}</details>`;
  return `<div id="tb-panel"><div class="row" style="justify-content:space-between;align-items:center;gap:6px"><b>SVG table</b><button class="btn" type="button" data-tbclose style="padding:0 8px">← Back${TBP.where === "map" ? " to legend" : ""}</button></div>
    <p class="small muted" style="margin:2px 0 6px">${TBP.where === "region" ? "The region's suburbs" : "The data map's table"}: the same rows as Copy LaTeX table. The preview is in the main view.</p>
    <div style="display:flex;flex-direction:column;gap:6px">
      ${TBP.where === "map" ? sec("Map SVG", `${chk("onMap", "Add the table to the map SVG export")}<div style="${S.onMap ? "" : "opacity:.5"}">${sel("mapPos", "Position", [["below", "Below the map"], ["right", "Right of the map"], ["left", "Left of the map"], ["above", "Above the map"]])}${sel("mapAlign", "Align", [["start", "Start (left / top)"], ["center", "Centre"], ["end", "End (right / bottom)"]])}<div>${num("mapScale", "Scale × (0 = with the map width)", 'min="0" max="8" step="0.1"')}${num("mapGap", "Gap (px)", 'min="0" max="400" step="4"')}</div></div>`, true) : ""}
      ${sec("Shape", `${chk("transpose", "Transpose (rows ↔ columns)")}<div>${num("maxColW", "Max column width (px, 0 = auto)", 'min="0" max="600" step="10"')}${num("rowH", "Row height ×", 'min="0.6" max="4" step="0.1"')}</div>${sel("headRot", "Header text", [["0", "Horizontal (wraps)"], ["45", "Rotated 45°"], ["90", "Vertical (90°)"]])}${chk("wrap", "Wrap long cell text (else cut short)")}
        <p class="small muted" style="margin:2px 0 0">Longer and thinner: set a max column width, turn headers vertical, put data labels above the bars, or transpose.</p>`, true)}
      ${sec("Rows", `<label class="small" style="display:block;margin:3px 0">First column header <input type="text" data-tb="firstHead" value="${esc(S.firstHead || "")}" placeholder="${esc((() => { try { const { parts } = tableParts(TBP.where); return S.transpose ? parts.transHead : parts.head[0]; } catch (_) { return ""; } })())}" style="width:150px"></label><div id="tb-rowsbox">${tbRowsHTML()}</div>`, true)}
      ${sec("Text", `${sel("font", "Body font", TB_FONTS)}${sel("hfont", "Header font", [["", "Same as body"], ...TB_FONTS])}${sel("capFont", "Caption font", [["", "Same as header"], ...TB_FONTS])}<div>${num("fs", "Body size (px)", 'min="6" max="28" step="0.5"')}${num("hfs", "Header size (0 = body)", 'min="0" max="32" step="0.5"')}</div>${chk("hbold", "Bold header")}${chk("thousands", "Thousands separators")}`, true)}
      ${sec("Notes below the table", `${chk("showSource", "Source note (Hammond 2026 citation and date)")}${chk("showNotes", "Explanatory notes (how values are made, bar scale)")}`, true)}
      ${sec("Alignment", `${sel("alignText", "Text cells", AL)}${sel("alignNum", "Numbers and labels on bars", AL)}${sel("alignHead", "Header", [["auto", "Automatic (follows the column)"], ...AL])}${sel("alignCap", "Caption", [["left", "Left"], ["center", "Centre"], ["none", "None (no caption)"]])}`)}
      ${sec("Bars", `${chk("bars", "Databars on number columns")}${sel("label", "Data labels", [["right", "Beside the bar"], ["above", "Above the bar"], ["inside", "Inside the bar"], ["none", "None"]])}${sel("scale", "Bar scale", [["auto", "Automatic"], ["column", "Per column"], ["row", "Per row"], ["table", "Whole table"]])}${sel("barColour", "Bar colour", [["legend", "Legend colours (else one colour)"], ["neutral", "One colour"]])}<div>${num("barW", "Bar width", 'min="16" max="300" step="4"')}${col("neutral", "One colour")}</div>`)}
      ${sec("Style", `${col("header", "Header")}${chk("zebra", "Zebra rows")}${chk("groups", "Group lines (repeated first column)")}`)}</div>
    <div class="row" style="gap:6px;margin-top:10px;position:sticky;bottom:0;background:var(--panel);padding:6px 0;flex-wrap:wrap"><button class="btn primary" type="button" data-tbsave>Download SVG table</button><button class="btn" type="button" data-tbcopy>Copy SVG</button>${TBP.where === "map" && S.onMap ? '<button class="btn" type="button" data-tbmapsave>Download map + table</button>' : ""}<button class="btn" type="button" data-tbreset>Reset</button></div></div>`; }
// the preview: over the map in the main view, drawn as an image so it looks exactly like the file
function tbHost() { return TBP.where === "map" ? ($("#mv-map") || {}).parentElement : $("#rg-map"); }
function tbMain() { const host = tbHost(); if (!host) return null; let el = host.querySelector(":scope > #tb-main");
  if (!el) { host.style.position = "relative"; el = document.createElement("div"); el.id = "tb-main"; el.style.cssText = "position:absolute;inset:0;min-height:460px;z-index:6;background:var(--panel,#fff);border:1px solid var(--line);border-radius:8px;display:flex;flex-direction:column;overflow:hidden"; host.appendChild(el); }
  return el; }
function tbPreview() { const el = tbMain(); if (!el) return; const both = TBP.where === "map" && TSTYLE.onMap && TBP.show !== "table";
  let svg = "", err = ""; try { svg = both ? mapSVGText() : tbSVG(); } catch (x) { err = x.message; }
  if (TBP.url) URL.revokeObjectURL(TBP.url); TBP.url = svg ? URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })) : "";
  const [w] = svg ? svgSize(svg) : [0];
  el.innerHTML = `<div class="row small" style="gap:10px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--line);flex-wrap:wrap"><b>Preview</b>${TBP.where === "map" && TSTYLE.onMap ? `<label><input type="radio" name="tbshow" data-tbshow="both" ${both ? "checked" : ""}> Map + table</label><label><input type="radio" name="tbshow" data-tbshow="table" ${both ? "" : "checked"}> Table only</label>` : ""}<label><input type="checkbox" data-tbfit ${TBP.fit ? "checked" : ""}> Fit to view</label><span class="muted">${w ? Math.round(w) + " px wide" : ""}</span></div>
    <div style="flex:1;overflow:auto;padding:10px;background:repeating-conic-gradient(#f3f4f6 0 25%, #fff 0 50%) 0 0/16px 16px">${err ? `<p class="small muted">${esc(err)}</p>` : `<img id="tb-prev" alt="SVG table preview" src="${TBP.url}" style="display:block;margin:0 auto;${TBP.fit ? "max-width:100%;max-height:100%;" : ""}">`}</div>`; }
// settings: in the legend column (data map), or a floating side panel where there is none (region view)
function tbPanel() { let el = TBP.where === "map" ? $("#mv-legend") : null;
  if (!el) { el = $("#tb-float"); if (!el) { el = document.createElement("div"); el.id = "tb-float"; el.className = "card"; el.style.cssText = "position:fixed;right:12px;top:70px;bottom:12px;width:min(380px,92vw);overflow:auto;z-index:50;box-shadow:0 6px 24px rgba(0,0,0,.2)"; document.body.appendChild(el); } }
  el.innerHTML = tbPanelHTML(); tbPreview(); }
function tbClose() { TBP.open = false; const fl = $("#tb-float"); if (fl) fl.remove(); const m = $("#tb-main"); if (m) m.remove(); if (TBP.url) { URL.revokeObjectURL(TBP.url); TBP.url = ""; } if (TBP.obs) { TBP.obs.disconnect(); TBP.obs = null; } }
{ const f = legendHTML; legendHTML = function () { if (TBP.open && TBP.where === "map") { if (!$("#tb-panel")) tbPanel(); else if (!$("#tb-main")) tbPreview(); return; } return f(); }; }
for (const ev of ["input", "change"]) document.addEventListener(ev, (e) => { const t = e.target; if (!t || !t.closest || !t.dataset) return;
  if (t.dataset.tbshow) { TBP.show = t.dataset.tbshow; tbPreview(); return; } if (t.dataset.tbfit !== undefined) { TBP.fit = t.checked; tbPreview(); return; }
  if (!t.closest("#tb-panel") || !t.dataset.tb) return; const k = t.dataset.tb;
  TSTYLE[k] = t.type === "checkbox" ? t.checked : t.type === "number" ? (t.value === "" ? TSTYLE_DEFAULT[k] : +t.value) : t.value; store.set("table-style", JSON.stringify(TSTYLE)); clearTimeout(TBP.t);
  TBP.t = setTimeout(() => { if ((k === "onMap" || k === "transpose") && ev === "change") tbPanel(); else tbPreview(); }, 120); });
document.addEventListener("click", async (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-tbopen]"))) { e.preventDefault(); MSP.open = false; if (typeof TGP === "object") TGP.open = false; TBP.open = true; TBP.where = b.dataset.tbopen; TBP.show = "auto";
    tbPanel(); if (!TBP.obs) { TBP.obs = new MutationObserver(() => { if (TBP.open && !$("#tb-main") && tbHost()) { clearTimeout(TBP.t2); TBP.t2 = setTimeout(() => TBP.open && !$("#tb-main") && tbPreview(), 50); } }); TBP.obs.observe(document.body, { childList: true, subtree: true }); }
    const m = TBP.where === "map" ? $("#datamap") : $("#rgmap"); if (m && m.scrollIntoView) m.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
  if (t.closest("[data-tbclose]")) { const map = TBP.where === "map"; tbClose(); if (map) legendHTML(); return; }
  if (t.closest("[data-tbsave]")) { try { saveSVGText(tbSVG(), (TBP.where === "region" ? "region" : "map") + "-table.svg"); toastMsg("SVG table saved"); } catch (err) { toastMsg("Export failed: " + err.message); } return; }
  if (t.closest("[data-tbmapsave]")) { try { downloadSVG(); } catch (err) { toastMsg("Export failed: " + err.message); } return; }
  if (t.closest("[data-tbcopy]")) { let ok = false; try { await navigator.clipboard.writeText(tbSVG()); ok = true; } catch (_) {} toastMsg(ok ? "SVG copied" : "Copy failed: the browser blocked clipboard access"); return; }
  if (t.closest("[data-tbreset]")) { for (const k of Object.keys(TSTYLE)) delete TSTYLE[k]; Object.assign(TSTYLE, TSTYLE_DEFAULT); store.set("table-style", "{}"); tbPanel(); } });

// ---- exploded regions (geographic map; docs/SPEC.md §111): pieces of the map drawn as clipped copies of the whole map (every layer:
// territories, suburbs, glyphs, dots, labels), moved out from the centre (New Zealand's or its island's) or into a column beside it,
// and enlarged. Pieces: each regional council, or this study's area as one inset. Shape: the region's outline, or a rectangular
// panel with a background and frame. The map's own content moves into <defs> (#mv-all) so the layers keep drawing into it; the
// national map stays in place (or as a faint ghost), with leader lines from where each piece is and its name. While exploded the
// copies don't take clicks; the export keeps the same markup.
Object.assign(MSTYLE_DEFAULT, { subLabelPx: 12, exBlow: true, exBlowScale: 4, exBlowDx: 0.6, exBlowDy: 0, explode: false, exPieces: "regions", exPlace: "radial", exShape: "outline", exDist: 0.35, exCentre: "nz", exScale: 1, exEqual: 0, exInsetH: 0.5,
  exGhost: 0.15, exLeaders: true, exLabels: true, exLabelSize: 1, exLabelColour: "#333333", exOnly: "all", exOutline: "#5b6470", exOutlineW: 1, exSizeBy: "none" });
for (const [k, v] of Object.entries(MSTYLE_DEFAULT)) if (MSTYLE[k] === undefined && /^ex[A-Z]|^explode$|^subLabelPx$/.test(k)) MSTYLE[k] = v;
const exOn = () => !!MSTYLE.explode && MAPV.layout === "geo";
const exBoxOf = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
// the pieces, with where each goes: r.b its box (svg units, y down), r.nb where it is drawn, r.s its scale
function exRegions() { const st = studyOf_(), inStudy = (c) => st && (st.ta_codes || []).includes(c), tasAll = (BATCH.tas || []).filter((t) => t.geom && t.geom.coordinates && t.geom.coordinates.length && !["067", "999"].includes(t.code));
  const nzB = mapBox(tasAll.map((t) => t.geom.coordinates)), piece = (name, tas, b, study) => { const cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2;
    return { name, tas, b, cx, cy, area: Math.max(1, b[2] * b[3]), north: -cy > 5500000 || (cx > 1720000 && -cy > 5350000 && cx < 2100000), study }; };
  let R = [];
  if (MSTYLE.exPieces === "study") { const tas = tasAll.filter((t) => inStudy(t.code)), subs = allSubs(); if (!tas.length && !subs.length) return [];
    const b0 = subs.length ? mapBox(subs.map(({ s }) => s.geom)) : mapBox(tas.map((t) => t.geom.coordinates)); R = [piece(st ? st.name : "Study area", tas, b0, true)]; }
  else { const by = new Map(); for (const t of tasAll) if (t.rc) (by.get(t.rc) || by.set(t.rc, []).get(t.rc)).push(t);
    R = [...by.entries()].map(([name, tas]) => piece(name, tas, mapBox(tas.map((t) => t.geom.coordinates)), tas.some((t) => inStudy(t.code)))); }
  if (!R.length) return [];
  const all = MSTYLE.exPieces === "study" ? [piece("NZ", tasAll, nzB, false)] : R, cen = (L) => { const w = L.reduce((t, r) => t + r.area, 0) || 1; return [L.reduce((t, r) => t + r.cx * r.area, 0) / w, L.reduce((t, r) => t + r.cy * r.area, 0) / w]; };
  const C = { nz: cen(all), N: cen(all.filter((r) => r.north).length ? all.filter((r) => r.north) : all), S: cen(all.filter((r) => !r.north).length ? all.filter((r) => !r.north) : all) };
  const med = R.map((r) => r.area).sort((a, b) => a - b)[Math.floor(R.length / 2)], D = +MSTYLE.exDist || 0, K = Math.max(0.1, +MSTYLE.exScale || 1), E = Math.max(0, Math.min(1, +MSTYLE.exEqual || 0));
  // size by a characteristic (the suburbs' Size by, or one chosen here): each region's drawn area in proportion to its total over its
  // suburbs, the densest region at full size (as the suburbs are sized); regions without suburbs loaded keep their real size
  const szKey = MSTYLE.exSizeBy === "map" ? MAPV.sizeBy : MSTYLE.exSizeBy, sz = MSTYLE.exPieces !== "study" && SIZES.find((x) => x[0] === szKey && x[2]);
  if (sz) { const rcOf = new Map((BATCH.tas || []).map((t) => [t.code, t.rc])), tot = new Map();
    for (const { s, g } of allSubs()) { const rc = rcOf.get(taOfSub(s, g)); if (rc) tot.set(rc, (tot.get(rc) || 0) + Math.max(0, +sz[2](s) || 0)); }
    for (const r of R) { const v = tot.get(r.name); r.dens = v > 0 ? Math.sqrt(v / r.area) : null; }
    const mx = Math.max(0, ...R.map((r) => r.dens || 0)); for (const r of R) r.sf = r.dens && mx ? Math.max(0.12, r.dens / mx) : 1; }
  const pad = (b, k) => [b[0] - b[2] * k, b[1] - b[3] * k, b[2] * (1 + 2 * k), b[3] * (1 + 2 * k)], boxed = MSTYLE.exShape === "box";
  for (const r of R) { r.moves = MSTYLE.exPieces === "study" || MSTYLE.exOnly !== "study" || r.study; r.pb = boxed ? pad(r.b, 0.06) : r.b; }
  const M = R.filter((r) => r.moves);
  if (MSTYLE.exPlace === "right" || MSTYLE.exPlace === "left") {   // a column beside New Zealand, in north-to-south order, each fitted to its slot
    const H = nzB[3], slot = H / Math.max(1, M.length), hh = Math.min(slot * 0.92, H * Math.max(0.05, +MSTYLE.exInsetH || 0.5)), gap = nzB[2] * Math.max(0, D) * 0.3 + nzB[2] * 0.06;
    M.slice().sort((a, b) => a.cy - b.cy).forEach((r, i) => { r.s = Math.min(hh / r.pb[3], (nzB[2] * 1.2) / r.pb[2]) * K * (r.sf || 1); const w = r.pb[2] * r.s, h = r.pb[3] * r.s, y = nzB[1] + slot * i + (slot - h) / 2;
      const x = MSTYLE.exPlace === "right" ? nzB[0] + nzB[2] + gap : nzB[0] - gap - w; r.nb = [x, y, w, h]; r.tx = x - r.pb[0] * r.s; r.ty = y - r.pb[1] * r.s; }); }
  else for (const r of M) { const c = MSTYLE.exCentre === "island" ? C[r.north ? "N" : "S"] : C.nz;
    // out from the centre: the same size factor for all, small regions enlarged toward the median area, and the characteristic's
    r.s = Math.min(MSTYLE.exPieces === "study" ? 40 : 6, K * Math.pow(med / r.area, E / 2) * (r.sf || 1)); const dx = (r.cx - c[0]) * D, dy = (r.cy - c[1]) * D;
    r.tx = (1 - r.s) * r.cx + dx; r.ty = (1 - r.s) * r.cy + dy; r.nb = [r.pb[0] * r.s + r.tx, r.pb[1] * r.s + r.ty, r.pb[2] * r.s, r.pb[3] * r.s]; }
  for (const r of R) if (!r.moves) { r.s = 1; r.tx = 0; r.ty = 0; r.nb = r.pb; }
  for (const r of M) { const o = (MSTYLE.exPos || {})["r|" + r.name]; if (o) { r.tx += o[0]; r.ty += o[1]; r.nb = [r.nb[0] + o[0], r.nb[1] + o[1], r.nb[2], r.nb[3]]; } }   // dragged (Export settings open)
  // blow-ups (regional council pieces): this study's area in each of its regions, duplicated from where that region is drawn, scaled
  // and offset (More settings). One region: offset from its place; several: a column beside the exploded map, north to south.
  R.blows = [];
  if (MSTYLE.exPieces !== "study" && MSTYLE.exBlow !== false) { const rcOf = new Map((BATCH.tas || []).map((t) => [t.code, t.rc])), groups = new Map();
    for (const x of allSubs()) { const rc = rcOf.get(taOfSub(x.s, x.g)) || "?"; (groups.get(rc) || groups.set(rc, []).get(rc)).push(x); }
    if (!groups.size) for (const t of tasAll.filter((t) => inStudy(t.code))) (groups.get(t.rc) || groups.set(t.rc, []).get(t.rc)).push({ ta: t });
    const right = Math.max(...R.map((r) => r.nb[0] + r.nb[2])), top = Math.min(...R.map((r) => r.nb[1])), bottom = Math.max(...R.map((r) => r.nb[1] + r.nb[3])), n = groups.size;
    const K0 = Math.max(0.2, +MSTYLE.exBlowScale || 4), list = [];
    for (const [rc, xs] of groups) { const b0 = mapBox(xs.map((x) => x.s ? x.s.geom : x.ta.geom.coordinates)), pb0 = pad(b0, 0.15), cx = b0[0] + b0[2] / 2, cy = b0[1] + b0[3] / 2;
      const wd = Math.max(pb0[2], pb0[3] * 0.75), ht = Math.max(pb0[3], pb0[2] * 0.75), pb = [cx - wd / 2, cy - ht / 2, wd, ht];   // not too narrow
      const host = R.find((r) => r.name === rc) || { s: 1, tx: 0, ty: 0 }, c1 = [cx * host.s + host.tx, cy * host.s + host.ty];
      list.push({ name: n > 1 ? rc.replace(/ Region$/, "") : (st ? st.name : rc), pb, cx, cy, c1, host, at: [pb[0] * host.s + host.tx, pb[1] * host.s + host.ty, pb[2] * host.s, pb[3] * host.s] }); }
    if (n === 1) { const B = list[0], sb = K0 * B.host.s, c2 = [B.c1[0] + nzB[2] * (+MSTYLE.exBlowDx || 0), B.c1[1] + nzB[3] * (+MSTYLE.exBlowDy || 0)]; Object.assign(B, { s: sb, tx: c2[0] - sb * B.cx, ty: c2[1] - sb * B.cy }); }
    else {   // several: columns on both sides of the exploded map (each area on its own side), widths set so the whole fills the view's
      // shape; in a column the blow-ups stack at one width, as large as the column's height allows (each kept to its own shape)
      const left = Math.min(...R.map((r) => r.nb[0])), H = bottom - top, mid = (left + right) / 2, el = $("#mv-map svg"), rr = el && el.getBoundingClientRect(), A = rr && rr.width && rr.height ? rr.width / rr.height : 1.4;
      const sides = { L: [], R: [] }; for (const B of list.sort((a, b) => a.c1[0] - b.c1[0])) sides[B.c1[0] < mid ? "L" : "R"].push(B);
      while (sides.L.length > sides.R.length + 1) sides.R.unshift(sides.L.pop()); while (sides.R.length > sides.L.length + 1) sides.L.push(sides.R.shift());
      const gap = nzB[2] * 0.06, nS = (sides.L.length ? 1 : 0) + (sides.R.length ? 1 : 0), colW = Math.max(nzB[2] * 0.35, (A * H - (right - left)) / Math.max(1, nS) - gap);
      const dx = nzB[2] * ((+MSTYLE.exBlowDx || 0) - 0.6), dy = nzB[3] * (+MSTYLE.exBlowDy || 0);
      for (const [side, col] of Object.entries(sides)) { if (!col.length) continue; col.sort((a, b) => a.c1[1] - b.c1[1]);
        const hs = col.map((B) => colW * B.pb[3] / B.pb[2]), sum = hs.reduce((a, b) => a + b, 0) + gap * 0.5 * (col.length - 1), k = Math.min(1, H / sum), w = colW * k;
        let y = top + (H - sum * k) / 2 + dy; const x = (side === "R" ? right + gap + dx : left - gap - w - dx);
        col.forEach((B, q) => { const sb = Math.min(w / B.pb[2], K0 * 6 * B.host.s); Object.assign(B, { s: sb, tx: x + (w - B.pb[2] * sb) / 2 - B.pb[0] * sb, ty: y - B.pb[1] * sb }); y += hs[q] * k + gap * 0.5 * k; }); } }
    for (const B of list) { const o = (MSTYLE.exPos || {})["b|" + B.name]; if (o) { B.tx += o[0]; B.ty += o[1]; } }
    for (const B of list) B.nb = [B.pb[0] * B.s + B.tx, B.pb[1] * B.s + B.ty, B.pb[2] * B.s, B.pb[3] * B.s];
    R.blows = list; }
  R.nzB = nzB; return R; }
const exBox = (R) => { const B = R.map((r) => r.nb).concat(R.nzB ? [R.nzB] : [], (R.blows || []).map((b) => b.nb)), x0 = Math.min(...B.map((b) => b[0])), y0 = Math.min(...B.map((b) => b[1])), x1 = Math.max(...B.map((b) => b[0] + b[2])), y1 = Math.max(...B.map((b) => b[1] + b[3])), p = Math.max(x1 - x0, y1 - y0) * 0.04; return [x0 - p, y0 - p, x1 - x0 + 2 * p, y1 - y0 + 2 * p]; };
const exKey = () => ["exBlow", "exBlowScale", "exBlowDx", "exBlowDy", "exPieces", "exPlace", "exShape", "exDist", "exCentre", "exScale", "exEqual", "exOnly", "exSizeBy", "exInsetH"].map((k) => MSTYLE[k]).join("|") + "|" + MAPV.sizeBy + "|" + (studyOf_() || {}).id;
// a piece's move and scale (p → s·p + t), written about its own centre c: translate(s·c + t) scale(s) translate(−c), so no step goes past
// the ~16.7 million that browsers draw SVG transforms with (NZTM metres × a scale do; the piece then isn't drawn at all)
const exTr = (p, cx, cy) => `translate(${(p.s * cx + p.tx).toFixed(1)},${(p.s * cy + p.ty).toFixed(1)}) scale(${p.s.toFixed(5)}) translate(${(-cx).toFixed(1)},${(-cy).toFixed(1)})`;
const exRawPx = (svg, box) => { const keep = MAPV.exPx; MAPV.exPx = 0; try { return svgPx(svg, box); } finally { MAPV.exPx = keep; } };
function exApply() { const svg = $("#mv-map svg"); if (!svg) return;
  if (!exOn()) { MAPV.exPx = 0; MAPV.exR = null; if (MAPV.exKey) { MAPV.exKey = ""; const full = (svg.getAttribute("data-full") || "").split(" ").map(Number); if (full.length === 4) setView(svg, full); } return; }
  const R = exRegions(); if (!R.length) return;
  const NS = "http://www.w3.org/2000/svg", mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); return n; };
  let defs = svg.querySelector("#mvx-defs"); if (!defs) { defs = mk("defs", { id: "mvx-defs" }); svg.insertBefore(defs, svg.firstChild); }
  let all = svg.querySelector("#mv-all"); if (!all) { all = mk("g", { id: "mv-all" }); defs.appendChild(all); }
  // the map's content: the base map (#mv-base: outlines and fills) and the layers drawn on it (#mv-over: territories, glyphs, dots,
  // names), so the ghost can be the base map only and each region's symbols aren't cut at its outline
  let base = all.querySelector("#mv-base"), over = all.querySelector("#mv-over"); if (!base) { base = mk("g", { id: "mv-base" }); all.appendChild(base); } if (!over) { over = mk("g", { id: "mv-over" }); all.appendChild(over); }
  for (const n of [...svg.childNodes]) if (n !== defs && !(n.id && /^(ms-|mv-tg|mvx-)/.test(n.id))) (n.nodeName === "path" ? base : over).appendChild(n);
  const boxed = MSTYLE.exShape === "box", ink = MSTYLE.exLabelColour || "#333", line = MSTYLE.exOutline || "#5b6470", lw = +MSTYLE.exOutlineW;
  const M = R.filter((r) => r.moves), study = MSTYLE.exPieces === "study", nzB = R.nzB, bg = MSTYLE.bg || "#fff";
  let clips = "", h = "";
  const sw = 70 * exRawPx(svg, BATCH.view && BATCH.view.id === "ovw" ? BATCH.view.box : exBox(R));   // symbols near a region's edge: kept inside a widened outline (a mask, stroked)
  R.forEach((r, i) => { if (!(r.study || study || (boxed && r.moves))) return; const d = r.tas.map((t) => pathD(t.geom.coordinates)).join("");
    clips += `<clipPath id="mvx-c${i}">${boxed && r.moves ? `<rect x="${r.pb[0]}" y="${r.pb[1]}" width="${r.pb[2]}" height="${r.pb[3]}"/>` : `<path d="${d}"/>`}</clipPath>`
      + `<mask id="mvx-m${i}" maskUnits="userSpaceOnUse" x="${nzB[0] - nzB[2]}" y="${nzB[1] - nzB[3]}" width="${nzB[2] * 3}" height="${nzB[3] * 3}">${boxed && r.moves ? `<rect x="${r.pb[0]}" y="${r.pb[1]}" width="${r.pb[2]}" height="${r.pb[3]}" fill="#fff"/>` : `<path d="${d}" fill="#fff" stroke="#fff" stroke-width="${sw}" stroke-linejoin="round"/>`}</mask>`; });
  R.blows.forEach((B, j) => { clips += `<clipPath id="mvx-cb${j}"><rect x="${B.pb[0]}" y="${B.pb[1]}" width="${B.pb[2]}" height="${B.pb[3]}"/></clipPath>`; });
  // in place: the whole map (study inset), or a ghost under the moved regions, and the regions that stay
  if (study) h += `<use href="#mv-all"/>`; else if (+MSTYLE.exGhost > 0) h += `<use href="#mv-base" opacity="${+MSTYLE.exGhost}" style="pointer-events:none"/>`;   // the ghost: base map only
  // a piece: regions with this study's data are copies of the map (clipped base, masked symbols); the others are drawn straight from
  // their own territory outlines, styled as the base map (the copies are what make a large map slow, so only where they're needed)
  const st = studyOf_(), inSt = (c) => st && (st.ta_codes || []).includes(c);
  const plain = (r) => r.tas.map((t) => `<path d="${pathD(t.geom.coordinates)}" fill="${inSt(t.code) ? "var(--accent-soft)" : "var(--land)"}" stroke="${inSt(t.code) ? "var(--accent)" : "var(--landline)"}" stroke-width="${inSt(t.code) ? 1.4 : 0.6}" vector-effect="non-scaling-stroke"><title>${esc(t.name || "")}</title></path>`).join("");
  const piece = (i) => R[i].study || study ? `<g clip-path="url(#mvx-c${i})"><use href="#mv-base"/></g><g mask="url(#mvx-m${i})"><use href="#mv-over"/></g>` : plain(R[i]);
  if (!study) R.forEach((r, i) => { if (!r.moves) h += piece(i); });
  // leader lines: from where the piece is to the nearest point of where it's drawn (an inset: also its outline in place)
  const near = (nb, x, y) => [Math.max(nb[0], Math.min(x, nb[0] + nb[2])), Math.max(nb[1], Math.min(y, nb[1] + nb[3]))];
  if (MSTYLE.exLeaders !== false) for (const r of M) { const [px, py] = near(r.nb, r.cx, r.cy);
    if (Math.hypot(px - r.cx, py - r.cy) > r.nb[2] * 0.02) h += `<line x1="${r.cx}" y1="${r.cy}" x2="${px}" y2="${py}" stroke="${ink}" stroke-opacity=".6" stroke-width="${study || boxed ? 2 : 1}" ${study || boxed ? "" : 'stroke-dasharray="4 3"'} vector-effect="non-scaling-stroke"/>`;
    if (boxed) h += `<rect x="${r.pb[0]}" y="${r.pb[1]}" width="${r.pb[2]}" height="${r.pb[3]}" fill="none" stroke="${ink}" stroke-opacity=".6" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`; }
  const drag = (key) => MSP.open ? ` data-exdrag="${esc(key)}" style="cursor:move"` : "";
  R.forEach((r, i) => { if (!r.moves) return; const tr = exTr(r, r.cx, r.cy);
    h += `<g${drag("r|" + r.name)}><g transform="${tr}">${boxed ? `<rect x="${r.pb[0]}" y="${r.pb[1]}" width="${r.pb[2]}" height="${r.pb[3]}" fill="${bg}"/>` : ""}${piece(i)}`
      + (lw > 0 ? boxed ? `<rect x="${r.pb[0]}" y="${r.pb[1]}" width="${r.pb[2]}" height="${r.pb[3]}" fill="none" stroke="${line}" stroke-width="${lw}" vector-effect="non-scaling-stroke"/>`
        : `<g fill="none" stroke="${line}" stroke-width="${lw}" style="pointer-events:none">${r.tas.map((t) => `<path d="${pathD(t.geom.coordinates)}" vector-effect="non-scaling-stroke"/>`).join("")}</g>` : "") + `</g></g>`; });
  // the blow-ups: framed, on the background, with a leader from the study area in its (exploded) region and that area outlined there
  R.blows.forEach((B, j) => { const [px, py] = near(B.nb, B.c1[0], B.c1[1]);
    h += `<rect x="${B.at[0]}" y="${B.at[1]}" width="${B.at[2]}" height="${B.at[3]}" fill="none" stroke="${ink}" stroke-opacity=".7" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
      + (MSTYLE.exLeaders !== false ? `<line x1="${B.c1[0]}" y1="${B.c1[1]}" x2="${px}" y2="${py}" stroke="${ink}" stroke-opacity=".6" stroke-width="2" vector-effect="non-scaling-stroke"/>` : "")
      + `<g${drag("b|" + B.name)}><g transform="${exTr(B, B.cx, B.cy)}"><rect x="${B.pb[0]}" y="${B.pb[1]}" width="${B.pb[2]}" height="${B.pb[3]}" fill="${bg}"/><g clip-path="url(#mvx-cb${j})"><use href="#mv-all"/></g><rect x="${B.pb[0]}" y="${B.pb[1]}" width="${B.pb[2]}" height="${B.pb[3]}" fill="none" stroke="${line}" stroke-width="${Math.max(1, lw)}" vector-effect="non-scaling-stroke"/></g></g>`; });
  let cl = defs.querySelector("#mvx-clips"); if (!cl) { cl = mk("g", { id: "mvx-clips" }); defs.appendChild(cl); } cl.innerHTML = clips;
  let g = svg.querySelector("#mvx-view"); if (!g) { g = mk("g", { id: "mvx-view" }); defs.after(g); } g.innerHTML = h;
  if (!svg.querySelector("#mvx-labs")) svg.appendChild(mk("g", { id: "mvx-labs", style: "pointer-events:none" }));
  const box = exBox(R); svg.setAttribute("data-full", box.join(" ")); MAPV.exR = R;
  if (MAPV.exKey !== exKey()) { MAPV.exKey = exKey(); setView(svg, box); } if (BATCH.view && BATCH.view.id === "ovw") dynLayers(svg, BATCH.view.box); }
// exploded: the layers are drawn for what the view shows through each piece (the view mapped back by the pieces' moves and scales),
// with symbols sized for the most enlarged piece in view, so a blow-up or an exploded region shows its colours, symbols and pool
// detail when zoomed into; then the names of the pieces, at screen size, placed clear of each other and of the blow-ups
{ const f = dynLayers; dynLayers = function (svg, box) { const R = MAPV.exR;
    if (!R || !exOn() || !svg || !svg.closest || !svg.closest("#mv-map")) { MAPV.exPx = 0; return f(svg, box); }
    const raw = exRawPx(svg, box), cut = (a, b) => { const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]); return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null; };
    const pieces = R.filter((r) => r.moves).concat(R.blows || [], R.some((r) => !r.moves) || +MSTYLE.exGhost > 0 || MSTYLE.exPieces === "study" ? [{ s: 1, tx: 0, ty: 0, nb: R.nzB }] : []);
    let U = null, sMax = 0, dom = null;
    for (const p of pieces) { const I = cut(box, p.nb); if (!I) continue; const o = [(I[0] - p.tx) / p.s, (I[1] - p.ty) / p.s, I[2] / p.s, I[3] / p.s], share = I[2] * I[3] / (box[2] * box[3]);
      U = U ? [Math.min(U[0], o[0]), Math.min(U[1], o[1]), Math.max(U[0] + U[2], o[0] + o[2]) - Math.min(U[0], o[0]), Math.max(U[1] + U[3], o[1] + o[3]) - Math.min(U[1], o[1])] : o;
      if (share > 0.02) sMax = Math.max(sMax, p.s); if (p.s > 1.01 && share > 0.5 && (!dom || share > dom.share)) dom = { share, o, s: p.s }; }
    // zoomed into one enlarged piece (a blow-up, mostly): only what it shows, so detail (and loading) follows that piece alone
    if (dom) { U = dom.o; sMax = dom.s; }
    MAPV.exPx = raw / Math.max(1, sMax || 1); f(svg, U || box);
    const g = svg.querySelector("#mvx-labs"); if (!g) return;
    if (MSTYLE.exLabels === false || box[2] < exBox(R)[2] * 0.5) { g.innerHTML = ""; return; }   // zoomed in: no region names
    const fs = 12 * (+MSTYLE.exLabelSize || 1) * raw, ink = MSTYLE.exLabelColour || "#333", placed = (R.blows || []).map((b) => [b.nb[0], b.nb[1], b.nb[0] + b.nb[2], b.nb[1] + b.nb[3]]), L = [];
    const items = R.filter((r) => r.moves).map((r) => ({ name: r.name, nb: r.nb, own: null })).concat((R.blows || []).map((b, i) => ({ name: b.name, nb: b.nb, own: i })));
    for (const it of items.sort((a, b) => b.nb[2] * b.nb[3] - a.nb[2] * a.nb[3])) { const w = it.name.length * fs * 0.6, nb = it.nb, cx = nb[0] + nb[2] / 2, cy = nb[1] + nb[3] / 2;
      const C = [[cx, nb[1] - fs * 0.35, "middle"], [cx, nb[1] + nb[3] + fs * 1.05, "middle"], [nb[0] - fs * 0.3, cy + fs * 0.35, "end"], [nb[0] + nb[2] + fs * 0.3, cy + fs * 0.35, "start"], [cx, cy + fs * 0.35, "middle"]];
      for (const [x, y, a] of C) { const x0 = a === "middle" ? x - w / 2 : a === "end" ? x - w : x, bb = [x0, y - fs, x0 + w, y + fs * 0.25];
        if (placed.some((q, k) => !(it.own != null && k === it.own) && bb[0] < q[2] && bb[2] > q[0] && bb[1] < q[3] && bb[3] > q[1])) continue;
        placed.push(bb); L.push(svgText(x, y, fs, it.name, `text-anchor="${a}"`, `fill:${ink};font-family:${MSTYLE.labelFont || "sans-serif"};font-weight:700;paint-order:stroke;stroke:${MSTYLE.bg || "#fff"};stroke-width:10px;stroke-linejoin:round`)); break; } }
    g.innerHTML = L.join(""); }; }
{ const f = drawDataMap; drawDataMap = async function () { await f(); try { exApply(); } catch (err) { console.warn("explode:", err); } }; }
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-mvexplode]"); if (!b) return; e.preventDefault(); MSTYLE.explode = !MSTYLE.explode; msSave(); legendHTML(); });

// ---- interactive HTML export (docs/SPEC.md §112): the map as exported (data map: with the export settings, title, legend, table,
// mini targets, exploded regions; region view: the region map as shown) in one self-contained HTML file: zoom (wheel, buttons,
// pinch-free double-click), pan (drag), hover details from each feature's text, and the description and sources under it
function interactiveHTML(where) {
  let svg;
  if (where === "region") { const src = $("#rg-map svg"); if (!src) throw new Error("no region map open"); const c = src.cloneNode(true); c.removeAttribute("style"); c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const cs = getComputedStyle(document.documentElement); svg = c.outerHTML.replace(/var\((--[a-z0-9-]+)\)/gi, (m, v) => cs.getPropertyValue(v).trim() || "#888888"); }
  else { EXPORT_TITLES = true; try { svg = mapSVGText(); } finally { EXPORT_TITLES = false; } }
  svg = svg.replace(/^<\?xml[^>]*>\s*/, "").replace(/<svg\b/, '<svg id="map"').replace(/\s(width|height)="[^"]*"/, "").replace(/\s(width|height)="[^"]*"/, "");
  const title = (where === "map" ? (MSTYLE.titleShow !== false && MSTYLE.title) : "") || (where === "region" ? "Region map: " + (typeof regLabel === "function" ? regLabel(RGV.k) : "") : "NZ suburb water map");
  const desc = where === "map" ? footnote() : "";
  const e = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)}</title>
<style>html,body{margin:0;height:100%;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;background:#fff}
#wrap{position:relative;height:calc(100% - var(--foot,0px));min-height:320px}#map{width:100%;height:100%;display:block;cursor:grab;touch-action:none;user-select:none}#map.drag{cursor:grabbing}
.bar{position:absolute;top:10px;right:10px;display:flex;gap:4px}.bar button{font:inherit;font-size:14px;padding:4px 10px;border:1px solid #c9ced6;border-radius:6px;background:#fff;cursor:pointer}
.bar button:hover{background:#f1f4f8}#tip{position:fixed;pointer-events:none;max-width:320px;background:#fff;border:1px solid #c9ced6;border-radius:6px;padding:5px 8px;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,.15);display:none;z-index:5}
footer{padding:8px 14px;font-size:12px;color:#444;line-height:1.45;border-top:1px solid #e3e6ea}footer p{margin:4px 0}[data-tip]:hover{filter:brightness(1.08)}</style></head>
<body><div id="wrap">${svg}<div class="bar"><button id="zi" aria-label="Zoom in">+</button><button id="zo" aria-label="Zoom out">&minus;</button><button id="rs">Reset</button></div></div><div id="tip"></div>
<footer>${desc ? `<p>${e(desc)}</p>` : ""}<p>Made with NZ Suburb Water Profiles on ${new Date().toISOString().slice(0, 10)}. Scroll or use + / &minus; to zoom, drag to pan, hover for details.${desc.includes(BIB_URL) ? "" : ` Sources: ${e(BIB_URL)}`}</p></footer>
<script>(() => { const svg = document.getElementById("map"), tip = document.getElementById("tip"), f = document.querySelector("footer");
  document.documentElement.style.setProperty("--foot", f.offsetHeight + "px");
  for (const t of [...svg.querySelectorAll("title")]) { const p = t.parentNode; if (p && p !== svg && t.textContent.trim()) p.setAttribute("data-tip", t.textContent.trim()); t.remove(); }
  const vb0 = svg.getAttribute("viewBox").split(/[ ,]+/).map(Number); let vb = vb0.slice();
  const set = () => svg.setAttribute("viewBox", vb.join(" ")), pt = (x, y) => { const r = svg.getBoundingClientRect(), k = Math.max(vb[2] / r.width, vb[3] / r.height); return [vb[0] + vb[2] / 2 + (x - r.left - r.width / 2) * k, vb[1] + vb[3] / 2 + (y - r.top - r.height / 2) * k]; };
  const zoom = (k, c) => { c = c || [vb[0] + vb[2] / 2, vb[1] + vb[3] / 2]; const w = Math.min(vb0[2] * 4, Math.max(vb0[2] / 400, vb[2] * k)), h = w * vb[3] / vb[2], kk = w / vb[2]; vb = [c[0] - (c[0] - vb[0]) * kk, c[1] - (c[1] - vb[1]) * kk, w, h]; set(); };
  svg.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0015), pt(e.clientX, e.clientY)); }, { passive: false });
  svg.addEventListener("dblclick", (e) => zoom(0.5, pt(e.clientX, e.clientY)));
  let d = null; svg.addEventListener("pointerdown", (e) => { d = { x: e.clientX, y: e.clientY, vb: vb.slice() }; svg.classList.add("drag"); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener("pointermove", (e) => { if (d) { const r = svg.getBoundingClientRect(), k = Math.max(d.vb[2] / r.width, d.vb[3] / r.height); vb = [d.vb[0] - (e.clientX - d.x) * k, d.vb[1] - (e.clientY - d.y) * k, d.vb[2], d.vb[3]]; set(); tip.style.display = "none"; return; }
    const el = e.target.closest && e.target.closest("[data-tip]"); if (!el) { tip.style.display = "none"; return; } tip.textContent = el.getAttribute("data-tip"); tip.style.display = "block";
    const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.min(innerWidth - w - 8, e.clientX + 14) + "px"; tip.style.top = Math.min(innerHeight - h - 8, e.clientY + 14) + "px"; });
  const end = () => { d = null; svg.classList.remove("drag"); }; svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end); svg.addEventListener("pointerleave", () => { tip.style.display = "none"; });
  document.getElementById("zi").onclick = () => zoom(0.7); document.getElementById("zo").onclick = () => zoom(1 / 0.7); document.getElementById("rs").onclick = () => { vb = vb0.slice(); set(); }; })();<\/script>
</body></html>`; }
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-htmlexport]"); if (!b) return; e.preventDefault();
  try { const where = b.dataset.htmlexport, html = interactiveHTML(where), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = (where === "region" ? "nz-region-map-" : "nz-water-map-") + new Date().toISOString().slice(0, 10) + ".html"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toastMsg("Interactive HTML saved"); }
  catch (err) { toastMsg("Export failed: " + err.message); } });
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || t.dataset.exset === undefined) return; const k = t.dataset.exset;
  MSTYLE[k] = t.type === "checkbox" ? t.checked : t.type === "number" ? (t.value === "" ? MSTYLE_DEFAULT[k] : +t.value) : t.value; msSave(); });
// Export settings open: drag a blow-up or an exploded region to move it (saved in MSTYLE.exPos, in map units); Reset in the panel
{ let D = null;
  document.addEventListener("pointerdown", (e) => { if (e.button !== 0 || !MSP.open || !exOn()) return; const g = e.target && e.target.closest && e.target.closest("#mv-map [data-exdrag]"); if (!g) return;
    const svg = g.ownerSVGElement; e.stopPropagation(); e.preventDefault(); D = { g, svg, p: svgPoint(svg, e.clientX, e.clientY), d: [0, 0] }; try { svg.setPointerCapture(e.pointerId); } catch (_) {} }, true);
  document.addEventListener("pointermove", (e) => { if (!D) return; const p = svgPoint(D.svg, e.clientX, e.clientY); D.d = [p[0] - D.p[0], p[1] - D.p[1]]; D.g.setAttribute("transform", `translate(${D.d[0]},${D.d[1]})`); e.stopPropagation(); }, true);
  document.addEventListener("pointerup", (e) => { if (!D) return; const { g, d } = D; D = null; e.stopPropagation(); if (Math.hypot(d[0], d[1]) < 1) return;
    const k = g.dataset.exdrag, P = Object.assign({}, MSTYLE.exPos || {}), o = P[k] || [0, 0]; P[k] = [o[0] + d[0], o[1] + d[1]]; MSTYLE.exPos = P; window._dragMoved = true; setTimeout(() => { window._dragMoved = false; }, 0); msSave(); }, true); }
document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("[data-exposreset]")) { e.preventDefault(); MSTYLE.exPos = {}; msSave(); toastMsg("Exploded pieces back in place"); } });
