// ---------------------------------------------------------------- UX pass (docs/SPEC.md section 45)
// The header has no region picker: pages that look at one region (Imagery, Validate, Explore's region detail, Context's
// single-region detail) carry their own region switcher. Explore opens with its title and a section menu. Region menus show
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
{ const f = V.context; if (f) V.context = (...a) => f(...a).replace(/(<summary><b>Single-region detail:[\s\S]*?<\/summary>)/, `$1${regionBarHTML()}`); }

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
