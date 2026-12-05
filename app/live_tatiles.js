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
// ---- anonymous territory tiles: one square per territory, area proportional to its water service, ordered by value
function taTiles() {
  const f = fillOf(MAPV.fill), st = studyOf_(), inStudy = (c) => st && (st.ta_codes || []).includes(c);
  const codes = new Set((BATCH.tas || []).map((t) => t.code).filter((c) => MAPV.taScope === "all" || inStudy(c)));
  const by = new Map([...codes].map((c) => [c, { sw: 0, vw: 0, sec: 0 }]));
  for (const { s, g } of allSubs()) { if (!resident(s)) continue; const c = taOfSub(s, g); if (!c) continue; const e = by.get(c) || { sw: 0, vw: 0, sec: 0 }; by.set(c, e);
    const w = Math.max(1, +s.sections || 1); e.sec += +s.sections || 0; const v = WS_TA[f[0]] ? null : f[3] ? f[3](s) : null; if (finite(v)) { e.sw += w; e.vw += v * w; } }
  const list = [...by.entries()].map(([c, e]) => ({ v: WS_TA[f[0]] ? WS_TA[f[0]](c) : e.sw ? e.vw / e.sw : null, size: MAPV.taSize === "equal" ? 1 : MAPV.taSize === "connections" ? ((taMeters(c) || {}).conn || null) : e.sec || null }));
  list.sort((a, b) => (b.v == null) - (a.v == null) || (b.v ?? 0) - (a.v ?? 0) || (b.size || 0) - (a.size || 0));
  const maxS = Math.max(1, ...list.map((t) => t.size || 0)), n = list.length, cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.6))), L = 1000;
  return { L, cols, rows: Math.ceil(n / cols), f, tiles: list.map((t, i) => ({ ...t, rank: i + 1, x: (i % cols) * L, y: Math.floor(i / cols) * L, k: t.size ? Math.max(0.12, Math.sqrt(t.size / maxS)) : 0.12 })) };
}
{ const f = drawDataMap; drawDataMap = async function () {
    if (MAPV.layout !== "territory") return f();
    const host = $("#mv-map"); if (!host) return; try { if (!BATCH.tas) BATCH.tas = await q(sb.rpc("ta_outlines", { p_tol: 200 })); } catch (_) { BATCH.tas = BATCH.tas || []; }
    const T = taTiles(), pad = T.L * 0.3, box = [-pad, -pad, T.cols * T.L + 2 * pad, T.rows * T.L + 2 * pad];
    host.innerHTML = zoomMap("ovw", [], box).replace("</svg>", '<g id="mv-glyph"></g><g id="mv-pres"></g><g id="mv-lab" style="pointer-events:none"></g></svg>');
    const svg = host.querySelector("svg"); if (svg) { BATCH.view = null; setView(svg, box); MAPV.study = "__territory"; }   // the map layouts reset their view after this
    const i = $("#mv-info"); if (i) i.innerHTML = ""; legendHTML(); }; }
{ const f = dynLayers; dynLayers = function (svg, box) {
    if (MAPV.layout !== "territory") return f(svg, box);
    const gG = svg.querySelector("#mv-glyph"); if (!gG) return; const T = taTiles(), cl = T.f[3] ? scaleFor(T.f) : null;
    gG.innerHTML = T.tiles.map((t) => { const s = T.L * 0.92 * t.k, x = t.x + (T.L * 0.92 - s) / 2, y = t.y + (T.L * 0.92 - s) / 2, c = colourOf(t.v, cl) || "var(--land)";
      const tip = `T${t.rank}: ${finite(t.v) ? fmt(t.v, T.f[2]) : "no data"} (${T.f[1]})`;
      return `<g><rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.06}" fill="${c}" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"><title>${esc(tip)}</title></rect>`
        + (s > T.L * 0.3 ? `<text x="${x + s / 2}" y="${y + s / 2}" text-anchor="middle" dominant-baseline="middle" fill="var(--ink)" style="pointer-events:none;font-size:${s * 0.22}px;font-weight:600">T${t.rank}</text>` : "") + `</g>`; }).join("");
    for (const id of ["mv-pres", "mv-lab", "mv-selx"]) { const g = svg.querySelector("#" + id); if (g) g.innerHTML = ""; }
    MAPV.note = `${T.tiles.length} territories, anonymous: ordered by value (T1 = highest), area ∝ ${MAPV.taSize === "equal" ? "equal" : MAPV.taSize === "connections" ? "water connections" : "residential sections"}; no places or names.`;
    const n = $("#mv-note"); if (n) n.textContent = MAPV.note; }; }
document.addEventListener("click", (e) => { const t = e.target; if (!t || !t.closest) return; let b;
  if (MAPV.layout === "territory" && t.closest("#mv-map [data-mvsub]")) { e.stopPropagation(); e.preventDefault(); return; }
  if ((b = t.closest("[data-mvscope]"))) { MAPV.taScope = b.dataset.mvscope; store.set("map-tascope", MAPV.taScope); return restyle(true); }
  if ((b = t.closest("[data-mvcat]"))) { const g = b.dataset.mvcat; MAPV.cats.has(g) ? MAPV.cats.delete(g) : MAPV.cats.add(g); store.set("map-cats", JSON.stringify([...MAPV.cats])); return legendHTML(); } }, true);
document.addEventListener("change", (e) => { const t = e.target; if (t && t.dataset && t.dataset.mvtasize) { MAPV.taSize = t.dataset.mvtasize; store.set("map-tasize", MAPV.taSize); restyle(true); } });
// the Region detail button belongs to the map layouts with suburbs
{ const f = drawDataMap; drawDataMap = async function () { await f(); if (MAPV.layout === "territory") { const b = $('#mv-map [data-extab2="region"]'); if (b) b.remove(); } }; }
