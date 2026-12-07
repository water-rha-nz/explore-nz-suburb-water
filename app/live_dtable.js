// ---------------------------------------------------------------- DTable: one table component for the whole app (docs/SPEC.md section 50)
// Data-driven: a table is DT.html(key, specFn) where specFn() returns { cols, rows, opts }. Shared behaviour:
//  - sort: click a heading to add it to the sort (1, 2, 3 …); click again to reverse, a third time to remove it
//  - ▾ menu per heading: filter (text contains / number min–max; filters on several columns combine), group by (numbers: percentiles,
//    log-spaced, equal widths or set limits, with a number of buckets; text: by value) with the other columns aggregated per bucket
//    (mean, median, sum, min, max, count), and move the column left / right
//  - Ctrl+click (⌘+click) on a heading selects the column, where the table supports selection (opts.selectable; opts.onSel)
//  - toolbar: active filters and grouping as removable chips, Clear all, pages (opts.page), Copy (like Excel: opts.copy)
// Columns: { id, label, num (number column), get(row) raw value, html(row) cell HTML (optional), d digits, naming (always copied),
// head (extra heading HTML, e.g. an info button), sortable / filterable (default true) }. opts: rowAttrs(row), page, copy, selectable,
// onSel(ids), sel (selected ids), toolbar (extra toolbar HTML), empty (text), maxHeight, footer (HTML), stickyHead.
"use strict";
const DT = { specs: {}, st: jget("dt-state", {}), cache: {}, rows: {} };   // rows: selected row ids per table (Ctrl+click)
const dtRowSel = (k) => DT.rows[k] || (DT.rows[k] = new Set());
const dtState = (k) => DT.st[k] || (DT.st[k] = { sort: [], filt: {}, group: null, order: null, page: 0 });
const dtSave = () => store.set("dt-state", JSON.stringify(Object.fromEntries(Object.entries(DT.st).map(([k, v]) => [k, { sort: v.sort, filt: v.filt, group: v.group, order: v.order }]))));
const dtNum = (v) => v == null || v === "" || !isFinite(+v) ? null : +v;
function dtCols(k, cols) { const o = dtState(k).order; if (!o) return cols; const by = new Map(cols.map((c) => [c.id, c])); return [...o.filter((id) => by.has(id)).map((id) => by.get(id)), ...cols.filter((c) => !o.includes(c.id))]; }
function dtMatch(c, row, f) {
  if (!f) return true; const v = c.get(row);
  if (c.num) { const n = dtNum(v); if (f.min !== "" && f.min != null && (n == null || n < +f.min)) return false; if (f.max !== "" && f.max != null && (n == null || n > +f.max)) return false; }
  if (f.q) return String(v ?? "").toLowerCase().includes(String(f.q).toLowerCase());
  return true;
}
const dtAgg = { mean: (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, median: (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  sum: (a) => a.length ? a.reduce((x, y) => x + y, 0) : null, min: (a) => a.length ? Math.min(...a) : null, max: (a) => a.length ? Math.max(...a) : null, count: (a) => a.length };
// bucket edges for a number column
function dtEdges(vals, g) {
  const v = vals.filter((x) => x != null).sort((a, b) => a - b), n = Math.max(2, Math.min(50, +g.n || 5)); if (!v.length) return [];
  if (g.method === "limits") return String(g.limits || "").split(/[,\s;]+/).map(Number).filter((x) => isFinite(x)).sort((a, b) => a - b);
  if (g.method === "equal") return Array.from({ length: n - 1 }, (_, i) => v[0] + (v[v.length - 1] - v[0]) * (i + 1) / n);
  if (g.method === "log") { const pos = v.filter((x) => x > 0); if (!pos.length) return []; const a = Math.log10(pos[0]), b = Math.log10(pos[pos.length - 1]); return Array.from({ length: n - 1 }, (_, i) => 10 ** (a + (b - a) * (i + 1) / n)); }
  return [...new Set(Array.from({ length: n - 1 }, (_, i) => v[Math.min(v.length - 1, Math.floor((i + 1) * v.length / n))]))];   // percentiles
}
function dtGroup(rows, cols, g) {
  const gc = cols.find((c) => c.id === g.id); if (!gc) return rows;
  const key = new Map(), buckets = [];
  if (gc.num) { const vals = rows.map((r) => dtNum(gc.get(r))), e = dtEdges(vals, g), lab = (i) => { const lo = i === 0 ? null : e[i - 1], hi = i === e.length ? null : e[i]; return lo == null ? `≤ ${fmt(hi, gc.d ?? 1)}` : hi == null ? `> ${fmt(lo, gc.d ?? 1)}` : `${fmt(lo, gc.d ?? 1)} – ${fmt(hi, gc.d ?? 1)}`; };
    rows.forEach((r, ri) => { const x = vals[ri]; const i = x == null ? -1 : e.filter((t) => x > t).length; if (!key.has(i)) { key.set(i, { i, label: i < 0 ? "no value" : lab(i), rows: [] }); buckets.push(key.get(i)); } key.get(i).rows.push(r); });
    buckets.sort((a, b) => (a.i < 0) - (b.i < 0) || a.i - b.i); }
  else { rows.forEach((r) => { const t = String(gc.get(r) ?? "–"); if (!key.has(t)) { key.set(t, { i: t, label: t, rows: [] }); buckets.push(key.get(t)); } key.get(t).rows.push(r); }); buckets.sort((a, b) => String(a.label).localeCompare(String(b.label))); }
  const agg = dtAgg[g.agg || "mean"] || dtAgg.mean;
  return buckets.map((b, bi) => ({ __group: true, __order: bi, label: b.label, n: b.rows.length, rows: b.rows,
    vals: Object.fromEntries(cols.map((c) => [c.id, c.id === gc.id ? b.label : c.num ? agg(b.rows.map((r) => dtNum(c.get(r))).filter((x) => x != null)) : new Set(b.rows.map((r) => c.get(r))).size])) }));
}
// the view: filters, grouping, sort, page
function dtView(k, spec) {
  const st = dtState(k), cols0 = dtCols(k, spec.cols), gcol = st.group && cols0.find((c) => c.id === st.group.id), cols = gcol ? [gcol, ...cols0.filter((c) => c !== gcol)] : cols0, byId = new Map(cols.map((c) => [c.id, c]));
  let rows = spec.rows.filter((r) => cols.every((c) => dtMatch(c, r, st.filt[c.id])));
  const filtered = rows.length;
  if (st.group && byId.has(st.group.id)) rows = dtGroup(rows, cols, st.group);
  const val = (r, c) => r.__group ? (c.id === st.group.id ? r.__order : r.vals[c.id]) : c.get(r);
  const chain = st.sort.filter(([id]) => byId.has(id));
  if (chain.length) rows = rows.slice().sort((a, b) => { for (const [id, dir] of chain) { const c = byId.get(id), x = val(a, c), y = val(b, c);
    const nx = c.num || (a.__group && id === st.group.id) ? dtNum(x) : null, ny = c.num || (b.__group && id === st.group.id) ? dtNum(y) : null;
    let r = 0; if (nx != null || ny != null) r = nx == null ? 1 : ny == null ? -1 : nx - ny; else r = String(x ?? "").localeCompare(String(y ?? "")); if (r) return dir * r; } return 0; });
  const per = spec.opts.page || 0, pages = per ? Math.max(1, Math.ceil(rows.length / per)) : 1; st.page = Math.min(st.page || 0, pages - 1);
  return { cols, rows, all: rows, shown: per ? rows.slice(st.page * per, (st.page + 1) * per) : rows, filtered, total: spec.rows.length, pages, st };
}
function dtHTML(k, specFn) {
  DT.specs[k] = specFn; const spec = specFn(); spec.opts = spec.opts || {}; DT.cache[k] = spec;
  const v = dtView(k, spec), st = v.st, sel = new Set(spec.opts.sel || []), grouped = !!st.group;
  const sortIx = (id) => st.sort.findIndex(([x]) => x === id), arrow = (id) => { const i = sortIx(id); return i < 0 ? "" : ` <span class="small" title="Sort ${i + 1}">${st.sort[i][1] > 0 ? "▲" : "▼"}${st.sort.length > 1 ? i + 1 : ""}</span>`; };
  const active = (id) => st.filt[id] && (st.filt[id].q || (st.filt[id].min ?? "") !== "" || (st.filt[id].max ?? "") !== "") || (st.group && st.group.id === id);
  const th = v.cols.map((c) => `<th class="${c.num ? "" : "l"}" data-dt-sort="${esc(k)}|${esc(c.id)}" style="cursor:pointer;white-space:nowrap;position:sticky;top:0;background:var(--panel);z-index:1;${sel.has(c.id) ? "box-shadow:inset 0 -3px 0 var(--accent);background:var(--accent-soft);" : ""}" title="Click: sort (adds to the sort)${spec.opts.selectable ? "; Ctrl+click: select" : ""}">${esc(c.label)}${arrow(c.id)}${c.head || ""}<button type="button" data-dt-menu="${esc(k)}|${esc(c.id)}" aria-label="Filter, group and arrange ${esc(c.label)}" style="border:0;background:none;cursor:pointer;padding:0 0 0 3px;color:${active(c.id) ? "var(--accent)" : "var(--muted)"}">▾</button></th>`).join("");
  const cell = (c, r) => { if (r.__group) { const x = r.vals[c.id]; if (c.id === st.group.id) return `<td class="${c.num ? "" : "l"}"><b>${esc(x)}</b> <span class="muted small">(${r.n})</span></td>`;
      return `<td class="${c.num ? "" : "l"}">${c.num ? (x == null ? "–" : fmt(x, st.group.agg === "count" ? 0 : (c.d ?? 1))) : `<span class="muted small">${x} value${x === 1 ? "" : "s"}</span>`}</td>`; }
    const html = c.html ? c.html(r) : (() => { const x = c.get(r); return c.num ? (dtNum(x) == null ? "–" : fmt(x, c.d ?? 1)) : esc(x ?? "–"); })();
    return `<td class="${c.num ? "" : "l"}"${sel.has(c.id) ? ' style="background:var(--accent-soft)"' : ""}>${html}</td>`; };
  const rsel = dtRowSel(k), rid = (r) => r.__group ? "g:" + r.label : spec.opts.rowId ? String(spec.opts.rowId(r)) : null;
  const body = v.shown.map((r) => { const id = rid(r), on = id != null && rsel.has(id);
    return `<tr ${id != null ? `data-dt-row="${esc(k)}|${esc(id)}"` : ""} ${r.__group ? `style="background:${on ? "var(--accent-soft)" : "var(--bg)"}"` : (spec.opts.rowAttrs ? spec.opts.rowAttrs(r) : "")}${on && !r.__group ? ' style="background:var(--accent-soft);outline:2px solid var(--accent);outline-offset:-2px"' : ""}>${v.cols.map((c) => cell(c, r)).join("")}</tr>`; }).join("");
  const chips = [...Object.entries(st.filt).filter(([id]) => active(id) && !(st.group && st.group.id === id && !st.filt[id])).map(([id, f]) => { const c = v.cols.find((x) => x.id === id); if (!c || !(f.q || (f.min ?? "") !== "" || (f.max ?? "") !== "")) return "";
      return `<button type="button" class="btn" style="padding:0 6px" data-dt-unfilt="${esc(k)}|${esc(id)}" title="Remove this filter">${esc(c.label)}: ${esc(f.q ? `contains “${f.q}”` : `${f.min !== "" && f.min != null ? "≥ " + f.min : ""}${f.min !== "" && f.min != null && f.max !== "" && f.max != null ? ", " : ""}${f.max !== "" && f.max != null ? "≤ " + f.max : ""}`)} ✕</button>`; }),
    st.group ? `<button type="button" class="btn" style="padding:0 6px" data-dt-ungroup="${esc(k)}" title="Remove the grouping">Grouped by ${esc((v.cols.find((c) => c.id === st.group.id) || {}).label || st.group.id)} (${esc({ quantile: "percentiles", log: "log-spaced", equal: "equal widths", limits: "set limits", value: "value" }[st.group.method] || st.group.method)}${st.group.method !== "limits" && st.group.method !== "value" ? ", " + (st.group.n || 5) : ""}; ${esc(st.group.agg || "mean")}) ✕</button>` : ""].filter(Boolean).join(" ");
  const nav = v.pages > 1 ? `<span><button class="btn" type="button" data-dt-page="${esc(k)}|-1" ${st.page ? "" : "disabled"}>◀</button> page ${st.page + 1} of ${v.pages} <button class="btn" type="button" data-dt-page="${esc(k)}|1" ${st.page < v.pages - 1 ? "" : "disabled"}>▶</button></span>` : "";
  const counts = grouped ? `${fmt(v.rows.length)} groups of ${fmt(v.filtered)} rows` : `${fmt(v.filtered)}${v.filtered !== v.total ? ` of ${fmt(v.total)}` : ""} rows`;
  return `<div data-dt="${esc(k)}"><div class="row small" style="gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 6px">${spec.opts.toolbar || ""}<span class="muted">${counts}</span>${chips}
      ${chips || st.sort.length || st.order ? `<button type="button" class="btn" style="padding:0 6px" data-dt-clear="${esc(k)}" title="Clear filters, grouping, sort and column order">Clear all</button>` : ""}${nav}
      ${spec.opts.onChart ? `<button type="button" class="btn ${sel.size || dtRowSel(k).size ? "primary" : ""}" data-dt-chart="${esc(k)}" title="Ctrl+click column headings (x, then y) and rows or group rows, then add them to the Compare suburbs chart">Add to chart${sel.size || dtRowSel(k).size ? ` (${sel.size} col, ${dtRowSel(k).size} row${dtRowSel(k).size === 1 ? "" : "s"})` : ""}</button>` : ""}
      ${spec.opts.copy ? `<button type="button" class="btn" data-dt-copy="${esc(k)}" title="Copy the rows shown (all pages) like Excel: naming columns plus selected columns, or every column">Copy table</button>` : ""}${spec.opts.copy ? `<button type="button" class="btn" data-dt-svg="${esc(k)}" title="Download the rows shown as an SVG table with databars (the LaTeX table, drawn)">SVG table</button>` : ""}${spec.opts.copy ? `<button type="button" class="btn" data-dt-latex="${esc(k)}" title="Copy the rows shown as a LaTeX table description: caption, label, placement, column layout, a tab-separated header and rows, then notes">Copy LaTeX table</button>` : ""}</div>
    <div class="card scroll" style="padding:0;${spec.opts.maxHeight ? `max-height:${spec.opts.maxHeight}px;` : ""}"><table><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${v.cols.length}" class="muted">${esc(spec.opts.empty || "No rows.")}</td></tr>`}</tbody></table></div>${spec.opts.footer || ""}</div>`;
}
function dtRedraw(k) { const el = document.querySelector(`[data-dt="${CSS.escape(k)}"]`), fn = DT.specs[k]; if (el && fn) el.outerHTML = dtHTML(k, fn); dtSave();
  const spec = DT.cache[k]; if (spec && spec.opts.onChange) spec.opts.onChange(dtState(k)); }
// the rows behind the current selection: selected rows plus every member of selected group rows
function dtSelectedRows(k) { const spec = DT.cache[k]; if (!spec) return []; const v = dtView(k, spec), sel = dtRowSel(k), out = new Set();
  for (const r of v.rows) { if (r.__group) { if (sel.has("g:" + r.label)) for (const m of r.rows) out.add(m); } else if (spec.opts.rowId && sel.has(String(spec.opts.rowId(r)))) out.add(r); }
  return [...out]; }
// the ▾ menu
function dtMenu(k, id, anchor) {
  const spec = DT.cache[k]; if (!spec) return; const c = spec.cols.find((x) => x.id === id); if (!c) return; const st = dtState(k), f = st.filt[id] || {}, g = st.group && st.group.id === id ? st.group : { method: c.num ? "quantile" : "value", n: 5, agg: "mean" };
  let m = $("#dt-pop"); if (!m) { m = document.createElement("div"); m.id = "dt-pop"; m.className = "card small"; m.style.cssText = "position:absolute;z-index:50;min-width:250px;max-width:320px;padding:10px;box-shadow:0 6px 24px rgba(0,0,0,.18)"; document.body.appendChild(m); }
  const r = anchor.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(innerWidth - 330, r.left + scrollX - 120)) + "px"; m.style.top = (r.bottom + scrollY + 4) + "px";
  m.dataset.k = k; m.dataset.id = id;
  m.innerHTML = `<b>${esc(c.label)}</b>
    <div style="margin-top:6px"><b class="muted">Filter</b>${c.num ? `<div class="row" style="gap:4px;margin-top:3px"><input type="number" step="any" id="dt-min" placeholder="min" value="${esc(f.min ?? "")}" style="width:90px"> to <input type="number" step="any" id="dt-max" placeholder="max" value="${esc(f.max ?? "")}" style="width:90px"></div>` : ""}
      <input type="search" id="dt-q" placeholder="contains…" value="${esc(f.q || "")}" style="width:100%;margin-top:3px"></div>
    <div style="margin-top:8px"><b class="muted">Group rows by this column</b><div class="row" style="gap:4px;margin-top:3px;flex-wrap:wrap">
      <select id="dt-gm">${(c.num ? [["", "no grouping"], ["quantile", "percentiles"], ["log", "log-spaced"], ["equal", "equal widths"], ["limits", "set limits"]] : [["", "no grouping"], ["value", "by value"]]).map(([v2, l]) => `<option value="${v2}" ${(st.group && st.group.id === id ? g.method : "") === v2 ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${c.num ? `<label>buckets <input type="number" id="dt-gn" min="2" max="50" value="${esc(g.n || 5)}" style="width:52px"></label>` : ""}</div>
      ${c.num ? `<input type="text" id="dt-gl" placeholder="limits, e.g. 300, 600, 1000" value="${esc(g.limits || "")}" style="width:100%;margin-top:3px">` : ""}
      <label style="display:block;margin-top:3px">other columns: <select id="dt-ga">${["mean", "median", "sum", "min", "max", "count"].map((a) => `<option ${a === (g.agg || "mean") ? "selected" : ""}>${a}</option>`).join("")}</select> per bucket</label></div>
    <div class="row" style="gap:4px;margin-top:8px;flex-wrap:wrap"><button type="button" class="btn" data-dt-mv="-1">◀ Move</button><button type="button" class="btn" data-dt-mv="1">Move ▶</button>
      <span style="flex:1"></span><button type="button" class="btn" data-dt-close>Close</button><button type="button" class="btn primary" data-dt-apply>Apply</button></div>`;
  m.hidden = false; const q = m.querySelector(c.num ? "#dt-min" : "#dt-q"); if (q) q.focus();
}
document.addEventListener("click", (e) => {
  const t = e.target; if (!t || !t.closest) return; let b;
  if ((b = t.closest("[data-dt-menu]"))) { e.stopPropagation(); const [k, id] = b.dataset.dtMenu.split("|"); return dtMenu(k, id, b); }
  const pop = $("#dt-pop");
  if (pop && !pop.hidden && pop.contains(t)) {
    const k = pop.dataset.k, id = pop.dataset.id, st = dtState(k);
    if (t.closest("[data-dt-close]")) { pop.hidden = true; return; }
    if ((b = t.closest("[data-dt-mv]"))) { const ids = dtCols(k, DT.cache[k].cols).map((c) => c.id), i = ids.indexOf(id), j = i + +b.dataset.dtMv; if (j >= 0 && j < ids.length) { [ids[i], ids[j]] = [ids[j], ids[i]]; st.order = ids; dtRedraw(k); } return; }
    if (t.closest("[data-dt-apply]")) { const val = (s) => { const el = pop.querySelector(s); return el ? el.value : ""; };
      st.filt[id] = { q: val("#dt-q").trim(), min: val("#dt-min"), max: val("#dt-max") };
      const gm = val("#dt-gm"); st.group = gm ? { id, method: gm, n: +val("#dt-gn") || 5, limits: val("#dt-gl"), agg: val("#dt-ga") || "mean" } : (st.group && st.group.id === id ? null : st.group);
      st.page = 0; pop.hidden = true; return dtRedraw(k); }
    return;
  }
  if (pop && !pop.hidden && !t.closest("#dt-pop")) pop.hidden = true;
  if ((b = t.closest("[data-dt-chart]"))) { const k = b.dataset.dtChart, spec = DT.cache[k]; if (spec && spec.opts.onChart) spec.opts.onChart([...(spec.opts.sel || [])], dtSelectedRows(k)); return; }
  if ((b = t.closest("[data-dt-sort]")) && !t.closest("button,input,label,a")) { const [k, id] = b.dataset.dtSort.split("|"), spec = DT.cache[k], st = dtState(k);
    if ((e.ctrlKey || e.metaKey) && spec && spec.opts.selectable) { const cur = new Set(spec.opts.sel || []); if (cur.has(id)) cur.delete(id); else cur.add(id); spec.opts.onSel && spec.opts.onSel([...cur], id); return dtRedraw(k); }
    const i = st.sort.findIndex(([x]) => x === id);
    if (i < 0) st.sort.push([id, 1]); else if (st.sort[i][1] > 0) st.sort[i][1] = -1; else st.sort.splice(i, 1);
    return dtRedraw(k); }
  if ((b = t.closest("[data-dt-unfilt]"))) { const [k, id] = b.dataset.dtUnfilt.split("|"); delete dtState(k).filt[id]; return dtRedraw(k); }
  if ((b = t.closest("[data-dt-ungroup]"))) { dtState(b.dataset.dtUngroup).group = null; return dtRedraw(b.dataset.dtUngroup); }
  if ((b = t.closest("[data-dt-clear]"))) { const k = b.dataset.dtClear; DT.st[k] = { sort: [], filt: {}, group: null, order: null, page: 0 }; return dtRedraw(k); }
  if ((b = t.closest("[data-dt-page]"))) { const [k, d] = b.dataset.dtPage.split("|"); const st = dtState(k); st.page = Math.max(0, (st.page || 0) + +d); return dtRedraw(k); }
  if ((b = t.closest("[data-dt-latex]"))) { const k = b.dataset.dtLatex, { v, cc } = dtCopyCols(k), txt = dtLatex(k, v, cc);
    (async () => { let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch (_) { ok = false; }
      toastMsg(ok ? `Copied a LaTeX table: ${v.all.length} rows × ${cc.length} columns` : "Copy failed: the browser blocked clipboard access"); })(); return; }
  if ((b = t.closest("[data-dt-copy]"))) { const k = b.dataset.dtCopy, { v, cc } = dtCopyCols(k);
    const { tsv, html } = bgClip(cc, v.all);
    (async () => { let ok = false; try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([tsv], { type: "text/plain" }) })]); ok = true; } catch (_) { try { await navigator.clipboard.writeText(tsv); ok = true; } catch (__) { ok = false; } }
      toastMsg(ok ? `Copied ${v.all.length} rows × ${cc.length} columns` : "Copy failed: the browser blocked clipboard access"); })(); }
});
document.addEventListener("keydown", (e) => { const pop = $("#dt-pop"); if (!pop || pop.hidden) return; if (e.key === "Escape") pop.hidden = true; if (e.key === "Enter" && pop.contains(e.target)) { const a = pop.querySelector("[data-dt-apply]"); if (a) a.click(); } });

