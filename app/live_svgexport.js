// ---------------------------------------------------------------- data map: style settings and SVG export (docs/SPEC.md section 65)
// "Export SVG…" on the map toolbar opens the settings: fonts and sizes per field (title, subtitle, legend, territory labels,
// island labels), colours (background, area outlines, territory outlines, island outlines, labels, colour ramp), maximum spacing
// between areas in the no-map view, and what to include. Settings apply to the map at once (what you see is what is exported)
// and are kept in the browser. The exported file is a self-contained SVG of the current view with title, subtitle and legend.
"use strict";
const MSTYLE_DEFAULT = { title: "", subtitle: "", titleFont: "system-ui, sans-serif", titleSize: 28, titleColour: "#1a1a1a", subtitleSize: 15,
  labelFont: "system-ui, sans-serif", labelSize: 1, minLabel: 1, labelColour: "#333333", islandLabelColour: "#666666", islandLabelSize: 1, islandLabelDx: 0, islandLabelDy: 0,
  legendFont: "system-ui, sans-serif", legendSize: 13, bg: "#ffffff", stroke: "#ffffff", strokeW: 1.5, taStroke: "#1a1a1a", taStrokeW: 1.4,
  island: "#1f6fd1", islandW: 2.5, ramp: "default", rampLo: "#deebf7", rampHi: "#08306b", maxGap: "", spacing: 0.12, islandGap: "", islandPad: 0.25, legend: true, width: 1600, annot: [], labelPrefix: "T", labelFixed: false };
