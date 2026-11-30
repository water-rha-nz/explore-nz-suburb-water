// A stand-in for supabase-js used only by tests/ui/harness.py: answers queries from fixtures (built from demo/data/demo.json and
// data/water_rates_research.csv), signs in a fake admin, and serves regions from the demo data so every tab renders offline.
(function () {
  const FX = JSON.parse((() => { const x = new XMLHttpRequest(); x.open("GET", "/__fixtures.json", false); x.send(); return x.responseText; })());
  const LOG = (window.__sbLog = []);
  function builder(table, rows, single) {
    let data = rows, one = single || null;
    const filt = (fn) => { if (Array.isArray(data)) data = data.filter(fn); return b; };
    const b = {
      select() { return b; }, order(col, o) { if (Array.isArray(data)) data = data.slice().sort((x, y) => (x[col] > y[col] ? 1 : x[col] < y[col] ? -1 : 0) * (o && o.ascending === false ? -1 : 1)); return b; },
      eq(c, v) { return filt((r) => r[c] === undefined || String(r[c]) === String(v)); }, neq() { return b; }, in(c, vs) { return filt((r) => r[c] === undefined || vs.map(String).includes(String(r[c]))); },
      gt() { return b; }, gte() { return b; }, lt() { return b; }, lte() { return b; }, is() { return b; }, not() { return b; }, or() { return b; }, ilike() { return b; }, filter() { return b; },
      contains() { return b; }, overlaps() { return b; }, match() { return b; }, limit(n) { if (Array.isArray(data)) data = data.slice(0, n); return b; }, range(a, z) { if (Array.isArray(data)) data = data.slice(a, z + 1); return b; },
      maybeSingle() { one = "maybe"; return b; }, single() { one = "one"; return b; },
      update() { data = []; return b; }, insert() { data = []; return b; }, upsert() { data = []; return b; }, delete() { data = []; return b; },
      then(res, rej) { const out = one ? (Array.isArray(data) ? data[0] || null : data) : data; LOG.push(table); return Promise.resolve({ data: out, error: null, count: Array.isArray(data) ? data.length : 0 }).then(res, rej); },
    };
    return b;
  }
  const client = {
    from: (t) => builder(t, (FX.tables[t] || []).map((r) => ({ ...r }))),
    rpc: (n) => builder("rpc:" + n, n in FX.rpc ? FX.rpc[n] : [], typeof FX.rpc[n] === "object" && !Array.isArray(FX.rpc[n]) ? "obj" : null),
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "" }, error: null }), createSignedUrls: async () => ({ data: [], error: null }) }) },
    functions: { invoke: async () => ({ data: {}, error: null }) },
    auth: {
      getSession: async () => {
        // the app's own scripts have run by now: serve regions from the demo data instead of the database
        window.loadRegion = async (r) => { const g = JSON.parse(JSON.stringify(FX.regions[r.id])); await new Promise((ok) => setTimeout(ok, FX.delay_ms || 300));
          Object.assign(g, { ta_code: r.ta_code, timeline: r.timeline || {}, status: r.status, published_at: "2026-11-20T00:00:00Z", cap_date: 2023 });
          for (const s of g.suburbs) s.ta = s.ta || g.ta; return g; };
        return { data: { session: { user: { id: "u-test", email: "tester@example.org" } } }, error: null };
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }), signInWithOAuth: async () => ({ error: null }),
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  };
  window.supabase = { createClient: () => client };
})();