// Ctrl+click (⌘+click) on a row selects it; caught early so the row's own click (locate, details) doesn't also run
document.addEventListener("click", (e) => { if (!(e.ctrlKey || e.metaKey)) return; const t = e.target, b = t && t.closest && t.closest("[data-dt-row]"); if (!b || t.closest("button,input,label,a")) return;
  e.stopPropagation(); e.preventDefault(); const [k, id] = b.dataset.dtRow.split("|"), s2 = dtRowSel(k); if (s2.has(id)) s2.delete(id); else s2.add(id); dtRedraw(k); }, true);
// the columns and rows a copy takes: naming columns plus selected columns (or every column), the rows shown on all pages
function dtCopyCols(k) { const spec = DT.cache[k], v = dtView(k, spec), sel = new Set(spec.opts.sel || []);
  const cols = sel.size ? v.cols.filter((c) => c.naming || sel.has(c.id)) : v.cols, gid = v.st.group && v.st.group.id;
  const cc = cols.map((c) => ({ id: c.id, label: c.label, num: c.num, text: (r) => r.__group ? (c.id === gid ? `${r.label} (${r.n})` : r.vals[c.id] ?? "") : (() => { const x = c.get(r); return c.num ? (dtNum(x) == null ? "" : +(+x).toFixed(c.d ?? 2)) : String(x ?? "").replace(/\s+/g, " "); })() }));
  return { spec, v, cc }; }