const MSTYLE = Object.assign({}, MSTYLE_DEFAULT, jget("map-style", {}));
const RAMP0 = RAMP.slice();
function applyRamp() {
  if (MSTYLE.ramp === "custom") { const a = hex(MSTYLE.rampLo), b = hex(MSTYLE.rampHi);
    RAMP.splice(0, RAMP.length, ...[0, 0.25, 0.5, 0.75, 1].map((t) => "#" + a.map((x, i) => Math.round(x + (b[i] - x) * t).toString(16).padStart(2, "0")).join(""))); }
  else RAMP.splice(0, RAMP.length, ...RAMP0);
}
applyRamp();
const FONTS = [["system-ui, sans-serif", "System sans"], ["Georgia, serif", "Serif (Georgia)"], ["'Helvetica Neue', Arial, sans-serif", "Helvetica / Arial"], ["'Courier New', monospace", "Monospace"]];
function msField(k, label, type, extra) {
  const v = MSTYLE[k];
  if (type === "font") return `<label class="small" style="display:block">${label} <select data-ms="${k}">${FONTS.map(([f, l]) => `<option value="${esc(f)}" ${f === v ? "selected" : ""}>${l}</option>`).join("")}${FONTS.some(([f]) => f === v) ? "" : `<option selected value="${esc(v)}">${esc(v)}</option>`}</select></label>`;
  if (type === "colour") return `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">${label} <input type="color" data-ms="${k}" value="${esc(v)}"></label>`;
  if (type === "check") return `<label class="small" style="display:block"><input type="checkbox" data-ms="${k}" ${v ? "checked" : ""}> ${label}</label>`;
  if (type === "text") return `<label class="small" style="display:block">${label} <input type="text" data-ms="${k}" value="${esc(v)}" style="width:100%"></label>`;
  return `<label class="small" style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">${label} <input type="number" data-ms="${k}" value="${esc(v)}" ${extra || ""} style="width:70px"></label>`;
}
let exportDialogHTML = function () {
  return `<div id="ms-panel"><div class="row" style="justify-content:space-between;align-items:center;gap:6px"><b>Export settings</b><button class="btn" type="button" data-msclose style="padding:0 8px">← Back to legend</button></div>
    <p class="small muted" style="margin:2px 0 8px">Changes show on the map as you make them: what you see is what is exported.</p>
    <div style="display:flex;flex-direction:column;gap:10px">
      <div><b class="small">Text</b>${msField("title", "Title", "text")}${msField("subtitle", "Subtitle", "text")}
        ${msField("titleFont", "Title font", "font")}${msField("titleSize", "Title size", "num", 'min="8" max="96"')}${msField("subtitleSize", "Subtitle size", "num", 'min="6" max="64"')}${msField("titleColour", "Title colour", "colour")}
        ${msField("labelFont", "Area label font", "font")}${msField("labelSize", "Label size ×", "num", 'min="0.2" max="4" step="0.1"')}${msField("minLabel", "Smallest label × (smaller areas: label outside, with a line)", "num", 'min="0.2" max="4" step="0.1"')}${msField("labelColour", "Label colour", "colour")}
        ${msField("islandLabelSize", "Island label size ×", "num", 'min="0.2" max="4" step="0.1"')}${msField("islandLabelColour", "Island label colour", "colour")}
        ${msField("legendFont", "Legend font", "font")}${msField("legendSize", "Legend size", "num", 'min="6" max="48"')}${msField("legend", "Include legend", "check")}</div>
      <div><b class="small">Colours and lines</b><div>${msField("bg", "Background", "colour")}${msField("stroke", "Area edges", "colour")}${msField("strokeW", "width", "num", 'min="0" max="10" step="0.1"')}</div>
        <div>${msField("taStroke", "Territory outlines", "colour")}${msField("taStrokeW", "width", "num", 'min="0" max="10" step="0.1"')}</div>
        <div>${msField("island", "Island outlines", "colour")}${msField("islandW", "width", "num", 'min="0" max="10" step="0.1"')}</div>
        <label class="small" style="display:block;margin-top:4px">Colour ramp <select data-ms="ramp"><option value="default" ${MSTYLE.ramp === "default" ? "selected" : ""}>Default blue</option><option value="custom" ${MSTYLE.ramp === "custom" ? "selected" : ""}>Custom (from → to)</option></select></label>
        <div>${msField("rampLo", "from", "colour")}${msField("rampHi", "to", "colour")}</div>
        <p class="small muted" style="margin:8px 0 2px">No-map view: spacing is set automatically; drag squares, labels and island names on the map to move them (<i>Reset positions</i> in the Display panel).</p>
        <b class="small" style="display:block;margin-top:8px">Annotate water service areas (no-map view)</b>
        <p class="small muted" style="margin:2px 0">Each area's own figure (territory figures, or the mean over its suburbs), written by its number; never per suburb. Small areas: outside, with a line.</p>
        <div style="max-height:160px;overflow:auto;border:1px solid var(--line);border-radius:6px;padding:3px 6px">${[...MAPV.cats].map((g) => { const items = FILLS.filter((x) => x[3] && FILL_GROUP(x) === g); return items.length ? `<div class="muted small" style="margin-top:3px">${esc(g)}</div>${items.map((x) => `<label class="small" style="display:block"><input type="checkbox" data-msannot="${x[0]}" ${(MSTYLE.annot || []).includes(x[0]) ? "checked" : ""}> ${esc(x[1])}</label>`).join("")}` : ""; }).join("")}</div>
        <b class="small" style="display:block;margin-top:8px">File</b>${msField("width", "Width (px)", "num", 'min="200" max="10000" step="50"')}</div></div>
    <div class="row" style="gap:6px;margin-top:10px;position:sticky;bottom:0;background:var(--panel);padding:6px 0"><button class="btn primary" type="button" data-msdownload>Download SVG</button><button class="btn" type="button" data-msreset>Reset settings</button></div></div>`;
};
const MSP = { open: false };
function openExport() { MSP.open = true; msPanel(true); const m = $("#datamap"); if (m && m.scrollIntoView) m.scrollIntoView({ block: "start", behavior: "smooth" }); }
function msPanel(force) { const el = $("#mv-legend"); if (!el) return; if (!force && el.querySelector("#ms-panel")) return; el.innerHTML = exportDialogHTML(); }
// while the panel is open the legend column shows it (and isn't re-rendered under the cursor while settings change)
{ const f = legendHTML; legendHTML = function () { if (MSP.open) return msPanel(false); return f(); }; }
let msT = 0;
const msSave = () => { store.set("map-style", JSON.stringify(MSTYLE)); applyRamp(); clearTimeout(msT); msT = setTimeout(() => drawDataMap(), 120); };
for (const ev of ["input", "change"]) document.addEventListener(ev, (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.ms) return; const k = t.dataset.ms;
  const v = t.type === "checkbox" ? t.checked : t.type === "number" ? (t.value === "" ? "" : +t.value) : t.value; if (MSTYLE[k] === v) return; MSTYLE[k] = v; msSave(); });
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return;
  if (t.closest("[data-msopen]")) { e.preventDefault(); return openExport(); }
  if (t.closest("[data-msclose]")) { MSP.open = false; MCROP.edit = false; drawCrop(); legendHTML(); return; }
  if (t.closest("[data-msreset]")) { const crop = MSTYLE.crop; for (const k of Object.keys(MSTYLE)) delete MSTYLE[k]; Object.assign(MSTYLE, MSTYLE_DEFAULT); if (crop) MSTYLE.crop = crop; msSave(); msPanel(true); return; }
  if (t.closest("[data-msdownload]")) { try { downloadSVG(); } catch (err) { toastMsg("Export failed: " + err.message); } } });
