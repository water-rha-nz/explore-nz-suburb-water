// ---------------------------------------------------------------- study data in the background (docs/SPEC.md section 44)
// Choosing a study loads every one of its regions in the background (two at a time, the focus region first) and keeps them
// for as long as the study stays selected; nothing waits on a region picker. Pages refresh in stages as regions arrive,
// without jumping: the scroll position is kept, a refresh waits while the user is typing or dragging, and Context redraws
// only its own panes. A pill in the header shows progress; failed regions can be retried from it.
"use strict";
const SYNC = { key: null, queue: [], active: 0, total: 0, done: 0, failed: {}, current: new Set(), t: null, hideT: null, busyUntil: 0 };
const SYNC_WORKERS = 2;
const syncKey = () => { const st = studyOf_ && studyOf_(); return st ? "study:" + st.id : null; };
function studySync() {
  if (!D || !D.index) return;
  const key = syncKey();
  if (!key) { if (SYNC.key) { SYNC.key = null; SYNC.queue = []; syncPill(); } return; }   // no study: regions load on demand, as before
  if (key !== SYNC.key) { SYNC.key = key; SYNC.queue = []; SYNC.failed = {}; SYNC.done = 0; SYNC.total = 0; }
  const want = studyIndex().map((r) => r.id).filter((id) => !D.regions[id] && !D.empty[id] && !SYNC.failed[id] && !SYNC.current.has(id) && !SYNC.queue.includes(id));
  if (want.length) { SYNC.queue.push(...want); SYNC.total += want.length; }
  // the focus region goes first
  const i = SYNC.queue.indexOf(region); if (i > 0) { SYNC.queue.splice(i, 1); SYNC.queue.unshift(region); }
  while (SYNC.active < SYNC_WORKERS && SYNC.queue.length) syncWorker(SYNC.key);
  syncPill();
}
async function syncWorker(key) {
  SYNC.active++;
  try {
    while (SYNC.queue.length && SYNC.key === key) {
      const id = SYNC.queue.shift(); SYNC.current.add(id); syncPill();
      try { await ensureRegion(id); } catch (e) { SYNC.failed[id] = e.message || String(e); }
      SYNC.current.delete(id); SYNC.done++; syncPill(); syncRefresh(!Object.keys(D.regions).some((k) => k !== id));
    }
  } finally { SYNC.active--; if (!SYNC.active) { syncPill(); syncRefresh(true); } }
}
// a refresh in stages: soon after the first region, then batched; never while the user is typing or holding the mouse
function syncRefresh(now) {
  clearTimeout(SYNC.t);
  SYNC.t = setTimeout(() => {
    const a = document.activeElement, typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest && a.closest("#main");
    if (typing || Date.now() < SYNC.busyUntil) return syncRefresh(false);
    if (!["region", "imagery", "validate", "context", "explore", "export"].includes(stage)) return renderHeader();
    if (stage === "context" && $("#cx-left") && typeof cxRedraw === "function") { cxRedraw(); return renderHeader(); }
    const y = scrollY; render(); scrollTo(0, y);
  }, now ? 300 : 1500);
}
document.addEventListener("pointerdown", () => { SYNC.busyUntil = Date.now() + 1200; }, true);
document.addEventListener("wheel", () => { SYNC.busyUntil = Date.now() + 800; }, { passive: true, capture: true });
// header pill: progress, then a short "loaded" note; failed regions offer a retry
function syncPill() {
  const host = $("#study-wrap"); if (!host || !host.parentNode) return;
  let p = $("#sync-pill"); if (!p) { p = document.createElement("span"); p.id = "sync-pill"; p.className = "small"; p.setAttribute("role", "status"); host.parentNode.insertBefore(p, host.nextSibling); }
  const failed = Object.keys(SYNC.failed), loading = SYNC.active || SYNC.queue.length;
  clearTimeout(SYNC.hideT);
  if (!SYNC.key || (!loading && !SYNC.total && !failed.length)) { p.hidden = true; return; }
  p.hidden = false;
  if (loading) { const cur = [...SYNC.current].map((id) => indexOf(id).name || id);
    p.innerHTML = `<span class="tag warn" title="Regions of this study load in the background; pages update as they arrive">⟳ Loading study data ${SYNC.done + 1 > SYNC.total ? SYNC.total : SYNC.done + 1} of ${SYNC.total}${cur.length ? `: ${esc(cur.join(", "))}` : ""}…</span>`; return; }
  if (failed.length) { p.innerHTML = `<span class="tag bad" title="${esc(failed.map((id) => `${indexOf(id).name || id}: ${SYNC.failed[id]}`).join("\n"))}">${failed.length} region${failed.length === 1 ? "" : "s"} not loaded</span> <button class="btn" type="button" id="sync-retry" style="padding:0 6px">Retry</button>`; return; }
  const n = studyRegions().length;
  p.innerHTML = `<span class="tag ok">✓ Study data loaded (${n} region${n === 1 ? "" : "s"})</span>`;
  SYNC.hideT = setTimeout(() => { const q = $("#sync-pill"); if (q && !SYNC.active && !SYNC.queue.length) q.hidden = true; }, 4000);
}
document.addEventListener("click", (e) => { if (e.target && e.target.id === "sync-retry") { for (const id of Object.keys(SYNC.failed)) { if (D.failed) delete D.failed[id]; } SYNC.failed = {}; SYNC.total = SYNC.done; studySync(); } });
// the header: the region picker becomes an optional "Focus region" (only the pages that look at one region use it), listing
// the study's regions with their loading state; every header refresh also tops up the background queue
REGION_STAGES.delete("export");
const _rhSync = renderHeader;
renderHeader = function () {
  _rhSync();
  const sel = $("#region"), lab = sel && sel.closest && sel.closest("label");
  if (lab) { const t = [...lab.childNodes].find((n) => n.nodeType === 3 && /Region/.test(n.textContent)); if (t) t.textContent = "Focus region ";
    lab.title = "The region the per-region pages (Imagery, Validate, single-region detail) look at; every region of the study loads in the background"; }
  if (sel && syncKey()) for (const o of sel.options) { const id = o.value; if (!id) continue;
    o.textContent = `${regLabel(id, indexOf(id).name || id)}${D.regions[id] ? "" : D.empty[id] ? " (no data yet)" : SYNC.current.has(id) ? " (loading…)" : SYNC.failed[id] ? " (not loaded)" : " (queued)"}`; }
  studySync();
};