// LaTeX table description (for a table converter):
//   caption / label / placement | landscape | size / long / layout (group=multirow when the first column repeats; per column
//   "wrap <width> <align>", "wrap fill" for long text), then the tab-separated header and rows, a blank line, "Notes" and
//   "Note:<tab>…" lines (units and sources, filters and grouping, date)
function dtLatex(k, v, cc) {
  const el = document.querySelector(`[data-dt="${CSS.escape(k)}"]`); let cap = (DT.cache[k].opts.caption || "").trim();
  if (!cap && el) { let n = el; for (let i = 0; i < 8 && n && !cap; i++) { let p = n.previousElementSibling; while (p && !cap) { if (/^H[1-4]$/.test(p.tagName) || p.matches("b,strong,.card > b")) cap = p.textContent.trim(); p = p.previousElementSibling; } n = n.parentElement; if (n && !cap) { const h = n.querySelector(":scope > h2, :scope > h3, :scope > b"); if (h && !h.contains(el)) cap = h.textContent.trim(); } } }
  cap = (cap || "Table").replace(/\s+/g, " ").replace(/[▾▸↗→]+/g, "").trim();
  const head = cc.map((c) => String(c.label ?? "").replace(/[\t\r\n]+/g, " ").trim().replace(/\s*[↑↓▾]\s*\d*$/, ""));
  const rows = v.all.map((r) => cc.map((c) => c.text(r)));
  const notes = [].concat(DT.cache[k].opts.notes || []);
  const has = (x) => x !== "" && x != null, st = v.st, filt = Object.entries(st.filt || {}).filter(([, f]) => f && (f.q || has(f.min) || has(f.max)));
  if (filt.length) notes.push("Filtered: " + filt.map(([id, f]) => { const c = cc.find((x) => x.id === id) || { label: id }; return f.q ? `${c.label} contains "${f.q}"` : `${c.label} ${has(f.min) ? "≥ " + f.min : ""}${has(f.min) && has(f.max) ? " and " : ""}${has(f.max) ? "≤ " + f.max : ""}`; }).join("; ") + ".");
  if (st.group) notes.push(`Grouped by ${(cc.find((x) => x.id === st.group.id) || { label: st.group.id }).label}; other columns aggregated per group.`);
  return texTable(cap, head, rows, cc.map((c) => !!c.num), notes); }