// toolbar button
{ const f = drawDataMap; drawDataMap = async function () { await f(); const row = $("#mv-map .zmap > .row"); if (row && !row.querySelector("[data-msopen]")) row.insertAdjacentHTML("beforeend", `<button class="btn" type="button" data-msopen title="Export this view as an SVG file, with fonts, colours and spacing settings">Export SVG…</button>`); }; }
// the file: the current view, CSS variables resolved, interaction removed, with title, subtitle and legend bands
let downloadSVG = function () {
  const src = $("#mv-map svg"); if (!src) throw new Error("no map to export");
  const vb = src.getAttribute("viewBox").split(/[ ,]+/).map(Number), W = +MSTYLE.width || 1600, u = vb[2] / W;   // map units per px
  const hasT = !!(MSTYLE.title || MSTYLE.subtitle), top = hasT ? ((MSTYLE.title ? +MSTYLE.titleSize * 1.5 : 0) + (MSTYLE.subtitle ? +MSTYLE.subtitleSize * 1.5 : 0) + 16) * u : 0;
  const f = fillOf(MAPV.fill), legendOn = MSTYLE.legend && f[3], legendH = legendOn ? (+MSTYLE.legendSize * 4 + 20) * u : 0;
  const vb2 = [vb[0], vb[1] - top, vb[2], vb[3] + top + legendH], H = Math.round(W * vb2[3] / vb2[2]);
  const c = src.cloneNode(true); c.removeAttribute("style"); c.removeAttribute("role"); c.querySelectorAll("title,[data-zoom]").forEach((n) => n.remove());
  for (const n of c.querySelectorAll("*")) { for (const a of [...n.attributes]) if (/^data-|^aria-/.test(a.name)) n.removeAttribute(a.name); if (n.style) { n.style.cursor = ""; n.style.pointerEvents = ""; } }
  let h = `<rect x="${vb2[0]}" y="${vb2[1]}" width="${vb2[2]}" height="${vb2[3]}" fill="${MSTYLE.bg}"/>`;
  let y = vb[1] - top + 10 * u;
  if (MSTYLE.title) { y += +MSTYLE.titleSize * u; h += `<text x="${vb[0] + 16 * u}" y="${y}" font-family="${esc(MSTYLE.titleFont)}" font-size="${+MSTYLE.titleSize * u}" font-weight="700" fill="${MSTYLE.titleColour}">${esc(MSTYLE.title)}</text>`; y += +MSTYLE.titleSize * 0.5 * u; }
  if (MSTYLE.subtitle) { y += +MSTYLE.subtitleSize * u; h += `<text x="${vb[0] + 16 * u}" y="${y}" font-family="${esc(MSTYLE.titleFont)}" font-size="${+MSTYLE.subtitleSize * u}" fill="${MSTYLE.titleColour}" fill-opacity=".8">${esc(MSTYLE.subtitle)}</text>`; }
  let leg = "";
  if (legendOn) { const sc = scaleFor(f), vals = allSubs().map(({ s }) => f[3](s)).filter(finite).sort((a, b) => a - b), lo = vals[0], hi = vals[vals.length - 1], fs = +MSTYLE.legendSize * u;
    const x0 = vb[0] + 16 * u, y0 = vb[1] + vb[3] + 10 * u, bw = (MAPV.fill2 || MAPV.fill3) ? Math.min(vb[2] * 0.28, 240 * u) : Math.min(vb[2] * 0.5, 360 * u), stops = f[5] ? DIV : RAMP;
    leg = `<defs><linearGradient id="mslg">${stops.map((col, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${col}"/>`).join("")}</linearGradient></defs>`
      + `<text x="${x0}" y="${y0 + fs}" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs}" fill="${MSTYLE.titleColour}">${esc(f[1])}${MAPV.stretch === "rank" ? " (by rank)" : ""}</text>`
      + `<rect x="${x0}" y="${y0 + fs * 1.5}" width="${bw}" height="${fs}" fill="url(#mslg)"/>`
      + (sc && finite(lo) ? `<text x="${x0}" y="${y0 + fs * 3.6}" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs * 0.9}" fill="${MSTYLE.titleColour}">${esc(fmt(lo, f[2]))}</text><text x="${x0 + bw}" y="${y0 + fs * 3.6}" text-anchor="end" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs * 0.9}" fill="${MSTYLE.titleColour}">${esc(fmt(hi, f[2]))}</text>` : ""); }
  for (const [ff, stops, label, row] of [[typeof f2 === "function" ? f2() : null, typeof ORANGE !== "undefined" ? ORANGE : [], "Boundaries", 1], [typeof f3 === "function" ? f3() : null, typeof GREEN !== "undefined" ? GREEN : [], "Water service areas", 2]]) {
    if (!legendOn || !ff || !ff[3]) continue; const fs = +MSTYLE.legendSize * u, x0 = vb[0] + 16 * u + row * Math.min(vb[2] * 0.33, 300 * u), y0 = vb[1] + vb[3] + 10 * u, bw = Math.min(vb[2] * 0.28, 240 * u), id = "mslg" + row;
    const vals = allSubs().map(({ s }) => ff[3](s)).filter(finite).sort((a, b) => a - b);
    leg += `<defs><linearGradient id="${id}">${stops.map((col, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${col}"/>`).join("")}</linearGradient></defs>`
      + `<text x="${x0}" y="${y0 + fs}" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs}" fill="${MSTYLE.titleColour}">${esc(label)}: ${esc(ff[1])}</text><rect x="${x0}" y="${y0 + fs * 1.5}" width="${bw}" height="${fs}" fill="url(#${id})"/>`
      + (vals.length ? `<text x="${x0}" y="${y0 + fs * 3.6}" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs * 0.9}" fill="${MSTYLE.titleColour}">${esc(fmt(vals[0], ff[2]))}</text><text x="${x0 + bw}" y="${y0 + fs * 3.6}" text-anchor="end" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs * 0.9}" fill="${MSTYLE.titleColour}">${esc(fmt(vals[vals.length - 1], ff[2]))}</text>` : ""); }
  const inner = c.innerHTML;
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb2.join(" ")}" width="${W}" height="${H}" font-family="${esc(MSTYLE.labelFont)}">${h}${inner}${leg}</svg>`;
  // CSS variables are not available outside the page: resolve them
  const cs = getComputedStyle(document.documentElement);
  out = out.replace(/var\((--[a-z0-9-]+)\)/gi, (m, v) => cs.getPropertyValue(v).trim() || "#888888");
  const blob = new Blob([out], { type: "image/svg+xml" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `nz-water-map-${MAPV.fill}-${new Date().toISOString().slice(0, 10)}.svg`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); toastMsg("SVG exported");
};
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
{ const f = dynLayers; dynLayers = function (svg, box) { f(svg, box); drawCrop();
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
{ const f = downloadSVG; downloadSVG = function () { const svg = $("#mv-map svg"), b = cropNow(); if (!svg || !b) return f();
    const keep = svg.getAttribute("viewBox"), g = svg.querySelector("#ms-crop"); if (g) g.remove();
    svg.setAttribute("viewBox", b.join(" ")); try { f(); } finally { svg.setAttribute("viewBox", keep); drawCrop(); } }; }
document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.msannot) return; const k = t.dataset.msannot, a = (Array.isArray(MSTYLE.annot) ? MSTYLE.annot : []).filter((x) => x !== k);
  if (t.checked) a.push(k); MSTYLE.annot = a; msSave(); });
