// ---------------------------------------------------------------- Explore → Smart meters (docs/SPEC.md section 63)
// Smart water meter deployments per provider, scheme and phase: only values a council or tender document states (grade A) were
// loaded; each value links to its source (hover for the quote). Admins edit any field by clicking it (the edit is recorded).
"use strict";
const MD = { rows: null, err: "", busy: false };
const MD_COLS = [["provider", "Provider", "t"], ["scheme", "Scheme", "t"], ["phase", "Phase", "t"], ["segment", "Segment", "t"], ["year_start", "From", "n"], ["year_end", "To", "n"],
  ["connections_total", "Connections", "n"], ["meters_installed", "Meters installed", "n"], ["meters_planned", "Meters planned", "n"], ["coverage_pct", "Coverage %", "d"],
  ["read_method", "Read method", "t"], ["network", "Network", "t"], ["operator", "Operator", "t"], ["meter_type", "Meter type", "t"], ["meter_vendor_model", "Vendor / model", "t"],
  ["integrator_installer", "Installer", "t"], ["platform", "Platform", "t"], ["read_interval_min", "Read interval (min)", "n"], ["transmit_interval_h", "Transmit interval (h)", "n"],
  ["capex_total_nzd", "Capex NZD", "n"], ["capex_per_meter_nzd", "Capex / meter NZD", "d"], ["opex_per_meter_yr_nzd", "Opex / meter / yr NZD", "n"], ["charging", "Charging", "t"], ["purpose", "Purpose", "t"]];
async function mdLoad() {
  if (MD.busy) return; MD.busy = true;
  try { MD.rows = await q(sb.from("meter_deployments_v").select("*").order("provider").order("id")); MD.err = ""; } catch (e) { MD.err = e.message; MD.rows = []; }
  MD.busy = false; if (DT.cache["meters"]) delete DT.cache["meters"]; const el = $("#ex-meters-body"); if (el) el.innerHTML = mdBodyHTML();
}
function mdCell(r, k, kind) {
  const v = r[k], s = (r.sources || {})[k], derived = kind === "d";
  const txt = v == null || v === "" ? "" : kind === "t" || /^year_/.test(k) ? esc(v) : fmt(+v, kind === "d" && k === "coverage_pct" ? 1 : 0);
  const mark = s ? (s.grade === "manual" ? ` <span title="Edited by an admin ${esc(String(s.at || "").slice(0, 10))}">✎</span>`
    : s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.note || "Source")}" style="text-decoration:none;color:#1baf7a">●</a>` : ` <span title="${esc(s.note || "")}" style="color:#1baf7a">●</span>`) : "";
  const edit = can("admin") && !derived ? ` data-mdedit="${r.id}|${k}" style="cursor:text" title="Click to edit"` : "";
  return `<span${edit}>${txt || (can("admin") && !derived ? '<span class="muted">–</span>' : "")}</span>${mark}`;
}
function mdBodyHTML() {
  if (MD.rows == null) { mdLoad(); return `<p class="small muted">Loading meter deployments…</p>`; }
  if (MD.err) return `<p class="small">Meter deployments unavailable: ${esc(MD.err)}</p>`;
  return dtHTML("meters", () => ({ cols: MD_COLS.map(([k, l, kind]) => ({ id: k, label: l, num: kind !== "t", naming: k === "provider" || k === "scheme" || k === "phase",
      get: (r) => kind === "t" ? (r[k] || "") : (r[k] == null ? null : +r[k]), html: (r) => mdCell(r, k, kind) })),
    rows: MD.rows, opts: { rowId: (r) => r.id, copy: true, maxHeight: 520 } }));
}
document.addEventListener("click", async (e) => { const c = e.target && e.target.closest && e.target.closest("[data-mdedit]"); if (!c || !can("admin")) return;
  const [id, k] = c.dataset.mdedit.split("|"), r = (MD.rows || []).find((x) => String(x.id) === id); if (!r) return;
  const label = (MD_COLS.find((x) => x[0] === k) || [k, k])[1], v = prompt(`${label} for ${r.provider} · ${r.scheme || ""} · ${r.phase || ""} (empty clears it)`, r[k] == null ? "" : String(r[k]));
  if (v === null) return;
  try { const nr = await q(sb.rpc("edit_meter_deployment", { p_id: +id, p_field: k, p_value: v })); Object.assign(r, nr); toastMsg("Saved"); delete DT.cache["meters"]; const el = $("#ex-meters-body"); if (el) el.innerHTML = mdBodyHTML(); }
  catch (err) { toastMsg("Not saved: " + err.message); } });
function metersHTML() {
  return `<h2 id="ex-meters">Smart meters</h2><p class="small muted">Smart water meter deployments by provider, scheme and phase. Only values a council or tender document states are shown
    (<span style="color:#1baf7a">●</span> links to the source; hover for the quote); vendor, press, inferred and unverified values were left out.${can("admin") ? " As an admin, click a value to edit it (✎ marks edited values)." : ""}</p>
    <div id="ex-meters-body">${mdBodyHTML()}</div>`;
}
{ const f = V.explore; if (f) V.explore = (...a) => { const h = f(...a), i = h.indexOf('<h2 id="ex-sources">'); return i < 0 ? h : h.slice(0, i) + metersHTML() + h.slice(i); }; }
{ const f = exploreNavHTML; exploreNavHTML = function () { return f().replace('<a href="#ex-sources">', '<a href="#ex-meters">Smart meters</a><a href="#ex-sources">'); }; }