// LaTeX table description from a caption, a header, rows (cell text), which columns are numbers, and notes (units of the
// columns are added from "(unit)" in their headings; the date and source note last)
let TEX_CAPTURE = null;   // set to receive a table's parts instead of its LaTeX text (the SVG table)
function texTable(cap, head, rows, nums, notes) {
  if (TEX_CAPTURE) { TEX_CAPTURE({ cap, head, rows, nums, notes: (notes || []).slice() }); }
  cap = String(cap || "Table").replace(/\s+/g, " ").trim(); notes = (notes || []).slice();
  const slug = cap.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "table";
  const cell = (x) => String(x ?? "").replace(/[\t\r\n]+/g, " ").trim(); rows = rows.map((r) => r.map(cell)); head = head.map(cell);
  const lens = head.map((h, j) => Math.max(h.length, ...rows.map((r) => (r[j] || "").length), 1));
  const grouped = rows.length > 1 && rows.some((r, i) => i && r[0] && r[0] === rows[i - 1][0]);
  const layout = head.map((h, j) => `${h}: wrap ${nums[j] ? Math.min(0.12, Math.max(0.05, Math.round(lens[j] * 0.007 * 100) / 100)).toFixed(2) + " right" : lens[j] > 45 ? "fill left" : Math.min(0.15, Math.max(0.06, Math.round(lens[j] * 0.0045 * 100) / 100)).toFixed(2) + " left"}`);
  const units = head.filter((h) => /\(([^)]+)\)\s*$/.test(h)).map((h) => `${h.replace(/\s*\(([^)]+)\)\s*$/, "")}, ${h.match(/\(([^)]+)\)\s*$/)[1]}`);
  if (units.length) notes.unshift("Units: " + units.join("; ") + ".");
  notes.push(`Source: compiled from the sources listed in \\citet{hammond2026sources}; data as displayed in NZ Suburb Water Profiles on ${new Date().toISOString().slice(0, 10)}.`);
  return [`caption: ${cap}`, `label: tab:${slug}`, `placement: htbp | landscape: ${head.length > 6 ? "yes" : "no"} | size: small`, `long: ${rows.length > 25 ? "yes" : "no"}`,
    `layout: ${grouped ? "group=multirow | " : ""}${layout.join(" | ")}`, head.join("\t"), ...rows.map((r) => r.join("\t")), "", "Notes", ...notes.map((n) => "Note:\t" + n)].join("\n"); }