// ---- description under the map (and at the foot of the export): where the figures come from. Automatic from the statistics
// shown (levels, annotations, radar wedges), or written by hand (MSTYLE.footnote); "Automatic" goes back to the generated text.
const SRC_EXTRA = { meters: "smart meter deployments from council and tender documents (only values a document states)", rates: "current residential water charges from council and water provider charging schedules" };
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
  parts.push(`Stats NZ, LINZ and Open-Meteo data are used under CC BY 4.0. Prepared ${new Date().toISOString().slice(0, 10)} with NZ Suburb Water Profiles.`);
  return parts.join(" "); }
const footnote = () => (MSTYLE.footnote || "").trim() || autoFootnote();
function footHTML() { const auto = !(MSTYLE.footnote || "").trim();
  return `<div class="row" style="justify-content:space-between;align-items:baseline;gap:6px;margin-top:8px"><b class="small">Description</b><span class="small muted">${auto ? "automatic: follows the statistics shown · edit to write your own" : `written by hand · <button type="button" class="btn" data-msfootauto style="padding:0 6px;font-size:11px">Automatic</button>`}</span></div>
    <textarea id="mv-foot" rows="3" style="width:100%;font:inherit;font-size:12px;resize:vertical" aria-label="Description under the map (also in the export)">${esc(footnote())}</textarea>`; }
