// ---------------------------------------------------------------- data map: anonymous territory tiles (docs/SPEC.md section 64)
// A third layout beside Geographic and Equal-area tiles: one equal tile per territory of the study, coloured by the statistic shown
// (the mean over its suburbs, weighted by residential sections). Nothing identifies a territory: no basemap, outlines, names,
// suburb counts, pools, labels or selection; tiles are arranged by value (not by place) and named by rank (T1 = highest).
"use strict";
function taTiles() {
  const f = fillOf(MAPV.fill), by = new Map();
  for (const { s, g } of allSubs()) { if (!resident(s)) continue; const key = s.ta || g.ta || g.label; const v = f[3] ? f[3](s) : null;
    const w = Math.max(1, +s.sections || 1), e = by.get(key) || { sw: 0, vw: 0 }; if (finite(v)) { e.sw += w; e.vw += v * w; } by.set(key, e); }
  const vals = [...by.values()].map((e) => (e.sw ? e.vw / e.sw : null));
  vals.sort((a, b) => (b == null) - (a == null) || (b ?? 0) - (a ?? 0));
  const n = vals.length, cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.6))), L = 1000;
  return { L, cols, rows: Math.ceil(n / cols), tiles: vals.map((v, i) => ({ v, rank: i + 1, x: (i % cols) * L, y: Math.floor(i / cols) * L })), f };
}
const taBox = (T) => { const pad = T.L * 0.4; return [-pad, -pad, T.cols * T.L + pad, T.rows * T.L + pad].map((v, i) => i < 2 ? v : v); };
{ const f = drawDataMap; drawDataMap = async function () {
    if (MAPV.layout !== "territory") return f();
    const host = $("#mv-map"); if (!host) return; const T = taTiles(), b = taBox(T), box = [b[0], b[1], b[2] - b[0], b[3] - b[1]];
    host.innerHTML = zoomMap("ovw", [], box).replace("</svg>", '<g id="mv-glyph"></g><g id="mv-pres"></g><g id="mv-lab" style="pointer-events:none"></g></svg>');
    const svg = host.querySelector("svg"); if (svg) { BATCH.view = null; setView(svg, box); }
    const i = $("#mv-info"); if (i) i.innerHTML = ""; legendHTML(); }; }
{ const f = dynLayers; dynLayers = function (svg, box) {
    if (MAPV.layout !== "territory") return f(svg, box);
    const gG = svg.querySelector("#mv-glyph"); if (!gG) return; const T = taTiles(), cl = T.f[3] ? scaleFor(T.f) : null, s = T.L * 0.92;
    gG.innerHTML = T.tiles.map((t) => { const c = colourOf(t.v, cl) || "var(--land)", tip = `T${t.rank}: ${finite(t.v) ? fmt(t.v, T.f[2]) : "no data"} (${T.f[1]})`;
      return `<g><rect x="${t.x}" y="${t.y}" width="${s}" height="${s}" rx="${s * 0.06}" fill="${c}" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"><title>${esc(tip)}</title></rect>`
        + `<text x="${t.x + s / 2}" y="${t.y + s / 2}" text-anchor="middle" dominant-baseline="middle" fill="var(--ink)" style="pointer-events:none;font-size:${s * 0.22}px;font-weight:600">T${t.rank}</text>`
        + `<text x="${t.x + s / 2}" y="${t.y + s * 0.78}" text-anchor="middle" fill="var(--ink)" style="pointer-events:none;font-size:${s * 0.13}px">${finite(t.v) ? esc(fmt(t.v, T.f[2])) : "–"}</text></g>`; }).join("");
    for (const id of ["mv-pres", "mv-lab", "mv-selx"]) { const g = svg.querySelector("#" + id); if (g) g.innerHTML = ""; }
    MAPV.note = `${T.tiles.length} territories, anonymous: ordered by value, named by rank (T1 = highest); no places or names are shown.`; }; }
{ const f = legendHTML; legendHTML = function () { f(); const b = document.querySelector('#mv-legend [data-mvlayout="tiles"]'); if (!b || b.parentNode.querySelector('[data-mvlayout="territory"]')) return;
    const n = b.cloneNode(true); n.dataset.mvlayout = "territory"; n.textContent = "Territory tiles (anonymous)"; n.setAttribute("aria-pressed", String(MAPV.layout === "territory"));
    n.title = "One tile per territory, coloured by the statistic; nothing identifies the territory"; b.after(n);
    if (MAPV.layout === "territory") { b.setAttribute("aria-pressed", "false"); const g = b.parentNode.querySelector('[data-mvlayout="geo"]'); if (g) g.setAttribute("aria-pressed", "false"); } }; }
// no suburb or region selection from the anonymous view; the Region detail button stays hidden there
document.addEventListener("click", (e) => { if (MAPV.layout === "territory" && e.target && e.target.closest && e.target.closest("#mv-map [data-mvsub]")) { e.stopPropagation(); e.preventDefault(); } }, true);