// ---- the table as an SVG legend: the LaTeX table's caption, header, rows and notes, with visual aids: databars on number columns
// (scaled per column; per row when opts.byRow, as in the pivoted water service area table), the bar in the statistic's legend
// colour where it has one (opts.colour(r, c, v)), a min–max scale under each bar column, zebra rows, separators where the first
// column's value changes (groups), dimmed "–" for missing values
// table style (the SVG table panel; also used by data tables' SVG table)
const TSTYLE_DEFAULT = { label: "right", transpose: false, font: "Arial, Helvetica, sans-serif", hfont: "", capFont: "", hbold: true, fs: 12, hfs: 0, scale: "auto", barColour: "legend", neutral: "#7fa7d6", header: "#1f2a3a",
  firstHead: "", rowSort: "id", rowOrder: {}, zebra: true, groups: true, thousands: true, barW: 60, bars: true, alignText: "left", alignNum: "right", alignHead: "auto", alignCap: "left", maxColW: 0, rowH: 1, headRot: "0", wrap: true,
  onMap: false, mapPos: "below", mapAlign: "start", mapScale: 0, mapGap: 24, showSource: true, showNotes: true };
const TSTYLE = Object.assign({}, TSTYLE_DEFAULT, jget("table-style", {}));
// the table's row labels (first column) as drawn: after transposing
function tableRowLabels(T0, st) { st = st || TSTYLE; return st.transpose ? T0.head.slice(1).map(String) : T0.rows.map((r) => String(r[0])); }
function tableSVG(T0, opts) { opts = opts || {}; const st = Object.assign({}, TSTYLE_DEFAULT, TSTYLE, opts.style || {});
  // transpose: rows become columns (the first column's values become the header); colours follow their cells
  let T = T0, colourAt = opts.colour, byRow = !!opts.byRow;
  if (st.transpose) { const H = T0.head, R = T0.rows; T = { ...T0, head: [T0.transHead || H[0], ...R.map((r) => String(r[0]))], rows: H.slice(1).map((h, j) => [h, ...R.map((r) => r[j + 1])]), nums: [false, ...R.map(() => true)] };
    colourAt = opts.colour ? (i, j, v) => opts.colour(j - 1, i + 1, v) : null; byRow = !byRow; }
  // the first column's header (typed in the panel, else as given) and the row order (labels dragged in the panel; others after)
  if (st.firstHead || (opts.order && opts.order.length)) { T = { ...T, head: T.head.slice(), rows: T.rows.slice() }; if (st.firstHead) T.head[0] = st.firstHead;
    if (opts.order && opts.order.length) { const pos = new Map(opts.order.map((l, i) => [String(l), i])), idx = T.rows.map((_, i) => i).sort((a, b) => (pos.get(String(T.rows[a][0])) ?? 1e6 + a) - (pos.get(String(T.rows[b][0])) ?? 1e6 + b));
      T.rows = idx.map((i) => T.rows[i]); if (colourAt) { const c0 = colourAt; colourAt = (i, j, v) => c0(idx[i], j, v); } } }
  const scale = st.scale === "auto" ? (byRow ? "row" : "column") : st.scale;
  const e = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const BF = st.font, HF = st.hfont || BF, CF = st.capFont || HF, fs = +st.fs || 12, hfs = +st.hfs || fs, above = st.label === "above", pad = 8, rot = +st.headRot || 0;
  const cwOf = (f, size) => size * (/mono|courier/i.test(f) ? 0.6 : /georgia|times|serif/i.test(f) && !/sans/i.test(f) ? 0.5 : 0.54), cw = cwOf(BF, fs), hcw = cwOf(HF, hfs) * (st.hbold ? 1.05 : 1);
  const lh = Math.round(fs * (above ? 2.6 : 1.85) * (+st.rowH || 1)), lineH = fs + 3, maxC = +st.maxColW > 0 ? +st.maxColW - 2 * pad : 0;
  // text in the given font: inline style, so a page's CSS can't override it
  const tx = (x, y, size, t, font, attrs) => `<text x="${tbn(x)}" y="${tbn(y)}" font-size="${tbn(size)}" style="font-family:${e(font).replace(/"/g, "'")}" ${attrs || ""}>${e(t)}</text>`;
  const AN = { left: "start", center: "middle", right: "end" }, ax = (x, w, a) => a === "center" ? x + w / 2 : a === "right" ? x + w - pad : x + pad;
  const head = T.head.map((h) => String(h)), rawRows = T.rows.map((r) => r.map((x) => String(x ?? ""))), nums = T.nums || [];
  const num = (x) => { const v = parseFloat(String(x).replace(/[,$%]/g, "")); return isFinite(v) && /^[-$\d.,%\s]+$/.test(String(x).trim()) ? v : null; };
  const fmtN = (x) => { const v = num(x); if (v == null || !st.thousands) return x; const d = (String(x).split(".")[1] || "").replace(/\D/g, "").length; return v.toLocaleString("en-NZ", { minimumFractionDigits: d, maximumFractionDigits: d }); };
  const rows = rawRows.map((r) => r.map((x, j) => nums[j] ? fmtN(x) : x));
  const isBar = head.map((_, j) => st.bars !== false && !!nums[j] && rawRows.some((r) => num(r[j]) != null));
  const colMax = head.map((_, j) => Math.max(0, ...rawRows.map((r) => Math.abs(num(r[j]) ?? 0)))), rowMax = rawRows.map((r) => Math.max(0, ...r.map((x, j) => isBar[j] ? Math.abs(num(x) ?? 0) : 0))), allMax = Math.max(0, ...colMax.filter((_, j) => isBar[j]));
  const maxOf = (i, j) => scale === "row" ? rowMax[i] : scale === "table" ? allMax : colMax[j];
  const wrap = (t, w, c, n) => { const out = []; let ln = ""; for (const wd of String(t).split(/\s+/)) { if ((ln + " " + wd).trim().length * c > w && ln) { out.push(ln); ln = wd; } else ln = (ln + " " + wd).trim(); } if (ln) out.push(ln);
    if (out.length > n) { const k = out.slice(0, n); k[n - 1] += "…"; return k; } return out.map((l) => l.length * c > w + c ? l.slice(0, Math.max(1, Math.floor(w / c) - 1)) + "…" : l); };
  // column widths: content, capped by the maximum column width (text then wraps; bars beside their label shrink)
  const textW = head.map((h, j) => Math.max(...rows.map((r) => r[j].length), 1) * cw), barW0 = +st.barW || 60;
  const barW = head.map((_, j) => { if (!isBar[j]) return 0; if (!maxC) return barW0; return above ? Math.min(Math.max(barW0, textW[j]), maxC) : st.label === "right" ? Math.max(16, Math.min(barW0, maxC - 8 - textW[j])) : Math.min(barW0, maxC); });
  const colW = head.map((h, j) => { const t = textW[j], hw0 = rot ? 2 * hfs : Math.min(h.length * hcw, maxC || (isBar[j] ? 150 : 220));
    const content = isBar[j] ? (above ? Math.max(barW[j], Math.min(t, maxC || t)) : st.label === "right" ? barW[j] + 8 + t : barW[j]) : Math.min(t, maxC || 240);
    return Math.max(content, hw0, 30) + 2 * pad; });
  const textAlign = (j) => nums[j] || isBar[j] ? st.alignNum : st.alignText;
  // header: wrapped (up to 6 lines when columns are narrow), or rotated 45° / 90°
  const hw = head.map((h, j) => rot ? [h] : wrap(h, colW[j] - 2 * pad, hcw, maxC ? 6 : 3)), hlen = head.map((h) => h.length * hcw);
  const hh = rot ? Math.max(...hlen) * 1.12 * (rot === 90 ? 1 : 0.71) + hfs * 0.5 + 14 : Math.max(...hw.map((l) => l.length)) * (hfs + 3) + 12;
  const over = rot === 45 ? Math.max(0, hlen[head.length - 1] * 0.71 - colW[head.length - 1] / 2) : 0;
  const W = colW.reduce((a, b) => a + b, 0) + 2 + over, capL = st.alignCap === "none" ? [] : wrap(T.cap || "", W - 20, cwOf(CF, fs * 1.15) * 1.05, 4), top = 10 + capL.length * (fs + 6) + 6;
  // body cells: text wraps within its column (row heights grow), or is cut short
  const cells = rows.map((r, i) => r.map((v, j) => isBar[j] && num(rawRows[i][j]) != null ? [v] : st.wrap ? wrap(v, colW[j] - 2 * pad, cw, 4) : wrap(v, colW[j] - 2 * pad, cw, 1)));
  const rh = cells.map((r) => Math.max(lh, Math.max(...r.map((l) => l.length)) * lineH + fs * 0.9));
  const noteL = (st.showNotes === false ? [] : (T.notes || []).concat(scale === "row" ? ["Bars: each value relative to the largest in its row."] : scale === "table" ? ["Bars: all on one scale (the largest value in the table)."] : [])).concat(T.source && st.showSource !== false ? [T.source] : []).flatMap((nt) => wrap(nt, W - 20, cw * 0.95, 20));
  const scaleH = scale === "column" && isBar.some(Boolean) ? 18 : 0;
  const hdrTxt = (typeof onCol === "function" ? onCol(st.header) : "#ffffff"), hw8 = st.hbold ? 'font-weight="700"' : "";
  let h = "", y = 10; const cx0 = st.alignCap === "center" ? W / 2 : 10;
  capL.forEach((l) => { y += fs + 5; h += tx(cx0, y, fs * 1.15, l, CF, `font-weight="700" fill="#1a1a1a" text-anchor="${st.alignCap === "center" ? "middle" : "start"}"`); });
  h += `<rect x="1" y="${top}" width="${tbn(W - 2)}" height="${tbn(hh)}" fill="${st.header}"/>`; let x = 1;
  head.forEach((_, j) => { const a = st.alignHead === "auto" ? (isBar[j] || nums[j] ? "right" : "left") : st.alignHead;
    if (rot) { const px = x + colW[j] / 2 + (rot === 90 ? hfs * 0.35 : 0), py = top + hh - 6; h += tx(px, py, hfs, head[j], HF, `transform="rotate(-${rot} ${tbn(px)} ${tbn(py)})" ${hw8} fill="${hdrTxt}"`); }
    else hw[j].forEach((l, k) => { h += tx(ax(x, colW[j], a), top + hfs + 6 + k * (hfs + 3), hfs, l, HF, `text-anchor="${AN[a]}" ${hw8} fill="${hdrTxt}"`); });
    x += colW[j]; });
  const grouped = st.groups && rows.some((q, k) => k && q[0] === rows[k - 1][0]);
  let ry = top + hh;
  rows.forEach((r, i) => { const newGroup = grouped && i && r[0] !== rows[i - 1][0], H = rh[i];
    h += `<rect x="1" y="${tbn(ry)}" width="${tbn(W - 2 - over)}" height="${tbn(H)}" fill="${st.zebra && i % 2 ? "#f4f6f9" : "#ffffff"}"/>`;
    if (newGroup) h += `<line x1="1" y1="${tbn(ry)}" x2="${tbn(W - 1 - over)}" y2="${tbn(ry)}" stroke="${st.header}" stroke-width="1.2"/>`;
    let cx = 1;
    r.forEach((v, j) => { const vv = num(rawRows[i][j]), cwj = colW[j], first = grouped && j === 0 && i && v === rows[i - 1][0];
      const a = textAlign(j), ty = above ? ry + (H - (lh - fs - 10) - fs - 6) / 2 + fs + 2 : ry + H / 2 + fs * 0.36;
      if (isBar[j] && vv != null) { const mx = maxOf(i, j), frac = !mx ? 0 : Math.abs(vv) / mx, bw = above ? Math.max(barW[j], cwj - 2 * pad) : barW[j];
        const bx = st.label === "right" || above || a === "left" ? cx + pad : a === "center" ? cx + (cwj - bw) / 2 : cx + cwj - pad - bw;
        const bh = above ? lh - fs - 10 : fs * 0.9, by = above ? ty + 4 : ry + H / 2 - fs * 0.45;
        const col = st.barColour === "legend" && colourAt ? colourAt(i, j, vv) || st.neutral : st.neutral;
        h += `<rect x="${tbn(bx)}" y="${tbn(by)}" width="${tbn(bw)}" height="${tbn(bh)}" fill="#e6ebf1"/><rect x="${tbn(bx)}" y="${tbn(by)}" width="${tbn(bw * frac)}" height="${tbn(bh)}" fill="${col}"/>`;
        if (st.label === "right") h += tx(cx + cwj - pad, ty, fs, v, BF, 'text-anchor="end" fill="#1a1a1a"');
        else if (above) { const lx = a === "left" ? bx : a === "center" ? bx + bw / 2 : bx + bw;
          h += tx(lx, ty, fs * 0.92, v, BF, `text-anchor="${AN[a]}" fill="#1a1a1a"`); }
        else if (st.label === "inside") h += tx(bx + 4, by + bh / 2 + fs * 0.33, fs * 0.85, v, BF, 'font-weight="700" fill="#1a1a1a" paint-order="stroke" stroke="#ffffff" stroke-width="2.5"'); }
      else { const miss = v === "" || v === "–", L = first ? [] : miss ? ["–"] : cells[i][j], y0 = ry + H / 2 - (L.length - 1) * lineH / 2 + fs * 0.36;
        L.forEach((l, k) => { h += tx(ax(cx, cwj, a), y0 + k * lineH, fs, l, BF, `text-anchor="${AN[a]}" ${j === 0 && !miss ? 'font-weight="700"' : ""} fill="${miss ? "#9aa3ad" : "#1a1a1a"}"`); }); }
      cx += cwj; });
    ry += H; });
  h += `<rect x="1" y="${top}" width="${tbn(W - 2 - over)}" height="${tbn(ry - top)}" fill="none" stroke="${st.header}" stroke-width="1.2"/>`;
  if (scaleH) { let sx = 1; head.forEach((_, j) => { if (isBar[j]) { const bw = above ? Math.max(barW[j], colW[j] - 2 * pad) : barW[j], a = textAlign(j), bx = st.label === "right" || above || a === "left" ? sx + pad : a === "center" ? sx + (colW[j] - bw) / 2 : sx + colW[j] - pad - bw;
    h += `<line x1="${tbn(bx)}" y1="${tbn(ry + 6)}" x2="${tbn(bx + bw)}" y2="${tbn(ry + 6)}" stroke="#9aa3ad"/>` + ((mxl) => (bw > (mxl.length + 3) * cw * 0.8 ? tx(bx, ry + 17, fs * 0.8, "0", BF, 'fill="#555"') : "") + tx(bx + bw, ry + 17, fs * 0.8, mxl, BF, 'text-anchor="end" fill="#555"'))(fmtN(String(+colMax[j].toPrecision(3)))); } sx += colW[j]; }); }
  let ny = ry + scaleH + 10; noteL.forEach((l) => { ny += fs + 2; h += tx(10, ny, fs * 0.9, l, BF, 'fill="#444"'); });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tbn(W)} ${tbn(ny + 10)}" width="${tbn(W)}" height="${tbn(ny + 10)}" font-family="${e(BF)}"><rect width="${tbn(W)}" height="${tbn(ny + 10)}" fill="#ffffff"/>${h}</svg>`; }
const tbn = (v) => +(+v).toFixed(1);
function saveSVGText(svg, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
// data tables: the same parts as Copy LaTeX table
document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("[data-dt-svg]"); if (!b) return; const k = b.dataset.dtSvg, { v, cc } = dtCopyCols(k); let parts = null;
  TEX_CAPTURE = (p) => { parts = p; }; try { dtLatex(k, v, cc); } finally { TEX_CAPTURE = null; }
  if (parts) { saveSVGText(tableSVG(parts), (parts.cap || "table").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) + ".svg"); toastMsg("SVG table saved"); } });