function drawFoot() { const map = $("#mv-map"); if (!map) return; let el = $("#mv-desc");
  if (!el) { el = document.createElement("div"); el.id = "mv-desc"; const cap = map.parentElement && map.parentElement.querySelector("p.small.muted"); (cap || map).after(el); }
  if (document.activeElement && document.activeElement.id === "mv-foot") return; el.innerHTML = footHTML(); }
{ const f = legendHTML; legendHTML = function () { f(); try { drawFoot(); } catch (_) {} }; }
document.addEventListener("change", (e) => { if (!e.target || e.target.id !== "mv-foot") return; const v = e.target.value.trim();
  MSTYLE.footnote = v && v !== autoFootnote() ? v : ""; store.set("map-style", JSON.stringify(MSTYLE)); drawFoot(); });
document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("[data-msfootauto]")) { MSTYLE.footnote = ""; store.set("map-style", JSON.stringify(MSTYLE)); drawFoot(); } });
// wrap text to lines of about n characters
const wrapText = (t, n) => { const out = []; let line = ""; for (const w of t.split(/\s+/)) { if ((line + " " + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + " " + w).trim(); } if (line) out.push(line); return out; };
// the export gets the description at its foot
{ const f = downloadSVG; downloadSVG = function () {
    const _blob = window.Blob; window.Blob = function (parts, opts) { try { if (opts && opts.type === "image/svg+xml" && MSTYLE.footOn !== false) {
        let svg = parts.join(""); const m = svg.match(/viewBox="([^"]+)" width="(\d+)" height="(\d+)"/); if (m) { const vb = m[1].split(" ").map(Number), W = +m[2], u = vb[2] / W, fs = +MSTYLE.legendSize * 0.85 * u;
          const lines = wrapText(footnote(), Math.max(40, Math.floor((W - 32) / (+MSTYLE.legendSize * 0.85 * 0.58)))), add = (lines.length * 1.35 + 1.2) * fs, y0 = vb[1] + vb[3] + fs * 0.6;
          const txt = lines.map((l, i) => `<text x="${vb[0] + 16 * u}" y="${y0 + (i + 1) * fs * 1.35}" font-family="${esc(MSTYLE.legendFont)}" font-size="${fs}" fill="${MSTYLE.titleColour}" fill-opacity=".75">${esc(l)}</text>`).join("");
          const vb2 = [vb[0], vb[1], vb[2], vb[3] + add], H = Math.round(W * vb2[3] / vb2[2]);
          svg = svg.replace(m[0], `viewBox="${vb2.join(" ")}" width="${W}" height="${H}"`).replace(/(<svg[^>]*>)(<rect [^>]*?)height="[^"]+"/, `$1$2height="${vb2[3]}"`).replace(/<\/svg>\s*$/, txt + "</svg>"); parts = [svg]; } } } catch (_) {}
      return new _blob(parts, opts); };
    try { f(); } finally { window.Blob = _blob; } }; }
// ---- radar charts as their own SVG: one radar per suburb (those in view on the map, else all shown), for the radar wedges'
// statistics, with the key and the description
function downloadRadarSVG() {
  const axes = MAPV.axes.map(fillOf).filter((x) => x[3]).slice(0, 6); if (!axes.length) throw new Error("choose radar wedges first (Suburb glyph → Radar)");
  const norms = axes.map(normaliser), svgEl = $("#mv-map svg"), vb = svgEl && MAPV.layout !== "carto" ? vbOf(svgEl) : null;
  let subs = allSubs().filter(({ s }) => typeof resident !== "function" || resident(s));
  if (vb) { const inView = subs.filter(({ s }) => { const [x, y] = centroid(s); return x >= vb[0] && x <= vb[0] + vb[2] && -y >= vb[1] && -y <= vb[1] + vb[3]; }); if (inView.length) subs = inView; }
  subs = subs.slice().sort((a, b) => String(a.s.name).localeCompare(String(b.s.name))).slice(0, 400);
  const CELL = 150, R = 52, cols = Math.max(1, Math.min(8, Math.ceil(Math.sqrt(subs.length * 1.4)))), W = cols * CELL + 32, lf = +MSTYLE.legendSize || 13;
  const hasT = !!MSTYLE.title, top = 16 + (hasT ? +MSTYLE.titleSize * 1.5 : 0) + (axes.length + 1) * lf * 1.5 + 12, rows = Math.ceil(subs.length / cols);
  const lines = wrapText((MSTYLE.footnote || "").trim() || autoFootnote(true), Math.floor((W - 32) / (lf * 0.85 * 0.58))), H = top + rows * CELL + 16 + lines.length * lf * 1.2 + 10;
  let h = `<rect x="0" y="0" width="${W}" height="${H}" fill="${MSTYLE.bg}"/>`; let y = 16;
  if (hasT) { y += +MSTYLE.titleSize; h += `<text x="16" y="${y}" font-family="${esc(MSTYLE.titleFont)}" font-size="${MSTYLE.titleSize}" font-weight="700" fill="${MSTYLE.titleColour}">${esc(MSTYLE.title)}</text>`; y += +MSTYLE.titleSize * 0.5; }
  axes.forEach((a, i) => { y += lf * 1.5; h += `<rect x="16" y="${y - lf * 0.85}" width="${lf}" height="${lf}" fill="${AXIS_COL[i]}"/><text x="${22 + lf}" y="${y}" font-family="${esc(MSTYLE.legendFont)}" font-size="${lf}" fill="${MSTYLE.titleColour}">${esc(a[1])}</text>`; });
  y += lf * 1.4; h += `<text x="16" y="${y}" font-family="${esc(MSTYLE.legendFont)}" font-size="${lf * 0.85}" fill="${MSTYLE.titleColour}" fill-opacity=".75">Wedges clockwise from the top, in this order.</text>`;
  const prof = Array(72).fill(R);
  subs.forEach(({ s }, i) => { const cx = 16 + (i % cols) * CELL + CELL / 2, cy = top + Math.floor(i / cols) * CELL + CELL / 2 - 8;
    h += radarSVG(cx, -cy, prof, axes.map((a, j) => norms[j](a[3](s))), 1, s.name).replace(/vector-effect="non-scaling-stroke"/g, "")
      + `<text x="${cx}" y="${cy + R + 18}" text-anchor="middle" font-family="${esc(MSTYLE.labelFont)}" font-size="11" fill="${MSTYLE.labelColour}">${esc(s.name)}</text>`; });
  lines.forEach((l, i) => { h += `<text x="16" y="${top + rows * CELL + 16 + (i + 1) * lf * 1.2}" font-family="${esc(MSTYLE.legendFont)}" font-size="${lf * 0.85}" fill="${MSTYLE.titleColour}" fill-opacity=".75">${esc(l)}</text>`; });
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${Math.round(H)}">${h}</svg>`;
  const cs = getComputedStyle(document.documentElement); out = out.replace(/var\((--[a-z0-9-]+)\)/gi, (m, v) => cs.getPropertyValue(v).trim() || "#888888");
  const blob = new Blob([out], { type: "image/svg+xml" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `nz-water-radars-${new Date().toISOString().slice(0, 10)}.svg`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); toastMsg(`Radar charts exported (${subs.length} suburbs)`); return out; }
{ const f = exportDialogHTML; exportDialogHTML = function () { return f().replace("<button class=\"btn\" type=\"button\" data-msreset>", `<button class="btn" type="button" data-msradar title="One radar chart per suburb (those in view on the map), for the radar wedges' statistics">Download radar charts (SVG)</button><button class="btn" type="button" data-msreset>`)
    .replace('<b class="small" style="display:block;margin-top:8px">File</b>', `<label class="small" style="display:block;margin-top:8px"><input type="checkbox" data-ms="footOn" ${MSTYLE.footOn !== false ? "checked" : ""}> Include the description (under the map) at the foot</label><b class="small" style="display:block;margin-top:8px">File</b>`); }; }
document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("[data-msradar]")) { try { downloadRadarSVG(); } catch (err) { toastMsg("Export failed: " + err.message); } } });
