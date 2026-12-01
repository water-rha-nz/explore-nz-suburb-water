
// ---------------------------------------------------------------- Explore: summary tables per provider and per suburb
// For the regions in scope (the chosen study's, or all loaded): one row per provider with each statistic aggregated over its
// suburbs (mean weighted by residential sections; hover for the median, range and number of suburbs), and one sortable row per
// suburb. The data type (statistic source group) is selectable; both tables download as CSV.
const TBL = { type: store.get("tbl-type", "all"), sort: store.get("tbl-sort", "name"), dir: +store.get("tbl-dir", "1") };
const tblGroups = () => [...new Set(METRICS.map((m) => m.src || "Other"))];
// the statistics chosen for export (Export builder) also choose the table columns; the data type narrows them further
const tblMetrics = () => { xbDefaults(); return METRICS.filter((m) => XB.metrics.has(m.id) && (TBL.type === "all" || (m.src || "Other") === TBL.type)); };
function tblPickerHTML() {
  xbDefaults();
  const groups = {}; for (const m of METRICS) (groups[m.src || "Other"] = groups[m.src || "Other"] || []).push(m);
  return `<details style="margin:0 0 8px"><summary class="small">Statistics: ${XB.metrics.size} of ${METRICS.length} chosen (shared with the Export builder)</summary>
    <div class="small" style="max-height:150px;overflow:auto;margin-top:4px">${Object.entries(groups).map(([g, ms]) => `<div><b>${esc(g)}</b> ${ms.map((m) => `<label style="display:inline-flex;gap:4px;margin:2px 10px 2px 0"><input type="checkbox" data-xb-metric="${esc(m.id)}" ${XB.metrics.has(m.id) ? "checked" : ""}> ${esc(m.label)}</label>`).join("")}</div>`).join("")}
    <button class="btn" type="button" data-xb-metrics="all" style="padding:0 6px">All</button> <button class="btn" type="button" data-xb-metrics="none" style="padding:0 6px">None</button></div></details>`;
}
const tblSubs = () => studyRegions().flatMap(([k, g]) => g.suburbs.filter(resident).map((s) => ({ s, k, g })));
const provName = (code) => ((D.water_rates || []).find((w) => w.PROVIDER === code) || {}).name || code || "–";
function tblAggregate(rows, m) {
  const v = rows.map(({ s }) => [m.get(s), +s.sections || 0]).filter(([x]) => x != null && isFinite(x));
  if (!v.length) return null;
  const w = v.reduce((a, [, n]) => a + n, 0), mean = w ? v.reduce((a, [x, n]) => a + x * n, 0) / w : v.reduce((a, [x]) => a + x, 0) / v.length;
  const xs = v.map(([x]) => x).sort((a, b) => a - b), med = xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
  return { mean, med, min: xs[0], max: xs[xs.length - 1], n: xs.length, weighted: !!w };
}
function providerRows() {
  const by = new Map();
  for (const r of tblSubs()) { const p = r.g.provider || "–"; if (!by.has(p)) by.set(p, []); by.get(p).push(r); }
  return [...by].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([p, rows]) => ({ p, rows, regions: [...new Set(rows.map((r) => regLabel(r.k, r.g.label)))], sections: rows.reduce((a, { s }) => a + (+s.sections || 0), 0) }));
}
function tablesHTML() {
  const ms = tblMetrics(), subs = tblSubs(), st = studyOf_ && studyOf_();
  const missing = st ? (D.index || []).filter((r) => (st.ta_codes || []).includes(r.ta_code) && !D.regions[r.id] && r.status === "published") : [];
  const head = (k, l, t = "") => `<th class="${k === "name" || k === "ta" || k === "prov" ? "l" : ""}" data-tbl-sort="${esc(k)}" style="cursor:pointer;white-space:nowrap" title="${esc(t || "Sort")}">${esc(l)}${TBL.sort === k ? (TBL.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  const prov = providerRows();
  const pTable = `<table><thead><tr><th class="l">Provider</th><th class="l">Regions</th><th>Suburbs</th><th>Sections</th>${ms.map((m) => `<th title="${esc(m.label)} (${esc(m.src || "")})">${esc(m.label)}</th>`).join("")}</tr></thead><tbody>
    ${prov.map(({ p, rows, regions, sections }) => `<tr><td class="l" title="${esc(p)}"><b>${esc(providerLegalName(p))}</b></td><td class="l small">${esc(regions.join(", "))}</td><td>${fmt(rows.length)}</td><td>${fmt(sections)}</td>
      ${ms.map((m) => { const a = tblAggregate(rows, m); return a ? `<td title="${esc(`${a.weighted ? "Mean weighted by sections" : "Mean"}; median ${fmt(a.med, m.d)}; range ${fmt(a.min, m.d)}–${fmt(a.max, m.d)}; ${a.n} suburbs`)}">${fmt(a.mean, m.d)}</td>` : "<td>–</td>"; }).join("")}</tr>`).join("") || `<tr><td colspan="${4 + ms.length}" class="muted">No suburbs in scope.</td></tr>`}</tbody></table>`;
  const key = (r) => TBL.sort === "name" ? mName(r.s) : TBL.sort === "ta" ? (r.s.ta || r.g.label) : TBL.sort === "prov" ? (r.g.provider || "") : TBL.sort === "sections" ? (+r.s.sections || 0) : (() => { const m = METRICS.find((x) => x.id === TBL.sort); const v = m && m.get(r.s); return v == null || !isFinite(v) ? null : v; })();
  const sorted = subs.slice().sort((a, b) => { const x = key(a), y = key(b); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * TBL.dir; });
  const sTable = `<table><thead><tr>${head("name", "Suburb")}${head("ta", "Territory")}${head("prov", "Provider")}${head("sections", "Sections")}${ms.map((m) => head(m.id, m.label, `${m.label} (${m.src || ""}): click to sort`)).join("")}</tr></thead><tbody>
    ${sorted.map((r) => `<tr><td class="l">${esc(mName(r.s))}</td><td class="l small">${esc(r.s.ta || r.g.label)}</td><td class="l small" title="${esc(r.g.provider || "")}">${esc(r.g.provider ? providerLegalName(r.g.provider) : "–")}</td><td>${fmt(r.s.sections)}</td>${ms.map((m) => `<td>${fmt(m.get(r.s), m.d)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  return `<h2 id="tbl-top">Summary tables</h2>
    <div class="row" style="margin-bottom:8px"><label class="small">Data type <select id="tbl-type"><option value="all" ${TBL.type === "all" ? "selected" : ""}>All statistics</option>${tblGroups().map((g) => `<option value="${esc(g)}" ${TBL.type === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select></label>
      <span class="small muted">${st ? `Study: ${esc(st.name)}` : "All loaded regions"} · ${fmt(subs.length)} suburbs with residential sections</span>
      ${missing.length ? `<button class="btn" type="button" id="tbl-load">Load ${missing.length} more region${missing.length === 1 ? "" : "s"} of the study</button>` : ""}</div>
    ${tblPickerHTML()}
    <h3>Per provider</h3><p class="small muted">Each figure is the mean over the provider's suburbs, weighted by residential sections. Hover for the median, the range and the number of suburbs.</p>
    <div class="card scroll">${pTable}</div><p><button class="btn" type="button" data-tbl-dl="provider">Download per-provider CSV</button></p>
    <h3>Per suburb</h3><p class="small muted">Click a column heading to sort.</p>
    <div class="card scroll" style="max-height:520px">${sTable}</div><p><button class="btn" type="button" data-tbl-dl="suburb">Download per-suburb CSV</button></p>`;
}
const _vExploreTbl = V.explore;
V.explore = (...a) => { const html = _vExploreTbl(...a); return D && D.regions && Object.keys(D.regions).length && !/Before this step|isn't prepared yet/.test(html) ? html + tablesHTML() : html; };
// a statistic ticked here (or in the Export builder) redraws the tables; the builder's own handler saves the choice
document.addEventListener("change", (e) => { if (e.target && e.target.dataset && e.target.dataset.xbMetric && stage === "explore") setTimeout(() => { render(); const x = $("#tbl-top"); if (x && x.scrollIntoView) x.scrollIntoView(); }, 0); });
document.addEventListener("change", (e) => { if (e.target && e.target.id === "tbl-type") { TBL.type = e.target.value; store.set("tbl-type", TBL.type); render(); setTimeout(() => { const t = $("#tbl-top"); if (t && t.scrollIntoView) t.scrollIntoView(); }, 0); } });
document.addEventListener("click", async (e) => {
  const t = e.target; if (!t || !t.closest) return;
  const h = t.closest("[data-tbl-sort]");
  if (h) { const k = h.dataset.tblSort; TBL.dir = TBL.sort === k ? -TBL.dir : 1; TBL.sort = k; store.set("tbl-sort", k); store.set("tbl-dir", String(TBL.dir)); render(); setTimeout(() => { const x = $("#tbl-top"); if (x && x.scrollIntoView) x.scrollIntoView(); }, 0); return; }
  if (t.id === "tbl-load") { const st = studyOf_ && studyOf_(); const ids = st ? (D.index || []).filter((r) => (st.ta_codes || []).includes(r.ta_code) && !D.regions[r.id] && r.status === "published").map((r) => r.id) : [];
    t.disabled = true; t.textContent = "Loading…"; try { await ensureRegions(ids, (i, n, nm) => { t.textContent = `Loading ${i} of ${n}: ${nm}…`; }); } catch (err) { toastMsg(err.message); } render(); return; }
  const dl = t.closest("[data-tbl-dl]"); if (!dl) return;
  const ms = tblMetrics(), stamp = new Date().toISOString().slice(0, 10), tag = TBL.type === "all" ? "all" : TBL.type.replace(/[^\w]+/g, "_").toLowerCase();
  if (dl.dataset.tblDl === "provider") download(`provider_summary_${tag}_${stamp}.csv`, csv([["PROVIDER", "NAME", "REGIONS", "SUBURBS", "SECTIONS", ...ms.flatMap((m) => [m.id + "_MEAN_W", m.id + "_MEDIAN", m.id + "_MIN", m.id + "_MAX", m.id + "_N"])],
    ...providerRows().map(({ p, rows, regions, sections }) => [p, provName(p), regions.join("; "), rows.length, sections, ...ms.flatMap((m) => { const a = tblAggregate(rows, m); return a ? [+a.mean.toFixed(m.d + 1), +a.med.toFixed(m.d + 1), +a.min.toFixed(m.d + 1), +a.max.toFixed(m.d + 1), a.n] : ["", "", "", "", 0]; })])]));
  else download(`suburb_summary_${tag}_${stamp}.csv`, csv([["M_SUBURB", "M_TERRITORY", "PRVDR", "SECTIONS", ...ms.map((m) => m.id)],
    ...tblSubs().map(({ s, g }) => [mName(s), s.ta || g.label, g.provider || "", s.sections ?? "", ...ms.map((m) => { const v = m.get(s); return v == null || !isFinite(v) ? "" : +(+v).toFixed(m.d); })])]));
});

// ---------------------------------------------------------------- Explore: billing beneath "Regions in this study"
// Billing is per region / territory: each in-scope region gets the charges of its territorial authority (water_rates.ta_code),
// else its provider's territory-wide rows (no ta_code). Periods run from their start date to the day before the next period of the
// same provider and territory. Read from the database when shown.
const BILL = { rows: null, key: "" };
function billRegions() {
  const st = studyOf_ && studyOf_();
  return (D.index || []).filter((r) => (!st || (st.ta_codes || []).includes(r.ta_code)) && (BG.all || D.regions[r.id])).map((r) => {
    const ta = (BATCH.tas || []).find((t) => t.code === r.ta_code) || {};
    return { id: r.id, name: regLabel(r.id, r.name || r.id), ta_code: r.ta_code, ta_name: ta.name || r.ta_code || "", prvdr: ((D.regions || {})[r.id] || {}).provider || r.prvdr || (ta.prvdrs || [])[0] || "" };
  });
}
// kept for callers that want providers in scope
function billProviders() { const out = new Map(); for (const r of billRegions()) if (r.prvdr) { if (!out.has(r.prvdr)) out.set(r.prvdr, []); out.get(r.prvdr).push(r.name); } return out; }
// charges are read by the territories of the regions in scope (any provider)
async function loadBilling() {
  const tas = [...new Set(billRegions().map((r) => r.ta_code).filter(Boolean))].sort(), key = tas.join(",");
  if (BILL.key === key && BILL.rows && BILL.rows.length) return;   // empty results are re-read next time
  BILL.key = key; BILL.rows = null;
  try { BILL.rows = tas.length ? await q(sb.from("water_rates").select("prvdr,ta_code,valid_from,charging_type,fixed_pa,volumetric_pa,threshold_lpd,threshold_rule,threshold_meaning,water_only,value_rate,value_basis,date_est,note,source_url,website_url,policy_url,verified,tariff,providers(name)").in("ta_code", tas).order("ta_code").order("valid_from")) : []; }
  catch (e) { BILL.rows = []; BILL.err = e.message; }
  // financial years the timelines cover with no charge period recorded (editors): territory codes and years only
  BILL.gaps = null;
  if (can("editor") && tas.length) try { BILL.gaps = (await q(sb.rpc("charge_gaps"))).filter((g) => tas.includes(g.ta_code)); } catch (e) { BILL.gaps = null; }
  const el = $("#bill-body"); if (el) { el.innerHTML = billingTable(); bgFilter(); }
}
const dayBeforeISO = (d) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
// a region's charges are its territory's (whichever provider bills it); each provider's periods end the day before its next one.
// linked = the provider the study links the region to; differs = the territory is billed by another provider.
function regionCharges(reg, all) {
  const rows = all.filter((w) => w.ta_code && w.ta_code === reg.ta_code).slice().sort((x, y) => x.prvdr < y.prvdr ? -1 : x.prvdr > y.prvdr ? 1 : x.valid_from < y.valid_from ? -1 : 1);
  return rows.map((w, i) => { const nx = rows[i + 1] && rows[i + 1].prvdr === w.prvdr ? rows[i + 1].valid_from : null;
    return { ...w, end: nx ? dayBeforeISO(nx) : "", linked: reg.prvdr || "", differs: !!(reg.prvdr && reg.prvdr !== w.prvdr) }; });
}
function chargeGapsHTML() {
  if (!BILL.gaps || !BILL.gaps.length) return "";
  const by = new Map(); for (const g of BILL.gaps) { if (!by.has(g.ta_code)) by.set(g.ta_code, { name: g.ta_name || g.ta_code, all: 0, miss: [] }); const b = by.get(g.ta_code); b.all++; if (!g.covered) b.miss.push(g.fy_start); }
  const fy = (d) => { const y = +String(d).slice(0, 4); return `${y}/${String((y + 1) % 100).padStart(2, "0")}`; };
  const miss = [...by].filter(([, b]) => b.miss.length);
  if (!miss.length) return `<p class="small" style="margin:8px 0 0"><span class="tag ok">complete</span> Every financial year in this study's timelines has charges recorded.</p>`;
  return `<div class="note" style="margin-top:8px"><b>Charge years not yet recorded</b> for the timelines (climate dates) of regions in scope; exports fall back to the closest period for these years:
    <ul class="small" style="margin:4px 0 0">${miss.map(([ta, b]) => `<li>${esc(b.name)} (${esc(ta)}): ${b.miss.map(fy).join(", ")} <span class="muted">(${b.all - b.miss.length} of ${b.all} years recorded)</span></li>`).join("")}</ul></div>`;
}
// a threshold is shown with the side the per-m³ charge applies to and what the threshold is
const THR_RULE = { above: "per-m³ charge applies above it", below: "per-m³ rate applies up to it" };
function thresholdCell(r) {
  if (r.threshold_lpd == null && !r.threshold_rule) return "–";
  const amt = r.threshold_lpd == null ? "allowance (volume not stated)" : `${fmt(r.threshold_lpd)} L/day`;
  return `<span title="${esc(r.threshold_meaning || "")}">${amt}${r.threshold_rule ? `<br><span class="muted">${esc(THR_RULE[r.threshold_rule] || r.threshold_rule)}</span>` : ""}${r.threshold_meaning ? " " + infoI(r.threshold_meaning) : ""}</span>`;
}
// Billing as an interactive table (docs/SPEC.md section 42): full history, or the latest period inside the study's timelines per
// provider and territory; columns can be sorted, moved, filtered and highlighted; Copy puts the shown rows on the clipboard as
// tab-separated text with the naming columns plus the highlighted columns (all columns when none is highlighted).
const BG = { all: store.get("bg-all", "0") === "1", view: store.get("bg-view", "full"), sort: jget("bg-sort", null), filt: {}, hi: new Set(jget("bg-hi", [])), order: { full: jget("bg-order-full", null), latest: jget("bg-order-latest", null) } };
const bgSave = () => { store.set("bg-view", BG.view); store.set("bg-sort", JSON.stringify(BG.sort)); store.set("bg-hi", JSON.stringify([...BG.hi])); store.set("bg-order-full", JSON.stringify(BG.order.full)); store.set("bg-order-latest", JSON.stringify(BG.order.latest)); };
// a region's study window: its own timeline (3 · Load), else the study's timeline for its territory (2 · Configure), else open
function studyWindow(id) {
  const r = (D.index || []).find((x) => x.id === id) || {}, own = r.timeline || {}, has = (t) => t && (t.climate_start || t.climate_end);
  const t = has(own) ? own : (BATCH.tl || {})[r.ta_code] || {};
  return { from: t.climate_start || "", to: t.climate_end || "" };
}
const fyLabel = (d) => { if (!d) return ""; const y = +String(d).slice(0, 4), m = +String(d).slice(5, 7); const s = m >= 7 ? y : y - 1; return `${s}/${String((s + 1) % 100).padStart(2, "0")}`; };
const money = (v, d = 2) => v == null || v === "" ? "" : "$" + fmt(v, d);
const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : "";
// columns: id, label, naming (always copied), text(row) for copying / filtering / sorting, html(row) to show, num for numeric sorting
const BG_COMMON = [
  { id: "charging", label: "Charging", text: (x) => x.r.charging_type || "", html: (x) => esc(x.r.charging_type || "–") + (x.r.water_only ? "" : ' <span class="tag warn" title="The original tool\'s figures, not yet researched: they may include wastewater">may include wastewater</span>') },
  { id: "fixed", label: "Water fixed NZD/yr", num: true, text: (x) => x.r.fixed_pa ?? "", html: (x) => money(x.r.fixed_pa) || "–" },
  { id: "vol", label: "Water NZD/m³", num: true, text: (x) => x.r.volumetric_pa ?? "", html: (x) => money(x.r.volumetric_pa) || "–" },
  { id: "thr", label: "Threshold L/day", num: true, text: (x) => x.r.threshold_lpd ?? "", html: (x) => thresholdCell(x.r) },
  { id: "rule", label: "Per-m³ charge applies", text: (x) => x.r.threshold_rule === "above" ? "above the threshold" : x.r.threshold_rule === "below" ? "up to the threshold" : "", html: (x) => esc(x.r.threshold_rule === "above" ? "above the threshold" : x.r.threshold_rule === "below" ? "up to the threshold" : "–") },
  { id: "meaning", label: "What the threshold is", text: (x) => x.r.threshold_meaning || "", html: (x) => x.r.threshold_meaning ? `<span class="small">${esc(x.r.threshold_meaning)}</span>` : "–" },
  { id: "value", label: "Water per $1M of value", num: true, text: (x) => x.r.value_rate == null ? "" : +(x.r.value_rate * 1e6).toFixed(2), html: (x) => x.r.value_rate == null ? "–" : `$${fmt(x.r.value_rate * 1e6)}` },
  { id: "basis", label: "Value basis", text: (x) => x.r.value_basis || "", html: (x) => esc(x.r.value_basis || "–") },
  { id: "checked", label: "Checked", text: (x) => (x.r.verified ? "verified " : "not verified ") + (x.r.date_est || ""), html: (x) => (x.r.verified ? '<span class="tag ok">verified</span>' : '<span class="tag warn">not verified</span>') + (x.r.date_est ? ` ${esc(x.r.date_est)}` : "") },
  { id: "web", label: "Website", text: (x) => x.r.website_url || "", html: (x) => link(x.r.website_url, "website") || "–" },
  { id: "policy", label: "Pricing policy", text: (x) => x.r.policy_url || x.r.source_url || "", html: (x) => link(x.r.policy_url || x.r.source_url, "pricing policy") || "–" },
  { id: "note", label: "Note", text: (x) => (x.r.note || "").replace(/\s+/g, " "), html: (x) => x.r.note ? `<span class="muted small" title="${esc(x.r.note)}">${esc(x.r.note.length > 90 ? x.r.note.slice(0, 88) + "…" : x.r.note)}</span>` : "" },
];
const bgProvName = (x) => (x.r.providers || {}).name || providerLegalName(x.r.prvdr);
const BG_COLS = {
  full: [
    { id: "region", label: "Region", naming: true, text: (x) => x.reg.name, html: (x) => `<b>${esc(x.reg.name)}</b>` },
    { id: "territory", label: "Territory", naming: true, text: (x) => x.reg.ta_name, html: (x) => esc(x.reg.ta_name) },
    { id: "provider", label: "Provider", naming: true, text: (x) => bgProvName(x), html: (x) => `<span title="${esc(x.r.prvdr)}">${esc(bgProvName(x))}</span>${x.r.differs ? ` <span class="tag warn" title="The study links this region to ${esc(x.r.linked)}">study: ${esc(x.r.linked)}</span>` : ""}` },
    { id: "start", label: "From", text: (x) => x.r.valid_from || "", html: (x) => esc(x.r.valid_from || "") + (x.cur ? ' <span class="tag ok">current</span>' : "") },
    { id: "end", label: "To", text: (x) => x.r.end || "", html: (x) => esc(x.r.end || "now") },
    ...BG_COMMON],
  latest: [
    { id: "provider", label: "Provider", naming: true, text: (x) => bgProvName(x), html: (x) => `<b title="${esc(x.r.prvdr)}">${esc(bgProvName(x))}</b>` },
    { id: "territory", label: "Territory", naming: true, text: (x) => x.reg.ta_name, html: (x) => esc(x.reg.ta_name) },
    { id: "regions", label: "Regions", naming: true, text: (x) => x.regions.join("; "), html: (x) => `<span class="small">${esc(x.regions.join(", "))}</span>` },
    { id: "year", label: "Year", text: (x) => fyLabel(x.r.valid_from), html: (x) => `${esc(fyLabel(x.r.valid_from))}<br><span class="muted small">${esc(x.r.valid_from)} to ${esc(x.r.end || "now")}</span>` },
    { id: "window", label: "Study timeline", text: (x) => `${x.win.from || "start"} to ${x.win.to || "latest"}`, html: (x) => `<span class="small">${esc(x.win.from || "start")} to ${esc(x.win.to || "latest")}</span>` },
    ...BG_COMMON],
};
// rows: every period per region (full), or per provider and territory the latest period starting on or before the end of the
// study's timelines for its regions (latest; a territory with no period inside the window keeps its earliest, marked)
function bgRows() {
  const today = new Date().toISOString().slice(0, 10), regs = billRegions(), out = [];
  if (BG.view === "full") {
    for (const reg of regs) { const ch = regionCharges(reg, BILL.rows);
      if (!ch.length) out.push({ reg, r: { charging_type: "No charges recorded for this territory yet", water_only: true }, empty: true });
      for (const r of ch) out.push({ reg, r, cur: r.valid_from <= today && (!r.end || r.end >= today) }); }
    return out;
  }
  const groups = new Map();
  for (const reg of regs) { const ch = regionCharges(reg, BILL.rows), w = studyWindow(reg.id);
    if (!ch.length) { const k = "none|" + reg.ta_code; if (!groups.has(k)) groups.set(k, { reg, r: { charging_type: "No charges recorded for this territory yet", water_only: true }, regions: [], win: w, empty: true }); groups.get(k).regions.push(reg.name); continue; }
    const inWin = ch.filter((r) => (!w.to || r.valid_from <= w.to) && (!w.from || !r.end || r.end >= w.from));
    const pick = inWin.length ? inWin[inWin.length - 1] : ch[0];
    const k = pick.prvdr + "|" + reg.ta_code, g = groups.get(k);
    if (!g) groups.set(k, { reg, r: pick, regions: [reg.name], win: { ...w } });
    else { g.regions.push(reg.name); if (pick.valid_from > g.r.valid_from) g.r = pick;
      if (!w.from || (g.win.from && w.from < g.win.from)) g.win.from = w.from; if (!w.to || (g.win.to && w.to > g.win.to)) g.win.to = w.to; } }
  return [...groups.values()];
}
function bgCols() {
  const all = BG_COLS[BG.view], ord = BG.order[BG.view];
  if (!ord) return all;
  const by = new Map(all.map((c) => [c.id, c]));
  return [...ord.filter((id) => by.has(id)).map((id) => by.get(id)), ...all.filter((c) => !ord.includes(c.id))];
}
function bgSorted(rows, cols) {
  if (!BG.sort) return rows;
  const c = cols.find((x) => x.id === BG.sort.id); if (!c) return rows;
  return rows.slice().sort((a, b) => { const x = c.text(a), y = c.text(b);
    if (c.num) { const nx = x === "" ? null : +x, ny = y === "" ? null : +y; if (nx == null && ny == null) return 0; if (nx == null) return 1; if (ny == null) return -1; return BG.sort.dir * (nx - ny); }
    return BG.sort.dir * String(x).localeCompare(String(y)); });
}
// a filter is text the cell contains; numeric columns also take >N, <N, >=N, <=N
function bgMatch(c, row) {
  const f = (BG.filt[c.id] || "").trim(); if (!f) return true;
  const v = c.text(row), m = c.num && /^(>=|<=|>|<)\s*(-?[\d.]+)$/.exec(f);
  if (m) { if (v === "") return false; const n = +v, t = +m[2]; return m[1] === ">" ? n > t : m[1] === "<" ? n < t : m[1] === ">=" ? n >= t : n <= t; }
  return String(v).toLowerCase().includes(f.toLowerCase());
}
const BG_HI = "background:rgba(255,196,0,.16)";
let billingTable = function () {
  if (!BILL.rows) return `<p class="small muted">Loading charges…</p>`;
  if (!BILL.rows.length) return `<p class="small muted">${BILL.err ? "Charges unavailable: " + esc(BILL.err) : "No charges recorded for these regions yet."}</p>`;
  const cols = bgCols(), rows = bgSorted(bgRows(), cols), hi = (c) => BG.hi.has(c.id);
  const head = cols.map((c, i) => `<th class="l" style="white-space:nowrap;vertical-align:top;${hi(c) ? BG_HI : ""}">
      <span data-bg-sort="${c.id}" style="cursor:pointer" title="Sort by ${esc(c.label)}">${esc(c.label)}${BG.sort && BG.sort.id === c.id ? (BG.sort.dir > 0 ? " ▲" : " ▼") : ""}</span><br>
      <span class="small" style="white-space:nowrap"><label title="Highlight: copied with the naming columns"><input type="checkbox" data-bg-hi="${c.id}" ${hi(c) ? "checked" : ""}></label>
      <button type="button" class="btn" style="padding:0 4px" data-bg-move="${c.id}" data-dir="-1" title="Move left" ${i === 0 ? "disabled" : ""}>◀</button><button type="button" class="btn" style="padding:0 4px" data-bg-move="${c.id}" data-dir="1" title="Move right" ${i === cols.length - 1 ? "disabled" : ""}>▶</button></span></th>`).join("");
  const filt = cols.map((c) => `<th style="${hi(c) ? BG_HI : ""}"><input type="search" data-bg-filt="${c.id}" value="${esc(BG.filt[c.id] || "")}" placeholder="${c.num ? "e.g. >500" : "filter"}" style="width:100%;min-width:60px;font-size:.8rem"></th>`).join("");
  const body = rows.map((x, i) => `<tr data-bg-row="${i}"${x.cur ? ' style="background:var(--accent-soft)"' : ""}>${cols.map((c) => `<td class="l small" style="${hi(c) ? BG_HI : ""}">${c.html(x)}</td>`).join("")}</tr>`).join("");
  BG.shown = { rows, cols };
  return `<div class="row small" style="gap:10px;flex-wrap:wrap;align-items:center;margin:4px 0 6px">
      <span>View <select id="bg-view"><option value="full" ${BG.view === "full" ? "selected" : ""}>Full history (every period, per region)</option><option value="latest" ${BG.view === "latest" ? "selected" : ""}>Latest in study (per provider and territory)</option></select></span>
      <button class="btn primary" type="button" id="bg-copy" title="Copies the rows shown: the naming columns plus the highlighted columns (all columns when none is highlighted)">Copy table</button>
      <label title="By default only the regions shown in Explore; tick to add the study's other regions (or every region, with no study)"><input type="checkbox" id="bg-all" ${BG.all ? "checked" : ""}> Show all regions</label>
      <button class="btn" type="button" id="bg-reset" title="Clear filters, sorting, highlights and column order">Reset</button>
      <span class="muted" id="bg-count"></span></div>
    <table id="bg-table"><thead><tr>${head}</tr><tr>${filt}</tr></thead><tbody>${body}</tbody></table>
    <p class="small muted">Charges are for drinking water only and belong to the territory: each region shows what its territorial authority's provider charges there, whichever provider the study links to it (a different link is flagged). <b>Full history</b> lists every period (the highlighted row applies today; each runs to the day before the next). <b>Latest in study</b> keeps, per provider and territory, the newest period that starts inside its regions' study timelines (3 · Load or 2 · Configure). Click a heading to sort, ◀ ▶ to move a column, type under a heading to filter (numbers take &gt;, &lt;), and tick a column to highlight it. <b>Copy table</b> copies the rows shown the way Excel does (a formatted table for Word, Outlook or Docs, and cells for Excel or Sheets) with the naming columns (${esc(BG_COLS[BG.view].filter((c) => c.naming).map((c) => c.label).join(", "))}) plus the highlighted columns, or every column when none is highlighted. Thresholds: hover ${infoI()} for what the threshold is; property-value charges are per $1 million of capital or land value.</p>`;
};
// filters hide rows in place (the input keeps focus); the count follows
function bgFilter() {
  const t = $("#bg-table"); if (!t || !BG.shown) return; const { rows, cols } = BG.shown; let n = 0;
  for (const tr of t.tBodies[0].rows) { const x = rows[+tr.dataset.bgRow], ok = cols.every((c) => bgMatch(c, x)); tr.style.display = ok ? "" : "none"; if (ok) n++; }
  const c = $("#bg-count"); if (c) c.textContent = `${n} of ${rows.length} rows`;
}
function bgRedraw() { const el = $("#bill-body"); if (el) { el.innerHTML = billingTable(); bgFilter(); } }
// Copy like Excel: the clipboard gets both an HTML table (pastes as a formatted table into Word, Outlook, Docs, and as cells into
// Excel / Sheets) and tab-separated text with Excel's quoting (a cell holding a tab, line break or quote is wrapped in quotes,
// quotes doubled; rows end with CRLF). Numbers go as plain numbers; text cells are marked as text so codes keep leading zeros.
function bgClip(cols, rows) {
  const val = (c, x) => { const v = c.text(x); return v == null ? "" : String(v); };
  const isNum = (c, v) => c.num && v !== "" && isFinite(+v);
  const B = "border:1px solid #808080;padding:2px 6px;vertical-align:top;font-family:Calibri,Arial,sans-serif;font-size:11pt";
  const tsvCell = (v) => /[\t\r\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const tsv = [cols.map((c) => tsvCell(c.label)), ...rows.map((x) => cols.map((c) => tsvCell(val(c, x))))].map((r) => r.join("\t")).join("\r\n") + "\r\n";
  const h = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const td = (c, x) => { const v = val(c, x);
    if (isNum(c, v)) return `<td class="n" align="right" style="${B}">${h(v)}</td>`;
    if (/^https?:\/\//.test(v)) return `<td class="t" style="${B}"><a href="${h(v)}">${h(v)}</a></td>`;
    return `<td class="t" style="${B}">${h(v)}</td>`; };
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8">
<style>table{border-collapse:collapse}td,th{border:.5pt solid windowtext;padding:2px 6px;font-family:Calibri,Arial,sans-serif;font-size:11pt;vertical-align:top}th{font-weight:700;background:#D9E1F2;text-align:left}.t{mso-number-format:"\@"}.n{mso-number-format:General}</style></head>
<body><!--StartFragment--><table style="border-collapse:collapse"><tr>${cols.map((c) => `<th style="${B};font-weight:700;background:#D9E1F2;text-align:left">${h(c.label)}</th>`).join("")}</tr>
${rows.map((x) => `<tr>${cols.map((c) => td(c, x)).join("")}</tr>`).join("\n")}</table><!--EndFragment--></body></html>`;
  return { tsv, html };
}
async function bgCopy() {
  if (!BG.shown) return; const { rows, cols } = BG.shown;
  const pick = BG.hi.size ? cols.filter((c) => c.naming || BG.hi.has(c.id)) : cols;
  const vis = rows.filter((x) => cols.every((c) => bgMatch(c, x)));
  const { tsv, html } = bgClip(pick, vis);
  let ok = false;
  try { if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([tsv], { type: "text/plain" }) })]); ok = true; } } catch (e) { ok = false; }
  if (!ok) try { await navigator.clipboard.writeText(tsv); ok = true; } catch (e) { ok = false; }
  if (!ok) { // older browsers: copy a hidden rendered table (gives both HTML and text)
    const box = document.createElement("div"); box.style.position = "fixed"; box.style.left = "-9999px"; box.innerHTML = html.slice(html.indexOf("<table"), html.indexOf("</table>") + 8);
    document.body.appendChild(box); const r = document.createRange(); r.selectNodeContents(box); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    try { ok = document.execCommand("copy"); } finally { sel.removeAllRanges(); box.remove(); } }
  toastMsg(ok ? `Copied ${vis.length} rows × ${pick.length} columns as a table (${pick.map((c) => c.label).join(", ")})` : "Copy failed: the browser blocked clipboard access");
}
document.addEventListener("click", (e) => {
  const t = e.target; if (!t || !t.closest || !t.closest("#bill-body")) return;
  const s = t.closest("[data-bg-sort]");
  if (s) { const id = s.dataset.bgSort; BG.sort = BG.sort && BG.sort.id === id ? (BG.sort.dir > 0 ? { id, dir: -1 } : null) : { id, dir: 1 }; bgSave(); return bgRedraw(); }
  const m = t.closest("[data-bg-move]");
  if (m) { const ids = bgCols().map((c) => c.id), i = ids.indexOf(m.dataset.bgMove), j = i + +m.dataset.dir;
    if (j >= 0 && j < ids.length) { [ids[i], ids[j]] = [ids[j], ids[i]]; BG.order[BG.view] = ids; bgSave(); bgRedraw(); } return; }
  if (t.id === "bg-copy") return bgCopy();
  if (t.id === "bg-reset") { BG.sort = null; BG.filt = {}; BG.hi = new Set(); BG.order[BG.view] = null; bgSave(); return bgRedraw(); }
});
document.addEventListener("change", (e) => {
  const t = e.target; if (!t) return;
  if (t.dataset && t.dataset.bgHi) { if (t.checked) BG.hi.add(t.dataset.bgHi); else BG.hi.delete(t.dataset.bgHi); bgSave(); return bgRedraw(); }
  if (t.id === "bg-view") { BG.view = t.value; BG.sort = null; BG.filt = {}; bgSave(); return bgRedraw(); }
  if (t.id === "bg-all") { BG.all = t.checked; store.set("bg-all", BG.all ? "1" : "0"); const el = $("#bill-body"); if (el) el.innerHTML = `<p class="small muted">Loading charges…</p>`; return loadBilling(); }
});
document.addEventListener("input", (e) => { const t = e.target; if (t && t.dataset && t.dataset.bgFilt) { BG.filt[t.dataset.bgFilt] = t.value; bgFilter(); } });
{ const _dov = detailedOverviewHTML;
  detailedOverviewHTML = (...a) => {
    const html = _dov(...a), i = html.search(/<h2>(Regions in this study|All regions in the database)<\/h2>/); if (i < 0) return html;
    const j = html.indexOf("</table></div>", i); if (j < 0) return html;
    setTimeout(() => loadBilling(), 0);   // billing rows are per region / territory
    const at = j + "</table></div>".length;
    return html.slice(0, at) + `<h2 id="ex-billing">Billing</h2><div class="card scroll" id="bill-body">${billingTable()}</div>` + html.slice(at);
  }; }

// ---------------------------------------------------------------- billing estimator (providers that publish a full tariff)
// Tiaki Wai 2026/27: parameters from its billing-page calculator (validated against its Pricing Policy). The formula is rebuilt from
// those parameters and the policy's rules (its own calculator code is not published with the page), residential properties only:
//  Wellington: water = fixed + per $CV (or metered: fixed + per m3); wastewater = fixed + per $CV
//  Hutt: water = per household (or metered: fixed + per m3); wastewater = per household
//  Porirua: water = per SUIP (or metered: per m3); wastewater = per pan, a home counting as one pan per SUIP
//  Upper Hutt: water = per SUIP + per $CV (or metered: fixed + per m3); wastewater = per pan, one per SUIP
//  Stormwater: fixed (per SUIP in Hutt) + per $CV, shown separately (not part of water + wastewater)
function tiakiwaiEstimate(R, city, cv, metered, m3, suip) {
  const r = R[city]; if (!r) return null; suip = Math.max(1, +suip || 1); cv = +cv || 0; m3 = +m3 || 0;
  let water, ww, sw;
  if (city === "WCC") { water = metered ? r.waterMeterFixed + r.waterMeterRate * m3 : r.waterResFixed + r.waterResCVRate * cv; ww = r.wwResFixed + r.wwResCVRate * cv; sw = r.swResFixed + r.swResCVRate * cv; }
  else if (city === "HCC") { water = metered ? r.waterMeterFixed + r.waterMeterRate * m3 : r.waterSUIPFixed * suip; ww = r.wwSUIPFixed * suip; sw = r.swResFixed * suip + r.swResCVRate * cv; }
  else if (city === "PCC") { water = metered ? r.waterMeterRate * m3 : r.waterSUIPFixed * suip; ww = r.wwPanFixed * suip; sw = r.swResFixed * suip + r.swResCVRate * cv; }
  else if (city === "UHCC") { water = metered ? r.waterMeterFixed + r.waterMeterRateRes * m3 : r.waterNoMeterFixed * suip + r.waterNoMeterCVRate * cv; ww = r.wwPanFixed * suip; sw = r.swResFixed + r.swResCVRate * cv; }
  else return null;
  return { water, ww, sw, total: water };
}
const TW_CITY = { "047": "WCC", "046": "HCC", "044": "PCC", "045": "UHCC" };
const EST = { city: store.get("est-city", "") || "WCC", cv: store.get("est-cv", "800000"), metered: store.get("est-met", "0") === "1", m3: store.get("est-m3", "200"), suip: store.get("est-suip", "1") };
function estimatorHTML() {
  const t = (BILL.rows || []).find((r) => r.tariff && r.tariff.model === "tiakiwai-2026-27"); if (!t) return "";
  if (!store.get("est-city", "")) { const r = billRegions().find((x) => TW_CITY[x.ta_code]); if (r) EST.city = TW_CITY[r.ta_code]; }
  const R = t.tariff.rates, e = tiakiwaiEstimate(R, EST.city, EST.cv, EST.metered, EST.m3, EST.suip), names = { WCC: "Wellington City", HCC: "Hutt City", PCC: "Porirua City", UHCC: "Upper Hutt City" };
  const money = (v) => v == null ? "–" : "$" + fmt(v, 2);
  return `<div class="card" id="est-card" style="margin-top:10px"><h3>Estimate a water bill: ${esc(t.prvdr)} 2026/27 (residential, drinking water only)</h3>
    <div class="row small" style="gap:10px;flex-wrap:wrap">
      <label>City <select id="est-city">${Object.keys(R).map((k) => `<option value="${k}" ${k === EST.city ? "selected" : ""}>${names[k] || k}</option>`).join("")}</select></label>
      <label>Rateable capital value $ <input type="number" id="est-cv" min="0" step="10000" value="${esc(EST.cv)}" style="width:110px"></label>
      <label><input type="checkbox" id="est-met" ${EST.metered ? "checked" : ""}> water meter</label>
      <label>Water used m³/yr <input type="number" id="est-m3" min="0" step="10" value="${esc(EST.m3)}" style="width:80px" ${EST.metered ? "" : "disabled"}></label>
      <label>Households on the property <input type="number" id="est-suip" min="1" step="1" value="${esc(EST.suip)}" style="width:60px"></label></div>
    ${e ? `<table style="margin-top:6px"><tbody><tr><td><b>Drinking water a year</b></td><td><b>${money(e.water)}</b></td></tr></tbody></table>` : ""}
    <p class="small muted">Uses the rates published in ${esc(t.prvdr)}'s billing calculator, checked against its <a href="${esc(t.policy_url || t.source_url || "")}" target="_blank" rel="noopener">pricing policy</a>. The formula is rebuilt from those rates and the policy's rules (the provider's own calculator code isn't published with the page), so treat results as indicative; the bill confirms the charge. Wastewater and stormwater are billed too but left out here.</p></div>`;
}
{ const _bt = billingTable; billingTable = (...a) => _bt(...a) + chargeGapsHTML() + estimatorHTML(); }
document.addEventListener("input", (e) => {
  const id = e.target && e.target.id; if (!/^est-/.test(id || "")) return;
  if (id === "est-city") EST.city = e.target.value; else if (id === "est-cv") EST.cv = e.target.value; else if (id === "est-met") EST.metered = e.target.checked; else if (id === "est-m3") EST.m3 = e.target.value; else if (id === "est-suip") EST.suip = e.target.value;
  for (const [k, v] of Object.entries({ "est-city": EST.city, "est-cv": EST.cv, "est-met": EST.metered ? "1" : "0", "est-m3": EST.m3, "est-suip": EST.suip })) store.set(k, String(v));
  const c = $("#est-card"); if (c) c.outerHTML = estimatorHTML();
});
document.addEventListener("change", (e) => { if (e.target && (e.target.id === "est-met" || e.target.id === "est-city")) e.target.dispatchEvent(new Event("input", { bubbles: true })); });

// ---- 4 · Imagery: the per-suburb table is sortable (click a heading) and filterable (suburb name, pools)
const ITB = { sort: store.get("itb-sort", "name"), dir: +store.get("itb-dir", "1"), q: "", pools: store.get("itb-pools", "all") };
const ITB_COLS = [["name", "Suburb"], ["sections", "Sections"], ["pools", "Pools"], ["PercPool", "% with pool", 1], ["PoolArea", "Median pool m²", 1], ["Footprint", "Median roof m²"],
  ["Unbuilt", "Median unbuilt m²"], ["GardSize", "Median garden m²"], ["GardPct", "% vegetated", 1], ["ImperviousProxy", "Impervious proxy m²"]];
function imageryTableHTML() {
  const g = R(), subs = g.suburbs.filter(resident), sel = subs.find((s) => s.linz_id == store.get("sub-" + region)) || subs[0];
  const num = (v) => v == null || v === "" || isNaN(+v) ? null : +v;
  const rows = subs.slice().sort((a, b) => {
    if (ITB.sort === "name") return ITB.dir * String(a.name).localeCompare(String(b.name));
    const x = num(a[ITB.sort]), y = num(b[ITB.sort]); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return ITB.dir * (x - y); });
  const head = ITB_COLS.map(([k, l]) => `<th class="${k === "name" ? "l" : ""}" data-itb-sort="${k}" style="cursor:pointer;white-space:nowrap" title="Sort">${esc(l)}${ITB.sort === k ? (ITB.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("");
  const body = rows.map((s) => `<tr data-sel="${s.linz_id}" data-itb-name="${esc(String(s.name).toLowerCase())}" data-itb-pools="${+s.pools > 0 ? 1 : 0}" style="cursor:pointer${s === sel ? ";background:var(--accent-soft)" : ""}">${ITB_COLS.map(([k, , d]) =>
    k === "name" ? `<td class="l">${esc(s.name)}</td>` : `<td>${fmt(s[k], d || 0)}</td>`).join("")}</tr>`).join("");
  return `<div class="row small" style="gap:10px;flex-wrap:wrap;margin:6px 0"><label>Filter suburbs <input type="search" id="itb-q" placeholder="name contains…" value="${esc(ITB.q)}"></label>
    <label>Show <select id="itb-pools"><option value="all" ${ITB.pools === "all" ? "selected" : ""}>all suburbs</option><option value="with" ${ITB.pools === "with" ? "selected" : ""}>with pools</option><option value="without" ${ITB.pools === "without" ? "selected" : ""}>without pools</option></select></label>
    <span class="muted" id="itb-count"></span><span class="muted">Click a heading to sort.</span></div>
    <div class="card scroll" style="max-height:560px"><table id="itb"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function itbFilter() {
  const t = $("#itb"); if (!t) return; let n = 0, all = 0;
  for (const tr of t.tBodies[0].rows) { all++;
    const ok = (!ITB.q || tr.dataset.itbName.includes(ITB.q.toLowerCase())) && (ITB.pools === "all" || (ITB.pools === "with") === (tr.dataset.itbPools === "1"));
    tr.style.display = ok ? "" : "none"; if (ok) n++; }
  const c = $("#itb-count"); if (c) c.textContent = `${n} of ${all} suburbs`;
}
{ const fx = V.imagery; if (fx) V.imagery = (...a) => {
    const html = fx(...a), i = html.indexOf('<div class="card scroll"><table><thead><tr><th>Suburb</th><th>Sections</th><th>Pools</th>');
    if (i < 0) return html;
    const j = html.indexOf("</table></div>", i) + "</table></div>".length;
    setTimeout(itbFilter, 0);
    return html.slice(0, i) + imageryTableHTML() + html.slice(j); }; }
document.addEventListener("click", (e) => { const h = e.target && e.target.closest && e.target.closest("[data-itb-sort]"); if (!h) return;
  const k = h.dataset.itbSort; ITB.dir = ITB.sort === k ? -ITB.dir : (k === "name" ? 1 : -1); ITB.sort = k; store.set("itb-sort", k); store.set("itb-dir", String(ITB.dir)); render(); });
document.addEventListener("input", (e) => { if (e.target && e.target.id === "itb-q") { ITB.q = e.target.value; itbFilter(); } });
document.addEventListener("change", (e) => { if (e.target && e.target.id === "itb-pools") { ITB.pools = e.target.value; store.set("itb-pools", ITB.pools); itbFilter(); } });
