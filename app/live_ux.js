// ---------------------------------------------------------------- UX pass (docs/SPEC.md section 45)
// The header has no region picker: pages that look at one region (Imagery, Validate, Explore's region
// detail) carry their own region switcher. Explore opens with its title and a section menu. Region menus show
// suburb counts. The info icon is drawn with CSS (the ⓘ character is missing from some fonts).
"use strict";
(() => { const st = document.createElement("style"); st.textContent = `
  .info-i{display:inline-flex;align-items:center;justify-content:center;width:1.05em;height:1.05em;border-radius:50%;border:1.5px solid currentColor;font:700 .7em/1 Georgia,serif;font-style:italic;vertical-align:.1em;color:var(--accent)}
  #who{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}
  #study{max-width:190px}
  header .bar .btn{padding:4px 9px}
  #sync-pill .tag{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:middle}
  .rbar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0 12px}
  .rbar .btn[aria-pressed="true"]{background:var(--accent);color:var(--accent-ink,#fff);border-color:var(--accent)}
  .exnav{position:sticky;top:var(--hdr-h,96px);z-index:5;display:flex;gap:4px;flex-wrap:wrap;background:var(--bg);padding:6px 0;margin:0 0 8px;border-bottom:1px solid var(--line)}
  .exnav a{font-size:.85rem;padding:3px 10px;border-radius:999px;text-decoration:none;border:1px solid var(--line);background:var(--panel)}`; document.head.appendChild(st); })();
const infoI = (title = "About this data") => `<span class="info-i" aria-label="${esc(title)}" title="${esc(title)}">i</span>`;

// regions a single-region page can switch between: the study's (loaded first; loading ones shown disabled), else all loaded
function regionBarHTML() {
  const st = studyOf_ && studyOf_(), ids = st ? studyIndex().map((r) => r.id) : Object.keys(D.regions || {});
  if (ids.length < 2 && D.regions[region]) return "";
  return `<div class="rbar small" role="group" aria-label="Region shown on this page"><span class="muted">Region</span>${ids.map((id) => { const ok = !!D.regions[id], on = id === region;
    const state = ok ? "" : D.empty[id] ? " · no data yet" : (typeof SYNC === "object" && SYNC.current.has(id)) ? " · loading…" : " · queued";
    return `<button type="button" class="btn" data-rbar="${esc(id)}" aria-pressed="${on}" ${ok ? "" : "disabled"} title="${ok ? "Show this region" : "Not loaded yet"}">${esc(regLabel(id))}${state}</button>`; }).join("")}</div>`;
}
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-rbar]"); if (!b || b.disabled) return;
  region = b.dataset.rbar; store.set("region", region); const y = scrollY; render(); scrollTo(0, y); });
for (const id of ["imagery", "validate"]) { const f = V[id]; if (f) V[id] = (...a) => f(...a).replace(/(<\/h1>)/, `$1${regionBarHTML()}`); }

// Explore: a section menu under the title (sticky while scrolling)
function exploreNavHTML() {
  const items = [["ex-overview", "Data map & regions"], ["ex-billing", "Billing"], ["tbl-top", "Summary tables"], ["ex-sources", "Sources"], ["ex-region", "Region detail"]];
  return `<nav class="exnav" aria-label="Explore sections">${items.map(([id, l]) => `<a href="#${id}">${esc(l)}</a>`).join("")}</nav>`;
}
document.addEventListener("click", (e) => { const a = e.target && e.target.closest && e.target.closest(".exnav a"); if (!a) return; e.preventDefault();
  const el = document.getElementById(a.getAttribute("href").slice(1)); if (el) { const h = (document.querySelector("header") || {}).offsetHeight || 0; scrollTo({ top: el.getBoundingClientRect().top + scrollY - h - 48, behavior: "smooth" }); } });

// header: no region picker (pages carry their own); the header height feeds the sticky section menu
const _rhUx = renderHeader;
renderHeader = function () {
  _rhUx();
  const sel = $("#region"), lab = sel && sel.closest && sel.closest("label"); if (lab) lab.style.display = "none";
  const h = document.querySelector("header"); if (h) document.documentElement.style.setProperty("--hdr-h", h.offsetHeight + "px");
};
// region menus anywhere on a page (Validate and Export scopes, ...) show suburb counts
function labelRegionOptions(root) {
  if (!D || !D.index) return;
  for (const o of root.querySelectorAll("select:not(#region) option")) { const r = D.index.find((x) => x.id === o.value);
    if (r && !/\(\d+\)\s*$/.test(o.textContent) && o.textContent.trim() === String(r.name).trim()) o.textContent = regLabel(r.id, r.name); }
}
new MutationObserver(() => { const m = $("#main"); if (m) labelRegionOptions(m); }).observe(document.body, { childList: true, subtree: true });

// ---- Explore: "Compare suburbs" for every region of the study (and regions added on Context), coloured like Context, with a
// log scale available on either axis (values <= 0 are left out of a log axis and counted), circle area = sections, tooltips
const EXS = { x: store.get("sx", "LotSize"), y: store.get("sy", "PercPool"), lx: store.get("ex-logx", "0") === "1", ly: store.get("ex-logy", "0") === "1" };
function exAxis(vals, log) {
  let a = Math.min(...vals), b = Math.max(...vals);
  if (log) { const la = Math.floor(Math.log10(a)), lb = Math.ceil(Math.log10(b)); a = 10 ** la; b = 10 ** (lb === la ? la + 1 : lb);
    const ticks = []; for (let e = Math.log10(a); e <= Math.log10(b) + 1e-9; e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= a * 0.999 && v <= b * 1.001) ticks.push(v); }
    const t = (v) => (Math.log10(v) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)); return { t, ticks: ticks.length > 9 ? ticks.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9) : ticks }; }
  if (a === b) { a -= 1; b += 1; } const pad = (b - a) * 0.05; a -= pad; b += pad;
  return { t: (v) => (v - a) / (b - a), ticks: Array.from({ length: 5 }, (_, i) => a + (b - a) * i / 4) };
}
function exScatterHTML() {
  const mx = M[EXS.x] || METRICS[0], my = M[EXS.y] || METRICS[1], regs = typeof cxRegions === "function" ? cxRegions() : [];
  const opt = (sel) => METRICS.map((x) => `<option value="${x.id}" ${x.id === sel ? "selected" : ""}>${esc(x.label)}</option>`).join("");
  const all = regs.flatMap((r) => r.g.suburbs.filter(resident).map((s) => ({ r, s, x: mx.get(s), y: my.get(s) }))).filter((p) => p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y));
  const pts = all.filter((p) => (!EXS.lx || p.x > 0) && (!EXS.ly || p.y > 0)), dropped = all.length - pts.length;
  const controls = `<div class="row small" style="gap:10px;flex-wrap:wrap"><label>X <select id="sx">${opt(mx.id)}</select></label><label><input type="checkbox" id="ex-logx" ${EXS.lx ? "checked" : ""}> log X</label>
    <label>Y <select id="sy">${opt(my.id)}</select></label><label><input type="checkbox" id="ex-logy" ${EXS.ly ? "checked" : ""}> log Y</label></div>`;
  if (pts.length < 2) return `<div class="card" id="ex-compare"><h3>Compare suburbs across the study's regions</h3>${controls}<p class="muted small">Not enough suburbs with both values${dropped ? ` (${dropped} left out: zero or negative on a log axis)` : ""}.</p></div>`;
  const W = 640, H = 320, L = 58, R = 18, T = 10, B = 44, ax = exAxis(pts.map((p) => p.x), EXS.lx), ay = exAxis(pts.map((p) => p.y), EXS.ly);
  const px = (v) => L + (W - L - R) * ax.t(v), py = (v) => T + (H - T - B) * (1 - ay.t(v));
  const lab = (v, d) => Math.abs(v) >= 1e4 ? fmt(v / 1e3, 0) + "k" : fmt(v, Math.abs(v) < 10 ? Math.max(d, 1) : d);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(my.label)} against ${esc(mx.label)}" style="width:100%;height:auto">`;
  for (const v of ax.ticks) s += `<line x1="${px(v)}" x2="${px(v)}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${px(v)}" y="${H - B + 14}" text-anchor="middle" font-size="11" fill="var(--muted)">${lab(v, mx.d)}</text>`;
  for (const v of ay.ticks) s += `<line x1="${L}" x2="${W - R}" y1="${py(v)}" y2="${py(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${py(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${lab(v, my.d)}</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--ink)">${esc(mx.label)}${EXS.lx ? " (log)" : ""}</text><text x="14" y="${(T + H - B) / 2}" text-anchor="middle" font-size="12" fill="var(--ink)" transform="rotate(-90 14 ${(T + H - B) / 2})">${esc(my.label)}${EXS.ly ? " (log)" : ""}</text>`;
  for (const p of pts.slice().sort((a, b) => (b.s.sections || 0) - (a.s.sections || 0))) {
    const rr = Math.max(4, Math.min(14, Math.sqrt(+p.s.sections || 100) / 5)), tip = `${mName(p.s)} · ${regLabel(p.r.k, p.r.g.label)}\n${mx.label}: ${fmt(p.x, mx.d)}\n${my.label}: ${fmt(p.y, my.d)}\nsections: ${fmt(p.s.sections)}`;
    s += `<circle cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="${rr.toFixed(1)}" fill="${p.r.col}" fill-opacity=".8" stroke="var(--panel)" stroke-width="1.5" data-ex-tip="${esc(tip)}" data-ex-id="${p.s.linz_id}"><title>${esc(tip)}</title></circle>`; }
  const legend = regs.filter((r) => pts.some((p) => p.r === r)).map((r) => `<span style="margin-right:10px;white-space:nowrap"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${r.col};margin-right:5px;vertical-align:-1px"></span>${esc(regLabel(r.k, r.g.label))}</span>`).join("");
  return `<div class="card" id="ex-compare" style="position:relative"><h3>Compare suburbs across the study's regions</h3>${controls}${s}</svg>
    <div id="ex-tip" class="small" style="position:absolute;display:none;pointer-events:none;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:4px 8px;white-space:pre;box-shadow:0 2px 8px rgba(0,0,0,.15);z-index:5"></div>
    <div class="legend small" style="margin-top:4px">${legend} · circle size = residential sections</div>
    <p class="small muted" style="margin:4px 0 0">${fmt(pts.length)} suburbs${dropped ? ` · ${dropped} left out (zero or negative values can't go on a log axis)` : ""}.</p></div>`;
}
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a), i = h.indexOf('<div class="card"><h3>Compare suburbs across both regions</h3>'); if (i < 0) return h;
    const end = h.indexOf("circle size = sections</div></div>", i); if (end < 0) return h;
    return h.slice(0, i) + exScatterHTML() + h.slice(end + "circle size = sections</div></div>".length); }; }
document.addEventListener("change", (e) => { const t = e.target; if (!t || stage !== "explore") return;
  if (t.id === "ex-logx" || t.id === "ex-logy") { EXS[t.id === "ex-logx" ? "lx" : "ly"] = t.checked; store.set(t.id, t.checked ? "1" : "0"); }
  else if (t.id === "sx" || t.id === "sy") EXS[t.id === "sx" ? "x" : "y"] = t.value; else return;
  const c = $("#ex-compare"); if (c) c.outerHTML = exScatterHTML(); });
document.addEventListener("mousemove", (e) => { const tip = $("#ex-tip"); if (!tip) return; const p = e.target && e.target.closest && e.target.closest("[data-ex-tip]");
  if (!p) { tip.style.display = "none"; return; } const box = tip.parentElement.getBoundingClientRect(); tip.textContent = p.dataset.exTip; tip.style.display = "block";
  tip.style.left = Math.min(e.clientX - box.left + 12, box.width - tip.offsetWidth - 4) + "px"; tip.style.top = (e.clientY - box.top + 12) + "px"; });
