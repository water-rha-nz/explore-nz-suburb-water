"""UI review harness: serves the built app (app/index.html) with a fake Supabase client and demo data, then screenshots every
tab. Usage: python tests/ui/harness.py OUTDIR [--study] [--width 1440]. Needs Python Playwright with Chromium installed."""
import json, csv, re, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = sys.argv[1]; STUDY = "--study" in sys.argv; STUDY_TA = sys.argv[sys.argv.index("--study-ta") + 1].split(",") if "--study-ta" in sys.argv else None; W = int(sys.argv[sys.argv.index("--width") + 1]) if "--width" in sys.argv else 1440
os.makedirs(OUT, exist_ok=True)
demo = json.load(open(os.path.join(ROOT, "demo", "data", "demo.json"), encoding="utf-8"))
TA = {"taupo": "021", "tauranga": "023"}
regions = [dict(id=k, name=g["label"], territorial_authorities=[g.get("ta")], suburb_names=[s["name"] for s in g["suburbs"]], imagery_captures=[], status="published",
                created_at="2026-11-01", ta_code=TA.get(k, "000"), scope=None, batch_id=1, timeline={}) for k, g in demo["regions"].items()]
rates = []
for r in csv.DictReader(open(os.path.join(ROOT, "data", "water_rates_research.csv"), encoding="utf-8")):
    if r["TA_CODE"] not in TA.values(): continue
    n = lambda v: float(v) if v not in ("", None) else None
    rates.append(dict(prvdr=r["PRVDR"], ta_code=r["TA_CODE"], valid_from=r["VALID_FROM"], charging_type=r["CHARGING_TYPE"], fixed_pa=n(r["FIXED_NZD_PA"]), volumetric_pa=n(r["VOLUMETRIC_NZD_PER_M3"]),
                      threshold_lpd=n(r["THRESHOLD_L_PER_DAY"]), threshold_rule=r.get("THRESHOLD_RULE") or None, threshold_meaning=r.get("THRESHOLD_MEANING") or None, water_only=r.get("WATER_ONLY") == "yes",
                      value_rate=n(r["VALUE_RATE_PER_DOLLAR"]), value_basis=r["VALUE_BASIS"] or None, date_est=r["CHECKED"], note=r["NOTE"], source_url=r["POLICY_URL"], website_url=r["WEBSITE_URL"],
                      policy_url=r["POLICY_URL"], verified=r["VERIFIED"] == "yes", tariff=None, providers={"name": r["PRVDR"]}))
# fake single items near the first suburb of the first region (an invented grid: no real property is represented)
_g0 = next(iter(demo["regions"].values())); _ring = _g0["suburbs"][0]["geom"][0][0]
_cx = sum(p[0] for p in _ring) / len(_ring); _cy = sum(p[1] for p in _ring) / len(_ring)
MAP_ITEMS = {"pools": [{"id": i, "x": _cx + (i % 6) * 60, "y": _cy + (i // 6) * 60, "area": 30} for i in range(18)],
             "greens": [{"id": 1000 + i, "x": _cx + (i % 6) * 60 + 20, "y": _cy + (i // 6) * 60 + 20, "veg": 200 + 20 * i} for i in range(18)], "chips": []}
MAP_SECTIONS = [{"id": i, "g": [[[[_cx + (i % 6) * 60 - 25, _cy + (i // 6) * 60 - 25], [_cx + (i % 6) * 60 + 25, _cy + (i // 6) * 60 - 25], [_cx + (i % 6) * 60 + 25, _cy + (i // 6) * 60 + 25], [_cx + (i % 6) * 60 - 25, _cy + (i // 6) * 60 + 25], [_cx + (i % 6) * 60 - 25, _cy + (i // 6) * 60 - 25]]]]} for i in range(18)]
FX = {"regions": demo["regions"], "delay_ms": 400, "tables": {"regions": regions, "water_rates": rates, "profiles": [{"id": "u-test", "email": "tester@example.org", "display_name": "Tester", "role": "admin", "status": "active", "created_at": "2026-01-01"}],
      "batch_configs": [{"id": 1, "name": "Pilot study", "ta_codes": STUDY_TA or list(TA.values()), "timelines": {}, "prvdr_by_ta": {}, "scope_by_ta": {}}], "m_suburbs": [], "meter_deployments_v": [{"id": 1, "provider": "Test DC", "scheme": "residential", "phase": "rollout", "segment": "residential", "year_start": 2024, "meters_installed": 5000, "connections_total": 10000, "coverage_pct": 50.0, "network": "LoRaWAN", "sources": {"year_start": {"grade": "A", "url": "https://example.org", "note": "quote"}, "network": {"grade": "manual", "at": "2026-12-05"}}}], "validation_items": [{"id": 100 + j, "task": "pool", "grp": g, "x": _cx + 30 * j, "y": _cy + 10 * j, "cog_url": None, "outline": None, "capture_id": "taupo_2023_0.075m", "candidate_id": j, "tool_verdict": "pool", "region_id": "taupo"} for j, g in enumerate(["retune", "retune", "tag", "uncertain"])], "validation_labels": [], "region_prvdr": [{"region_id": k, "prvdr": g.get("provider")} for k, g in demo["regions"].items() if g.get("provider")], "batches": [], "jobs": [{"id": 501, "region_id": "taupo", "status": "queued", "reason": None, "batch_id": None, "params": {"steps": ["imagery_index", "imagery", "model", "publish"]}, "not_before": None, "created_at": "2026-12-02T01:00:00Z", "finished_at": None}], "job_runs": [], "providers": [{"prvdr": "TDC", "legacy_prvdr": None, "name": "Taupō District Council", "aliases": [], "territories": ["021"]}, {"prvdr": "TCC", "legacy_prvdr": None, "name": "Tauranga City Council", "aliases": [], "territories": ["023"]}]},
      "rpc": {"region_pools_page": [[p["id"], p["x"], p["y"], p["area"]] for p in MAP_ITEMS["pools"]], "region_gardens_page": [[g["id"], g["x"], g["y"], g["veg"]] for g in MAP_ITEMS["greens"]], "region_pools": [[p["id"], p["x"], p["y"], p["area"]] for p in MAP_ITEMS["pools"]], "region_gardens": [[g["id"], g["x"], g["y"], g["veg"]] for g in MAP_ITEMS["greens"]], "map_item_info": {"task": "pool", "id": 0, "area_m2": 32.5, "tool_pool": True, "model_pool": True, "p_model": 0.93, "capture_id": "taupo_2023_0.075m", "section_id": 1, "section_m2": 812, "suburb": "Acacia Bay", "region_id": "taupo", "x": _cx, "y": _cy, "suburb_median_m2": 27.5, "region_median_m2": 17.6, "region_pct": 81.2, "region_pools": 92, "labels": {"pool": 2}, "my_label": None}, "label_map_item": {"item_id": 1, "label": "pool"}, "tag_pool": {"id": 9, "job_queued": True}, "delete_pool_tag": None, "retune_pools": {"verified_pools": 7}, "region_pool_jobs": [{"id": 50, "type": "pool_retune", "status": "running", "created_at": "2026-12-02T01:00:00Z", "finished_at": None, "steps": ["pool_retune", "imagery", "model", "retune_review", "publish"], "step": "imagery", "run_status": "running", "progress": 0.42, "detail": "tiles analysed: 21 of 50 for the region", "updated_at": "2026-12-02T01:05:00Z"}], "region_pool_tags": [{"id": 7, "x": _cx + 40, "y": _cy + 30, "status": "found", "candidate_id": 0, "area": 21.0, "note": "found with the rules tuned to 7 verified pools in the region: ≈21 m²", "mine": True, "verified": False}, {"id": 8, "x": _cx - 60, "y": _cy - 20, "status": "not_found", "candidate_id": None, "area": None, "note": "no water body of pool size found at this point", "mine": True, "verified": False}], "map_items": MAP_ITEMS, "map_sections": MAP_SECTIONS, "region_centroids": {}, "charge_gaps": [], "ta_outlines": [{"code": TA[k], "name": g.get("ta"), "name_ascii": g.get("ta"), "prvdrs": [g.get("provider")], "rc": "", "sa2": len(g.get("sa2", [])), "parts": 1, "geom": {"type": "MultiPolygon", "coordinates": [p for s in g["suburbs"] for p in s["geom"]]}} for k, g in demo["regions"].items()],
      "region_suburb_counts": {k: sum(1 for x in g["suburbs"] if not re.match(r"^(coastal bay|inland bay|bay|island|lake|river|harbour|inlet|estuary|beach|forest|reserve)$", str(x.get("type") or "").strip(), re.I)) for k, g in demo["regions"].items()}}}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=os.path.join(ROOT, "app"), **k)
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith("/__fixtures.json"):
            b = json.dumps(FX).encode(); self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
srv = socketserver.TCPServer(("127.0.0.1", 0), H); port = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
fake = open(os.path.join(ROOT, "tests", "ui", "fake_supabase.js"), encoding="utf-8").read()
STAGES = ["region", "load", "allocate", "imagery", "validate", "context", "explore", "export"]
errors = []
with sync_playwright() as p:
    br = p.chromium.launch(args=['--disable-gpu', '--no-zygote', '--single-process']); pg = br.new_page(viewport={"width": W, "height": 900})
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    pg.route("**/supabase-js@*/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=fake))
    pg.route("https://**", lambda r: r.abort() if "jsdelivr" not in r.request.url and "127.0.0.1" not in r.request.url else r.continue_())
    pg.add_init_script(f"localStorage.setItem('study', '{'1' if STUDY else ''}');")
    pg.goto(f"http://127.0.0.1:{port}/index.html"); pg.wait_for_timeout(4000)
    errors.append("load state: " + pg.evaluate("JSON.stringify({failed: typeof SYNC === 'object' ? SYNC.failed : null, loaded: Object.keys((D || {}).regions || {}), dfailed: (D || {}).failed || null})"))
    stages = pg.evaluate("[...document.querySelectorAll('#stages [data-stage]')].map((b) => b.dataset.stage)") or STAGES
    for i, st in enumerate(stages):
        b = pg.query_selector(f'#stages [data-stage="{st}"]')
        if not b: errors.append(f"no tab button for {st}"); continue
        b.click(); pg.wait_for_timeout(2200)
        pg.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}.png"), full_page=True)
        print("shot", st, pg.evaluate("document.body.scrollHeight"))
        if os.environ.get("DUMP_HTML"): open(os.path.join(OUT, f"{st}.html"), "w").write(pg.evaluate("document.querySelector('main') ? document.querySelector('main').innerHTML : document.body.innerHTML"))
        if st == "about":
            pg.evaluate(open(os.path.join(os.path.dirname(__file__), "nz_tas.js")).read()); pg.wait_for_timeout(500)
            pg.evaluate("(() => { const el = document.querySelector('#about-spatial-b'); if (el) el.innerHTML = spatialB(); })()"); pg.wait_for_timeout(300)
            for pid in ("about-spatial-a", "about-spatial-b", "about-temporal-a", "about-temporal-b", "about-spatial-c", "about-temporal-c"): open(os.path.join(OUT, pid + ".svg"), "w").write(pg.evaluate(f"diagramSVG('{pid}')"))
            for pid, comp in (("about-spatial-b", "household"), ("about-temporal-b", "calendar")): open(os.path.join(OUT, f"{pid}-{comp}.svg"), "w").write(pg.evaluate(f"diagramSVG('{pid}', '{comp}')"))
            pg.evaluate("document.querySelector('[data-txtedit=\"about-spatial-a\"]').click()"); pg.wait_for_timeout(300)
            errors.append("about text editor: " + str(pg.evaluate("""(() => { const ins = [...document.querySelectorAll('[data-txtid="about-spatial-a"]')]; const i = ins.find((x) => x.dataset.txtorig === 'Island'); if (!i) return ins.length + ' boxes, no Island';
              i.value = 'Island (North / South)'; i.dispatchEvent(new Event('input', { bubbles: true })); const page = [...document.querySelectorAll('#about-spatial-a svg text')].some((t) => t.textContent === 'Island (North / South)');
              const dl = diagramSVG('about-spatial-a'); const r = ins.length + ' boxes, page ' + page + ', download ' + dl.includes('Island (North / South)') + ', data-orig left ' + dl.includes('data-orig');
              document.querySelector('[data-txtreset="about-spatial-a"]').click(); return r + ', after reset ' + diagramSVG('about-spatial-a').includes('Island (North / South)'); })()""")))
            el = pg.query_selector("#about-spatial-a"); el and el.evaluate("(e) => e.parentElement.scrollIntoView()"); pg.wait_for_timeout(200)
            pg.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_about_text.png"))
            for cid in ("about-spatial-c", "about-temporal-c"): open(os.path.join(OUT, cid + "-codes.svg"), "w").write(pg.evaluate(f"CODE_CHEVRONS['{cid}']()"))
            for cid in ("about-spatial-c", "about-temporal-c"):
                open(os.path.join(OUT, cid + "-codes-v.svg"), "w").write(pg.evaluate(f"CODE_CHEVRONS_V['{cid}']()"))
                open(os.path.join(OUT, cid + "-codes-v24.svg"), "w").write(pg.evaluate(f"(() => {{ const k = CHEV_FS.v; CHEV_FS.v = 24; const s = CODE_CHEVRONS_V['{cid}'](); CHEV_FS.v = k; return s; }})()"))
            errors.append("codes-only vertical: " + str(pg.evaluate("Object.keys(CODE_CHEVRONS_V).map(k => { const s = CODE_CHEVRONS_V[k](); return k + ' ' + s.length + ' bytes, ' + s.match(/width=\"([\\d.]+)\"/)[1] + 'x' + s.match(/height=\"([\\d.]+)\"/)[1] + ' px, background ' + /<rect/.test(s); }).join('; ') + ', previews ' + document.querySelectorAll('[data-codeprevv] svg').length")))
            errors.append("codes-only: " + str(pg.evaluate("Object.keys(CODE_CHEVRONS).map(k => { const s = CODE_CHEVRONS[k](); return k + ' ' + s.length + ' bytes, ' + s.match(/width=\"(\\d+)\"/)[1] + ' px wide, background ' + /<rect/.test(s) + ', words ' + /Season|Island|Record/.test(s); }).join('; ')")))
            errors.append("about components: " + str(pg.evaluate("document.querySelectorAll('[data-svgcopy*=\"|\"]').length")))
            # text outside its figure, or text inside a box that overruns it (the nested boxes)
            errors.append("about text check: " + json.dumps(pg.evaluate("""(() => { const out = [];
              for (const svg of document.querySelectorAll('[id^=about-] svg')) { const vb = svg.viewBox.baseVal;
                const rects = [...svg.querySelectorAll('rect[rx]')].map((r) => r.getBBox());
                for (const t of svg.querySelectorAll('text')) { const b = t.getBBox(); if (!b.width) continue;
                  if (b.x < vb.x - 1 || b.y < vb.y - 1 || b.x + b.width > vb.x + vb.width + 1 || b.y + b.height > vb.y + vb.height + 1) { out.push(svg.closest('[id]').id + ': outside: ' + t.textContent); continue; }
                  const inside = rects.filter((r) => b.x >= r.x - 1 && b.y >= r.y - 1 && b.x < r.x + r.width && b.y < r.y + r.height);
                  const own = inside.sort((p, q) => p.width * p.height - q.width * q.height)[0];
                  if (own && (b.x + b.width > own.x + own.width + 1)) out.push(svg.closest('[id]').id + ': past its box: ' + t.textContent); } }
              return out; })()""")))
        if st == "configure":
            pg.evaluate("(() => { bsub = 'allocate'; store.set('batch-sub', 'allocate'); drawBatch(); })()"); pg.wait_for_timeout(2500)
            errors.append("codes card: add " + str(pg.evaluate("!!document.querySelector('#pcode-add')")) + ", territory inputs " + str(pg.evaluate("document.querySelectorAll('[data-acrset]').length")))
            pg.evaluate("(() => { const i = document.querySelector('#pcode-new'), s = document.querySelector('#pcode-prov'); if (i && s && s.options.length > 1) { i.value = 'xyz'; s.value = s.options[1].value; document.querySelector('#pcode-add').click(); } })()"); pg.wait_for_timeout(800)
            pg.evaluate("(() => { const i = document.querySelector('[data-acrset]'); if (i) { i.value = 'abc'; i.dispatchEvent(new Event('change', {bubbles: true})); } })()"); pg.wait_for_timeout(800)
            errors.append("codes set: match " + str(pg.evaluate("BATCH.matches['xyz'] || BATCH.matches[norm('xyz')] || ''")) + ", territory code " + str(pg.evaluate("JSON.stringify(BATCH.acr)")) + ", export source " + str(pg.evaluate("(() => { const c = Object.keys(BATCH.acr || {})[0]; return c ? JSON.stringify(prvdrInfo(c)) : ''; })()")))
            el = pg.query_selector("main"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_codes.png"))
            pg.evaluate("(() => { delete BATCH.matches[norm('xyz')]; BATCH.acr = {}; saveSel(); bsub = 'select'; store.set('batch-sub', 'select'); })()")
        if st == "validate" and pg.query_selector("#val-map"):
            el = pg.query_selector("#val-map"); el and el.scroll_into_view_if_needed(); pg.wait_for_timeout(800)
            pg.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_map.png"), full_page=True)
        if st == "explore" and pg.query_selector("[data-rorder]"):   # region order: move the first region down
            before = pg.evaluate("[...document.querySelectorAll('tr[data-reg]')].filter(r => r.querySelector('[data-rorder]')).map(r => r.dataset.reg + ':' + r.querySelector('.tag').textContent)")
            pg.evaluate("document.querySelector('[data-rorder$=\"|1\"]').click()"); pg.wait_for_timeout(1500)
            after = pg.evaluate("[...document.querySelectorAll('tr[data-reg]')].filter(r => r.querySelector('[data-rorder]')).map(r => r.dataset.reg + ':' + r.querySelector('.tag').textContent)")
            errors.append(f"region order: {before} -> {after}")
        if st == "explore" and pg.query_selector("#ex-meters"):
            el = pg.query_selector("#ex-meters-body"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_meters.png"))
            errors.append("latex table: " + json.dumps(pg.evaluate("(() => { const b = document.querySelector('[data-dt-latex]'); if (!b) return null; const k = b.dataset.dtLatex, x = dtCopyCols(k); return dtLatex(k, x.v, x.cc).split('\\n').slice(0, 8).join(' ⏎ ').slice(0, 600); })()")))
            errors.append("meters rows: " + str(pg.evaluate("document.querySelectorAll('[data-dt=meters] tbody tr').length")) + ", editable " + str(pg.evaluate("document.querySelectorAll('[data-mdedit]').length")))
        if st == "explore" and pg.query_selector("#datamap"):   # anonymous territory tiles
            pg.evaluate("document.querySelector('#datamap').scrollIntoView()"); pg.wait_for_timeout(300)
            js2 = lambda q: pg.evaluate(q)
            xb = js2("""(async () => { XB.formats = new Set(XB_FORMATS().map((f) => f[0])); XB.regions = new Set((D.index || []).map((r) => r.id)); TAC.rows = null; await tacLoad();
              const files = await xbBuild(() => {}); return files.concat([{ name: 'manifest.json', text: xbManifest(files) }]).map((f) => ({ name: f.name, text: f.text })); })()""")
            exd = os.path.join(OUT, "sample_export"); os.makedirs(exd, exist_ok=True)
            for f in xb: open(os.path.join(exd, f["name"]), "w", encoding="utf-8").write(f["text"])
            errors.append("export files: " + "; ".join(f"{f['name']} [{f['text'].splitlines()[0][:140] if f['text'] else ''}] {len(f['text'].splitlines()) - 1} rows" for f in xb if f["name"] != "manifest.json"))
            errors.append("provider population (known figures): " + str(js2("""(async () => { const keepT = TAC.rows, keepR = (BATCH.tas || []).map((t) => t.rc);
              TAC.rows = [{ ta_code: '021', year: 2023, households: 15000, hh_size_mean: 2.5 }, { ta_code: '023', year: 2023, households: 60000, hh_size_mean: 2.6 }, { ta_code: '021', year: 2018, households: 1, hh_size_mean: 1 }];
              for (const t of BATCH.tas || []) if (t.code === '021') t.rc = 'Waikato Region'; else if (t.code === '023') t.rc = 'Bay of Plenty Region';
              const keepD = D.regions; const txt = await EXPORTS['nz_provider_population.csv'].make(); TAC.rows = keepT; (BATCH.tas || []).forEach((t, i) => { t.rc = keepR[i]; });
              return txt.trim().split('\\n').slice(1).join(' | '); })()""")))
            errors.append("manifest: " + json.dumps({k: v for k, v in json.loads([f for f in xb if f["name"] == "manifest.json"][0]["text"]).items() if k in ("schema_version", "vocabularies")})[:400])
            errors.append("map view background territories (map view, study scope): " + str(js2("document.querySelectorAll('#mv-map svg > path').length")))
            for k in ("map", "territories"): js2(f"document.querySelector('#mv-legend [data-mvlayer={k}]').click()"); pg.wait_for_timeout(1200)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_carto_ta_suburbs.png"))
            errors.append("carto: layout " + js2("MAPV.layout") + ", rects " + str(js2("document.querySelectorAll('#mv-glyph rect').length")) + ", basemap paths " + str(js2("document.querySelectorAll('#mv-map svg > path').length")) + ", names " + str(js2("[...document.querySelectorAll('#mv-map title,#mv-map text')].some(t => /Taup|Tauranga|Acacia/.test(t.textContent))")))
            js2("document.querySelector('#mv-legend [data-mvscope=all]').click()"); pg.wait_for_timeout(1200)
            js2("document.querySelector('#mv-legend [data-mvlayer=suburbs]').click()"); pg.wait_for_timeout(1200)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_carto_all_ta.png"))
            pg.evaluate(open(os.path.join(os.path.dirname(__file__), "nz_tas.js")).read()); pg.wait_for_timeout(2000)
            js2("document.querySelector('#mv-legend [data-mvlayer=suburbs]').checked || 0"); pg.wait_for_timeout(100)
            js2("document.querySelector('#mv-legend [data-mvfill=income]').dispatchEvent(new MouseEvent('click', {bubbles: true, ctrlKey: true}))"); pg.wait_for_timeout(1500)
            errors.append("second statistic: " + str(js2("MAPV.fill2")) + ", orange edges " + str(js2("[...document.querySelectorAll('#mv-glyph rect')].filter(r => /^(#(fd|e6|a6)|rgb)/.test(r.getAttribute('stroke') || '')).length")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_second_stat.png"))
            js2("document.querySelector('#mv-legend [data-mvlayer=suburbs]').click()"); pg.wait_for_timeout(1200)
            js2("document.querySelector('#mv-legend [data-mvfill=owner]').dispatchEvent(new MouseEvent('click', {bubbles: true, ctrlKey: true}))"); pg.wait_for_timeout(1500)
            errors.append("third statistic: " + str(js2("MAPV.fill2 + ' / ' + MAPV.fill3")) + ", green areas " + str(js2("[...document.querySelectorAll('#mv-glyph rect')].filter(r => /^#(e5|a1|74|31|00|dd)/.test(r.getAttribute('fill') || '')).length")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_third_stat.png"))
            lv = lambda: str(js2("[...document.querySelectorAll('#mv-legend tr[data-mvlv]')].map(r => r.dataset.mvlv + '=' + (r.querySelector('[data-mvlvchip] span') ? r.querySelector('[data-mvlvchip] span').textContent : '-') + (r.classList.contains('off') ? '(hidden)' : '')).join(', ')"))
            errors.append("levels: " + lv())
            pg.drag_and_drop("#mv-legend [data-mvlvchip=fill]", "#mv-legend tr[data-mvlv=edge]"); pg.wait_for_timeout(1500)
            errors.append("after dragging fill onto edge (swap): " + lv())
            pg.drag_and_drop("#mv-legend [data-mvstat=income]", "#mv-legend tr[data-mvlv=size]"); pg.wait_for_timeout(1500)
            errors.append("after dragging income onto size: " + lv())
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_display_table.png"))
            js2("document.querySelector('#mv-legend').scrollTop = 0"); el = pg.query_selector("#mv-legend"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_display_legend.png"))
            pg.drag_and_drop("#mv-legend [data-mvlvchip=size]", "#mv-legend [data-mvpalette] [data-mvcat]"); pg.wait_for_timeout(1200)
            js2("document.querySelector('#mv-legend [data-mvlvclear=wsa]') && document.querySelector('#mv-legend [data-mvlvclear=wsa]').click()"); pg.wait_for_timeout(1200)
            js2("document.querySelector('#mv-legend [data-mvlvtoggle=edge]').click()"); pg.wait_for_timeout(1200)
            errors.append("after removing size, clearing wsa, hiding edge: " + lv() + ", stroked suburb rects " + str(js2("[...document.querySelectorAll('#mv-glyph rect')].filter(r => r.getAttribute('stroke') && r.getAttribute('stroke') !== 'none' && r.getAttribute('fill') !== 'none').length")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_levels_hidden.png"))
            js2("(() => { const x = document.querySelector('#mv-legend [data-mvscheme=fill]'); x.value = 'purples'; x.dispatchEvent(new Event('change', {bubbles: true})); })()"); pg.wait_for_timeout(1200)
            errors.append("scheme: fill " + str(js2("RAMP[4]")) + ", edge " + str(js2("ORANGE[4]")) + ", purple suburbs " + str(js2("[...document.querySelectorAll('#mv-glyph rect')].filter(r => /^(#(54|75|9e|bc|ef)|rgb\\((84|117|158|188|239))/.test(r.getAttribute('fill') || '')).length")))
            js2("(() => { for (const [k, v] of [['fill|c', '#ff0000'], ['fill|a', '0.4']]) { const x = document.querySelector('#mv-legend [data-mvnull=\"' + k + '\"]'); if (x) { x.value = v; x.dispatchEvent(new Event('change', {bubbles: true})); } } })()"); pg.wait_for_timeout(1200)
            errors.append("null fill set: " + str(js2("nullCol('fill')")) + ", inputs " + str(js2("document.querySelectorAll('#mv-legend [data-mvnull]').length")) + ", drawn " + str(js2("[...document.querySelectorAll('#mv-glyph rect')].filter(r => (r.getAttribute('stroke') || '') === 'rgba(255,0,0,0.4)').length")) + ", null fill " + str(js2("nullCol('fill')")))
            js2("(() => { delete MSTYLE.nulls; store.set('map-style', JSON.stringify(MSTYLE)); })()")
            js2("(() => { const x = document.querySelector('#mv-legend [data-mvscheme=fill]'); x.value = 'blues'; x.dispatchEvent(new Event('change', {bubbles: true})); })()"); pg.wait_for_timeout(800)
            js2("document.querySelector('#mv-legend [data-mvlvpick=wsa]').click()"); pg.wait_for_timeout(600)
            errors.append("picker chips in wsa: " + str(js2("document.querySelectorAll('#mv-legend [data-mvlvset^=\"wsa|\"]').length")))
            js2("document.querySelector('#mv-legend').scrollTop = 0"); el = pg.query_selector("#mv-legend"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_level_picker.png"))
            js2("document.querySelector('#mv-legend [data-mvlvset=\"wsa|owner\"]').click()"); pg.wait_for_timeout(1200)
            js2("document.querySelector('#mv-legend [data-mvlvscale=owner][data-mvscale=log]').click()"); pg.wait_for_timeout(1200)
            errors.append("after picking owner + log: " + lv() + ", scale " + str(js2("JSON.stringify(MAPV.scaleOf)")) + ", log " + str(js2("scaleFor(fillOf('owner')).log")))
            js2("document.querySelector('#mv-legend [data-mvlvtoggle=edge]').click()"); pg.wait_for_timeout(1200)
            js2("document.querySelector('#mv-legend [data-mvlayer=suburbs]').click()"); pg.wait_for_timeout(800)
            js2("document.querySelector('#mv-legend [data-mvlvclear=edge]') && document.querySelector('#mv-legend [data-mvlvclear=edge]').click()"); pg.wait_for_timeout(1200)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_carto_nz.png"))
            js2("document.querySelector('#mv-legend [data-mvtascale=log]').click()"); pg.wait_for_timeout(1500)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_carto_nz_log.png"))
            js2("(() => { MSTYLE.annot = ['c_thr', 'income']; const b = document.querySelector('#mv-legend [data-mvlabelmode=same]'); b && b.click(); })()"); pg.wait_for_timeout(1200)
            js2("(() => { const t = document.querySelector('#mv-legend [data-mvlabelpfx]'); if (t) { t.value = 'WSA '; t.dispatchEvent(new Event('change', {bubbles: true})); } })()"); pg.wait_for_timeout(1500)
            errors.append("annotation squares: " + str(js2("[...document.querySelectorAll('#mv-glyph rect')].filter(r => r.getAttribute('stroke-dasharray') === '2 1.5' || (r.nextElementSibling && /·/.test(r.nextElementSibling.textContent || ''))).length")))
            errors.append("labels: fixed " + str(js2("MSTYLE.labelFixed")) + ", prefix " + str(js2("JSON.stringify(MSTYLE.labelPrefix)")) + ", WSA labels " + str(js2("[...document.querySelectorAll('#mv-glyph text')].filter(t => /^WSA \\d/.test(t.textContent)).length")) + ", threshold notes " + str(js2("[...document.querySelectorAll('#mv-glyph text')].filter(t => /Charges · Threshold/.test(t.textContent)).length")) + ", c_thr stat " + str(js2("!!FILLS.find(x => x[0] === 'c_thr')")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_labels_annot.png"))
            js2("(() => { MSTYLE.annot = []; MSTYLE.labelPrefix = 'T'; store.set('map-style', JSON.stringify(MSTYLE)); document.querySelector('#mv-legend [data-mvscope=study]').click(); })()"); pg.wait_for_timeout(1500)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_study_labels.png"))
            g = pg.query_selector('#mv-map [data-mvdrag^="sq|"]'); bb = g and g.bounding_box()
            if bb: pg.mouse.move(bb["x"] + bb["width"] * 0.08, bb["y"] + bb["height"] * 0.92); pg.mouse.down(); pg.mouse.move(bb["x"] + 60, bb["y"] + bb["height"] + 30, steps=6); pg.mouse.up(); pg.wait_for_timeout(1200)
            errors.append("square drag saved: " + str(js2("Object.keys(posGet().sq).length")))
            g = pg.query_selector('#mv-map [data-mvdrag^="lab|"]'); bb = g and g.bounding_box()
            if bb: pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); pg.mouse.down(); pg.mouse.move(bb["x"] + bb["width"] / 2 - 50, bb["y"] + bb["height"] / 2, steps=6); pg.mouse.up(); pg.wait_for_timeout(1200)
            errors.append("label drag saved: " + str(js2("Object.keys(posGet().lab).length")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_dragged.png"))
            js2("document.querySelector('#mv-legend [data-mvposreset]').click()"); pg.wait_for_timeout(1200)
            errors.append("after reset: " + str(js2("Object.keys(posGet().sq).length + Object.keys(posGet().lab).length")))
            js2("document.querySelector('[data-tbopen=map]').click()"); pg.wait_for_timeout(1500)
            errors.append("table panel: " + str(js2("(() => { const p = document.querySelector('#tb-panel'), m = document.querySelector('#tb-main'); return p ? 'open, main preview ' + !!(m && m.querySelector('#tb-prev')) + ', options ' + p.querySelectorAll('[data-tb]').length : 'missing'; })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_tablepanel.png"))
            js2("(() => { const c = document.querySelector('[data-tb=onMap]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()"); pg.wait_for_timeout(1500)
            errors.append("table caption none: " + str(js2("(() => { const k = TSTYLE.alignCap, cap = mapTable().caption.split(':')[0] + ':'; const a = tbSVG().includes(cap); TSTYLE.alignCap = 'none'; const b = tbSVG().includes(cap); TSTYLE.alignCap = k; return 'with ' + a + ', none ' + b; })()")))
            errors.append("table rows: " + str(js2("""(() => { const k = JSON.parse(JSON.stringify(TSTYLE)); const firstRows = () => { const m = tbSVG().match(/font-weight="700" fill="#1a1a1a">([^<]+)</g) || []; return m.map((x) => x.replace(/.*>/, '')).join(','); };
              TSTYLE.transpose = true; TSTYLE.rowSort = 'id'; const head = /Provider/.test(tbSVG()), a = firstRows();
              TSTYLE.rowSort = 'custom'; TSTYLE.rowOrder = { 'map|t': tableRowLabels(tableParts('map').parts, TSTYLE).slice().reverse() }; const b = firstRows();
              TSTYLE.firstHead = 'Water provider'; const c = /Water provider/.test(tbSVG()); for (const x of Object.keys(TSTYLE)) delete TSTYLE[x]; Object.assign(TSTYLE, k);
              return 'Provider header ' + head + ', id order ' + a + ', custom ' + b + ', own header ' + c; })()""")))
            js2("(() => { TSTYLE.rowSort = 'custom'; const s = document.querySelector('[data-tbsort]'); if (s) { s.value = 'custom'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()"); pg.wait_for_timeout(500)
            for on in ("false", "true"):
                errors.append(f"preview follows order (map+table {on}): " + str(js2("""(async () => { TSTYLE.onMap = %s; TBP.show = 'auto'; tbPreview(); await new Promise((r) => setTimeout(r, 300));
                  const rd = async () => { const im = document.querySelector('#tb-prev'); const t = await (await fetch(im.src)).text(); const L = [...document.querySelectorAll('#tb-rows [data-tbrow]')].map((e) => e.dataset.tbrow); return L.map((l) => t.indexOf('>' + l.replace(/&/g, '&amp;') + '<')).join(','); };
                  const a = await rd(); const b = document.querySelector('#tb-rows [data-tbmove^="0|"]:not([disabled])'); if (b) b.click(); await new Promise((r) => setTimeout(r, 400)); const c = await rd(); TSTYLE.onMap = false; return 'positions of listed rows ' + a + ' -> after move ' + c; })()""" % on)))
            errors.append("row list: " + str(js2("(() => { const L = () => [...document.querySelectorAll('#tb-rows [data-tbrow]')].map((e) => e.dataset.tbrow).join(','); const a = L(); const b = document.querySelector('#tb-rows [data-tbmove^=\"0|\"]:not([disabled])'); if (b) b.click(); return a + ' -> ' + L(); })()")))
            js2("(() => { const s = document.querySelector('[data-tbsort]'); if (s) { s.value = 'id'; s.dispatchEvent(new Event('change', { bubbles: true })); } TSTYLE.rowOrder = {}; store.set('table-style', JSON.stringify(TSTYLE)); })()")
            errors.append("table notes: " + str(js2("(() => { const k = Object.assign({}, TSTYLE); const has = () => { const s = tbSVG(); return 'source ' + s.includes('Hammond (2026)') + ' notes ' + s.includes('unnamed and numbered'); }; const a = has(); TSTYLE.showSource = false; const b = has(); TSTYLE.showNotes = false; const c = has(); Object.assign(TSTYLE, k); return [a, b, c].join(' | ') + ', checkboxes ' + document.querySelectorAll('[data-tb=showSource],[data-tb=showNotes]').length; })()")))
            errors.append("table on map: " + str(js2("(() => { const s = mapSVGText(); return (s.match(/<svg/g) || []).length + ' svgs, ' + s.length + ' chars, download button ' + !!document.querySelector('[data-tbmapsave]'); })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_tablemap.png"))
            open(os.path.join(OUT, "map-with-table.svg"), "w").write(js2("mapSVGText()"))
            js2("(() => { const c = document.querySelector('[data-tb=onMap]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()"); pg.wait_for_timeout(800)
            for nm, setup in (("table-default", "{}"), ("table-above-transposed", "{ label: 'above', transpose: true, font: 'Georgia, serif', fs: 14 }")):
                open(os.path.join(OUT, nm + ".svg"), "w").write(js2(f"(() => {{ const keep = Object.assign({{}}, TSTYLE); Object.assign(TSTYLE, {setup}); const s = tbSVG(); Object.assign(TSTYLE, keep); return s; }})()"))
            open(os.path.join(OUT, "sample-narrow.svg"), "w").write(js2("""(() => { const keep = Object.assign({}, TSTYLE); Object.assign(TSTYLE, { label: 'above', maxColW: 110, headRot: '0', alignText: 'center', alignNum: 'center', alignHead: 'center', font: 'Georgia, serif', hfont: 'Arial, Helvetica, sans-serif' }); const s = tableSVG({ cap: 'Suburbs', head: ['Island', 'Suburb', 'Median household income ($)', 'Owner-occupied households (%)'], nums: [false, false, true, true],
              rows: [['North Island', 'Acacia Bay', '98200', '78'], ['North Island', 'Rangatira Park and surrounds', '86200', '84'], ['South Island', 'Hokitika', '58000', '66']], notes: [] }, { colour: (i, j, v) => j === 2 ? interp(RAMP, (v - 58000) / 40200) : null }); Object.assign(TSTYLE, keep); return s; })()"""))
            open(os.path.join(OUT, "sample-vertical.svg"), "w").write(js2("""(() => { const keep = Object.assign({}, TSTYLE); Object.assign(TSTYLE, { headRot: '90', barW: 40, maxColW: 90 }); const s = tableSVG({ cap: 'Suburbs', head: ['Island', 'Suburb', 'Median household income ($)', 'Owner-occupied households (%)'], nums: [false, false, true, true],
              rows: [['North Island', 'Acacia Bay', '98200', '78'], ['North Island', 'Rangatira Park', '86200', '84'], ['South Island', 'Hokitika', '58000', '66']], notes: [] }, { colour: (i, j, v) => j === 2 ? interp(RAMP, (v - 58000) / 40200) : null }); Object.assign(TSTYLE, keep); return s; })()"""))
            open(os.path.join(OUT, "sample-above.svg"), "w").write(js2("""(() => { const keep = Object.assign({}, TSTYLE); TSTYLE.label = 'above'; const s = tableSVG({ cap: 'Suburbs', head: ['Island', 'Suburb', 'Median household income ($)', 'Owner-occupied households (%)'], nums: [false, false, true, true],
              rows: [['North Island', 'Acacia Bay', '98200', '78'], ['North Island', 'Rangatira Park', '86200', '84'], ['South Island', 'Hokitika', '58000', '66']], notes: [] }, { colour: (i, j, v) => j === 2 ? interp(RAMP, (v - 58000) / 40200) : null }); Object.assign(TSTYLE, keep); return s; })()"""))
            js2("document.querySelector('[data-tbclose]') && document.querySelector('[data-tbclose]').click()"); pg.wait_for_timeout(800)
            # exploded regions: the regional council outlines stand in for territories (approximate NZTM), map layout
            keep_tas = js2("JSON.stringify(BATCH.tas || [])"); keep_layout = js2("MAPV.layers.has('map')")
            js2("""(() => { const P = ([lon, lat]) => [1600000 + (lon - 173) * 111320 * Math.cos(lat * Math.PI / 180), 10000000 + lat * 110574];
              BATCH.tas = nzRegions().map((r) => ({ code: 'R' + r.code, name: r.name, rc: r.name, prvdrs: [], geom: { coordinates: r.lonlat ? [] : r.rings.map(() => []) } }));
              const R = ((typeof STATIC === 'object' && STATIC.nz_regions) || (D && D.nz_regions) || {}), q = R.q || 1000;
              BATCH.tas = (R.regions || []).map((g) => ({ code: 'R' + g.c, name: g.n, rc: g.n, prvdrs: [], geom: { coordinates: (g.r || []).map((r) => { const out = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; out.push(P([x / q, y / q])); } return [out]; }).filter((p) => p[0].length > 2 && p[0][0][0] > 1000000) } })).filter((t) => t.geom.coordinates.length);
              MAPV.layers.add('map'); MAPV.layout = 'geo'; MSTYLE.explode = true; MSTYLE.exDist = 0.35; MSTYLE.exEqual = 0; MSTYLE.exScale = 1; MSTYLE.exCentre = 'nz'; MSTYLE.exOutline = '#5b6470'; MSTYLE.exOutlineW = 1; MAPV.exKey = ''; })()""")
            js2(f"(() => {{ const demo = JSON.parse({json.dumps('__K__')}); }})()".replace("__K__", "[]"))
            js2(f"BATCH.tas.push(...JSON.parse({json.dumps(keep_tas)}).map((t) => ({{ ...t, rc: 'Waikato Region' }})))")
            js2("drawDataMap()"); pg.wait_for_timeout(2500)
            errors.append("explode blow-up: " + str(js2("(() => { const s = document.querySelector('#mv-map svg'), R = MAPV.exR; return 'glyphs ' + s.querySelectorAll('#mv-glyph > *').length + ', blow-ups ' + R.blows.length + (R.blows[0] ? ' scale x' + R.blows[0].s.toFixed(1) : '') + ', ghost is base only ' + !!s.querySelector('#mvx-view > use[href=\"#mv-base\"]') + ', names ' + s.querySelectorAll('#mvx-labs text').length + ', More settings row ' + !!document.querySelector('[data-exset=exBlowScale]'); })()")))
            js2("(() => { const svg = document.querySelector('#mv-map svg'), B = MAPV.exR.blows[0]; setView(svg, [B.nb[0], B.nb[1], B.nb[2], B.nb[3]]); dynLayers(svg, BATCH.view.box); })()"); pg.wait_for_timeout(1500)
            errors.append("explode zoomed into blow-up: " + str(js2("(() => { const svg = document.querySelector('#mv-map svg'); return 'glyphs ' + svg.querySelectorAll('#mv-glyph > *').length + ', dots ' + svg.querySelectorAll('#mv-pres circle').length + ', px ' + (MAPV.exPx / exRawPx(svg, BATCH.view.box)).toFixed(3) + ' of the view, names ' + svg.querySelectorAll('#mvx-labs text').length; })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_exploded_zoom.png"))
            errors.append("explode several blow-ups: " + str(js2("""(() => { BATCH.tas.push({ code: 'X1', rc: 'Waikato Region', geom: { coordinates: [] } }, { code: 'X2', rc: 'Bay of Plenty Region', geom: { coordinates: [] } }, { code: 'X3', rc: 'Hawke\\'s Bay Region', geom: { coordinates: [] } });
              const keep = taOfSub; let n = 0; taOfSub = (s) => ['X1', 'X2', 'X3'][n++ % 3]; MAPV.exKey = ''; exApply(); taOfSub = keep; const R = MAPV.exR, nz = R.nzB;
              const ex = R.filter((r) => r.moves), lx = Math.min(...ex.map((r) => r.nb[0])), rx = Math.max(...ex.map((r) => r.nb[0] + r.nb[2]));
              const out = R.blows.map((b) => b.name + ' x' + b.s.toFixed(1) + ' w' + Math.round(b.nb[2] / 1000) + 'km' + (b.nb[0] >= rx ? ' right' : b.nb[0] + b.nb[2] <= lx ? ' left' : ' OVER THE MAP')).join('; '); const ov = R.blows.some((a, i) => R.blows.some((b, j) => j > i && a.nb[0] < b.nb[0] + b.nb[2] && b.nb[0] < a.nb[0] + a.nb[2] && a.nb[1] < b.nb[1] + b.nb[3] && b.nb[1] < a.nb[1] + a.nb[3]));
              BATCH.tas = BATCH.tas.filter((t) => !/^X/.test(t.code)); return out + ', overlapping ' + ov + ' | ' + R.blows.map((b) => b.name + ' nb ' + b.nb.map((v) => Math.round(v / 1000)).join(',') + ' pb ' + b.pb.map((v) => Math.round(v / 1000)).join(',')).join(' ; ') + ' | box ' + exBox(R).map((v) => Math.round(v / 1000)).join(','); })()""")))
            js2("(() => { const svg = document.querySelector('#mv-map svg'); setView(svg, exBox(MAPV.exR)); dynLayers(svg, BATCH.view.box); })()"); pg.wait_for_timeout(1200)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_exploded_multi.png"))
            open(os.path.join(OUT, "exploded-multi.svg"), "w").write(js2("mapSVGText()"))
            js2("(() => { MAPV.exKey = ''; })()"); js2("drawDataMap()"); pg.wait_for_timeout(1500)
            # drag a blow-up with Export settings open
            js2("openExport()"); pg.wait_for_timeout(1200)
            g = pg.query_selector("#mv-map [data-exdrag^='b|']")
            if g:
                bb = js2("(() => { const svg = document.querySelector('#mv-map svg'), m = svg.getScreenCTM(), B = MAPV.exR.blows[0].nb, p = svg.createSVGPoint(); p.x = B[0] + B[2] / 2; p.y = B[1] + B[3] / 2; const q = p.matrixTransform(m); return { x: q.x - 5, y: q.y - 5, width: 10, height: 10 }; })()")
                pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); pg.mouse.down(); pg.mouse.move(bb["x"] + bb["width"] / 2 - 60, bb["y"] + bb["height"] / 2 + 30, steps=6); pg.mouse.up(); pg.wait_for_timeout(1500)
                errors.append("explode drag: handles " + str(js2("document.querySelectorAll('#mv-map [data-exdrag]').length")) + ", saved " + str(js2("JSON.stringify(Object.keys(MSTYLE.exPos || {}))")) + ", reset button " + str(js2("!!document.querySelector('[data-exposreset]')")))
                js2("document.querySelector('[data-exposreset]') && document.querySelector('[data-exposreset]').click()"); pg.wait_for_timeout(800)
            else: errors.append("explode drag: no handles")
            js2("document.querySelector('[data-msclose]') && document.querySelector('[data-msclose]').click()"); pg.wait_for_timeout(800)
            errors.append("explode: " + str(js2("(() => { const s = document.querySelector('#mv-map svg'); return 'regions ' + exRegions().length + ', content in defs ' + !!s.querySelector('defs #mv-all') + ', copies ' + s.querySelectorAll('#mvx-view use').length + ', clips ' + s.querySelectorAll('clipPath').length + ', labels ' + s.querySelectorAll('#mvx-view text').length + ', view ' + s.getAttribute('viewBox').split(' ').map((v) => Math.round(v / 1000)).join(','); })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_exploded.png"))
            open(os.path.join(OUT, "exploded-default.svg"), "w").write(js2("mapSVGText()"))
            js2("(() => { MSTYLE.exCentre = 'island'; MSTYLE.exSizeBy = 'sections'; MSTYLE.exGhost = 0.25; })()"); js2("drawDataMap()"); pg.wait_for_timeout(2000)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_exploded_island.png"))
            open(os.path.join(OUT, "exploded-export.svg"), "w").write(js2("mapSVGText()"))
            js2("(() => { Object.assign(MSTYLE, { exPieces: 'study', exPlace: 'right', exShape: 'box', exScale: 1, exInsetH: 0.5, exDist: 0.35, exSizeBy: 'none' }); })()"); js2("drawDataMap()"); pg.wait_for_timeout(2000)
            errors.append("explode inset: " + str(js2("(() => { const R = exRegions(), r = R[0]; return R.length + ' piece ' + r.name + ', scale x' + r.s.toFixed(1) + ', to the right ' + (r.nb[0] > R.nzB[0] + R.nzB[2]); })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_exploded_inset.png"))
            open(os.path.join(OUT, "exploded-inset.svg"), "w").write(js2("mapSVGText()"))
            errors.append("explode size by sections: " + str(js2("""(() => { Object.assign(MSTYLE, { exPieces: 'regions', exPlace: 'radial', exShape: 'outline', exSizeBy: 'sections' }); BATCH.tas.push({ code: 'X1', rc: 'Waikato Region', geom: { coordinates: [] } }, { code: 'X2', rc: 'Bay of Plenty Region', geom: { coordinates: [] } });
              const keep = taOfSub; let n = 0; taOfSub = (s) => (n++ % 2 ? 'X1' : 'X2'); const R = exRegions(); taOfSub = keep; BATCH.tas = BATCH.tas.filter((t) => !/^X/.test(t.code));
              return R.filter((r) => r.dens).map((r) => r.name + ' density ' + (r.dens * r.dens * 1e6).toFixed(2) + '/km2, factor ' + r.sf.toFixed(2) + ', drawn x' + r.s.toFixed(2)).join('; ') + ' | others x' + R.find((r) => !r.dens).s.toFixed(2); })()""")))
            js2(f"(() => {{ MSTYLE.explode = false; Object.assign(MSTYLE, {{ exCentre: 'nz', exScale: 1, exGhost: 0.15, exDist: 0.35, exEqual: 0, exSizeBy: 'none', exPieces: 'regions', exPlace: 'radial', exShape: 'outline' }});  }})()")
            js2(f"(() => {{ BATCH.tas = JSON.parse({json.dumps(keep_tas)}); if (!{json.dumps(keep_layout)}) MAPV.layers.delete('map'); MAPV.exKey = ''; }})()"); js2("drawDataMap()"); pg.wait_for_timeout(1500)
            # map view zoomed to ~10 km: suburb names readable (not a halo only), pools one dot each
            js2("(() => { MAPV.layers.add('map'); MSTYLE.explode = false; MAPV.labels = true; MSTYLE.labelSize = 3; MAPV.pres.add('pools'); MAPV.pres.add('green'); })()"); js2("drawDataMap()"); pg.wait_for_timeout(1500)
            js2("(() => { const svg = document.querySelector('#mv-map svg'), c = centroid(allSubs()[0].s); setView(svg, [c[0] - 5000, -c[1] - 3500, 10000, 7000]); dynLayers(svg, BATCH.view.box); })()"); pg.wait_for_timeout(2500)
            js2("dynLayers(document.querySelector('#mv-map svg'), BATCH.view.box)"); pg.wait_for_timeout(800)
            errors.append("map labels and dots at 10 km: " + str(js2("(() => { const t = [...document.querySelectorAll('#mv-lab text')], h = t.map((e) => e.getBoundingClientRect().height).filter((v) => v > 0); const pools = document.querySelectorAll('#mv-pres circle, #mv-map circle[fill=\"' + PRES.pools[1] + '\"]').length; return t.length + ' names, smallest ' + (h.length ? Math.min(...h).toFixed(1) : '-') + ' px tall; pool/garden dots ' + document.querySelectorAll('#mv-map circle').length; })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_map_labels.png"))
            js2("(() => { const svg = document.querySelector('#mv-map svg'), c = [_cx0, _cy0]; })()".replace("_cx0", "0").replace("_cy0", "0"))
            js2("(() => { const svg = document.querySelector('#mv-map svg'), d = rgData(allSubs()[0].k), p = (d.pools || [])[0] || { x: centroid(allSubs()[0].s)[0], y: centroid(allSubs()[0].s)[1] }; setView(svg, [+p.x - 2000, -p.y - 1400, 4000, 2800]); dynLayers(svg, BATCH.view.box); })()"); pg.wait_for_timeout(2000)
            js2("dynLayers(document.querySelector('#mv-map svg'), BATCH.view.box)"); pg.wait_for_timeout(800)
            errors.append("map dots at 4 km: " + str(js2("(() => { const c = [...document.querySelectorAll('#mv-pres circle')]; return 'level ' + zoomLevel(BATCH.view.box, svgPx(document.querySelector('#mv-map svg'), BATCH.view.box)) + ', dots ' + c.length + ', pools loaded ' + ((rgData(allSubs()[0].k).pools || []).length) + ', note: ' + MAPV.note; })()")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_map_dots.png"))
            hp = os.path.join(OUT, "interactive-map.html"); open(hp, "w").write(js2("interactiveHTML('map')"))
            r = js2("""(async () => { const f = document.createElement('iframe'); f.id = 'ihtml'; f.style.cssText = 'position:fixed;left:0;top:0;width:1100px;height:800px;z-index:9999;background:#fff;border:0'; f.srcdoc = interactiveHTML('map'); document.body.appendChild(f);
              await new Promise((r) => f.onload = r); await new Promise((r) => setTimeout(r, 400)); const d = f.contentDocument, s = d.getElementById('map'), v0 = s.getAttribute('viewBox');
              d.getElementById('zi').click(); const v1 = s.getAttribute('viewBox'); d.getElementById('rs').click(); const v2 = s.getAttribute('viewBox');
              const el = s.querySelector('[data-tip]'), bb = el && el.getBoundingClientRect(); if (el) el.dispatchEvent(new f.contentWindow.PointerEvent('pointermove', { bubbles: true, clientX: bb.x + bb.width / 2, clientY: bb.y + bb.height / 2 }));
              const tip = d.getElementById('tip');
              return 'tips ' + s.querySelectorAll('[data-tip]').length + ', titles left ' + s.querySelectorAll('title').length + ', zoom ' + (v0 !== v1) + ', reset ' + (v2 === v0) + ', hover shows ' + (tip.style.display === 'block' ? JSON.stringify(tip.textContent.slice(0, 50)) : 'nothing') + ', footer ' + !!d.querySelector('footer p'); })()""")
            errors.append("interactive html: " + str(r))
            pg.screenshot(path=os.path.join(OUT, "interactive-map.png")); js2("document.getElementById('ihtml').remove()")
            js2(f"(() => {{ if (!{json.dumps(keep_layout)}) MAPV.layers.delete('map'); syncLayout(); }})()"); js2("drawDataMap()"); pg.wait_for_timeout(1500)
            errors.append("in-study statistic: " + str(js2("""(() => { const keepF = MAPV.fill, keepScope = MAPV.taScope, st = studyOf_(), keepTA = st.ta_codes.slice(); st.ta_codes = st.ta_codes.slice(0, 1); MAPV.taScope = 'study';
              const before = carto().cells.length; MAPV.fill = 'in_study'; const C = carto(), vals = C.cells.map((c) => c.v), on = studyStatOn(); const row = /Population/.test((() => { legendHTML(); return document.querySelector('#mv-legend').innerText; })());
              const grp = FILL_GROUP(fillOf('in_study')), inPal = [...MAPV.cats].includes('Study'), cols = new Set(C.cells.map((c) => colourOf(c.v, scaleFor(fillOf('in_study'))))).size;
              MAPV.fill = keepF; MAPV.taScope = keepScope; st.ta_codes = keepTA; legendHTML();
              return 'on ' + on + ', territories ' + before + ' -> ' + C.cells.length + ', in study ' + vals.filter((v) => v === 1).length + ', others ' + vals.filter((v) => v === 0).length + ', colours ' + cols + ', group ' + grp + ' in palette ' + inPal + ', population row ' + row; })()""")))
            js2("(() => { MAPV._kf = MAPV.fill; MAPV.fill = 'in_study'; })()"); js2("restyle(true)"); pg.wait_for_timeout(2000)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_in_study.png"))
            js2("(() => { MAPV.fill = MAPV._kf; })()"); js2("restyle(true)"); pg.wait_for_timeout(1500)
            errors.append("map tex: " + json.dumps(js2("(() => { const T = mapTable(); return texTable(T.caption, T.head, T.rows, T.nums, T.notes).split('\\n').slice(4, 9).join(' ⏎ ').slice(0, 400); })()")) + " | bib shown: " + str(js2("(bibOf(false, mapTable()).match(/^@misc\\{[^,]+/gm) || []).join(' ')")) + " | bib all: " + str(js2("(bibOf(true, {}).match(/^@misc/gm) || []).length")) + " | buttons " + str(js2("document.querySelectorAll('[data-texcopy],[data-bibcopy]').length")))
            errors.append("sources: " + str(js2("(() => { const o = document.querySelector('#ex-sources'); const c = o && o.nextElementSibling; return c ? c.querySelectorAll('li').length + ' items, bib link ' + !!c.querySelector('a[href$=\"citations.bib\"]') + ', region lines ' + c.querySelectorAll('[id^=src-rate-]').length : 'none'; })()")) + "; description cites bib: " + str(js2("autoFootnote().includes('citations.bib')")))
            errors.append("periods: " + str(js2("(() => { const k = MAPV.fill2; MAPV.fill2 = 'rain'; const t = periodsNote(false, statsInUse(), new Set(['imagery', 'rates'])); MAPV.fill2 = k; return t; })()")))
            js2("document.querySelector('#mv-legend [data-mvscope=all]').click()"); pg.wait_for_timeout(1200)
            js2("(() => { MSTYLE.annot = []; MSTYLE.labelFixed = false; MSTYLE.labelPrefix = 'T'; store.set('map-style', JSON.stringify(MSTYLE)); restyle(true); })()"); pg.wait_for_timeout(1200)
            # export settings, crop area, download
            js2("document.querySelector('#mv-map [data-msopen]').click()"); pg.wait_for_timeout(500)
            js2("(() => { const t = document.querySelector('#ms-panel [data-ms=title]'); t.value = 'Test export'; t.dispatchEvent(new Event('input', {bubbles: true})); const c = document.querySelector('#ms-panel [data-ms=bg]'); c.value = '#fff4e0'; c.dispatchEvent(new Event('input', {bubbles: true})); })()"); pg.wait_for_timeout(1500)
            fs0 = js2("(document.querySelector('#mv-glyph text') || {}).style ? document.querySelector('#mv-glyph text').getAttribute('transform') : null")
            js2("(() => { for (const [k, v] of [['labelSize', '2.5']]) { const t = document.querySelector('#ms-panel [data-ms=' + k + ']'); t.value = v; t.dispatchEvent(new Event('input', {bubbles: true})); } })()"); pg.wait_for_timeout(1500)
            errors.append("label font-size before/after: " + str(fs0) + " / " + str(js2("(document.querySelector('#mv-glyph text') || {}).style ? document.querySelector('#mv-glyph text').getAttribute('transform') : null")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_export_panel.png"))
            js2("document.querySelector('#ms-panel [data-mscrop]').click()"); pg.wait_for_timeout(800)
            bb = js2("(() => { const r = document.querySelector('#mv-map svg').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
            pg.mouse.move(bb[0] + bb[2] * 0.2, bb[1] + bb[3] * 0.2); pg.mouse.down(); pg.mouse.move(bb[0] + bb[2] * 0.7, bb[1] + bb[3] * 0.8, steps=6); pg.mouse.up(); pg.wait_for_timeout(500)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_export_crop.png"))
            js2("document.querySelector('[data-mscropdone]').click()"); pg.wait_for_timeout(500)
            with pg.expect_download() as dl: js2("document.querySelector('#ms-panel [data-msdownload]').click()")
            path = os.path.join(OUT, "export.svg"); dl.value.save_as(path); txt = open(path).read()
            errors.append("legend layout: " + str(js2("""(() => { const svg = document.querySelector('#mv-map svg'), keep = MSTYLE.legendSize, out = [];
              if (!MAPV.fill2) MAPV.fill2 = 'income'; if (!MAPV.fill3) MAPV.fill3 = 'owner';
              for (const ls of [13, 28, 44]) { MSTYLE.legendSize = ls; const D = exportDecor(vbOf(svg), 1600);
                const rs = [...D.leg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)"/g)].map((m) => [+m[1], +m[2], +m[3]]);
                const ys = [...new Set(rs.map((r) => r[1]))]; let ok = true;
                for (const y of ys) { const row = rs.filter((r) => r[1] === y).sort((a, b) => a[0] - b[0]); for (let i = 1; i < row.length; i++) if (row[i][0] < row[i - 1][0] + row[i - 1][2]) ok = false; }
                out.push(ls + 'px: ' + rs.length + ' bars, ' + ys.length + ' row(s), no overlap ' + ok + ', bottom ' + Math.round(D.bottom)); }
              MSTYLE.legendSize = keep; return out.join(' | '); })()""")))
            errors.append(f"svg export: {len(txt)} bytes, title {'Test export' in txt}, vars left {'var(--' in txt}, crop overlay left {'ms-crop' in txt}, rects {txt.count('<rect')}")
            errors.append(f"export: description left out {'Sources:' not in txt}, title scaled {'scale(' in txt and 'Test export' in txt}; preview on map: {js2('document.querySelectorAll(\'#ms-decor text\').length')} texts; description under map: {str(js2('(document.querySelector(\'#mv-foot\') || {}).value || \'\''))[:80]}")
            errors.append("territory size field: " + str(js2("!!document.querySelector('[data-ms=taSizeK]')")))
            js2("document.querySelector('[data-tgopen]').click()"); pg.wait_for_timeout(1500)
            with pg.expect_download() as dl: js2("document.querySelector('[data-tgdownload]').click()")
            path = os.path.join(OUT, "radars.svg"); dl.value.save_as(path); txt = open(path).read()
            errors.append(f"radar export: {len(txt)} bytes, slots {txt.count('stroke-width=\"2.6\"')}, vars left {'var(--' in txt}")
            errors.append("target panel: " + str(js2("(() => { const p = document.querySelector('#tg-panel'); return p ? 'open, preview svg ' + !!p.querySelector('#tg-prev svg') + ', stat boxes ' + p.querySelectorAll('[data-tgstat]').length + ', area boxes ' + p.querySelectorAll('[data-tgarea]').length + ', note gone ' + !/slot in every wedge/.test(p.innerHTML) : 'missing'; })()")))
            errors.append("target edges: " + str(js2("(() => { const T = tgOpt(), k = Object.assign({}, T), cnt = () => { const s = miniTarget(100, 100, 50, [0.3, 0.7, 0.5], '#1b9e77', {}); return (s.match(/stroke-width=\"2.4\"/g) || []).length + ' edges, ring ' + /r=\"50\"/.test(s) + ', red ' + s.includes('#ff0000'); }; const a = cnt(); T.edgeMode = 'colour'; T.edgeColour = '#ff0000'; const b = cnt(); T.edgeMode = 'none'; T.ringMode = 'none'; const c = cnt(); for (const x of Object.keys(T)) delete T[x]; Object.assign(T, k); return [a, b, c].join(' | ') + ', selects ' + document.querySelectorAll('[data-tg=edgeMode],[data-tg=ringMode]').length; })()")))
            errors.append("territory size: " + str(js2("(() => { const k = MSTYLE.taSizeK; const A = carto(); MSTYLE.taSizeK = 1.5; const B = carto(); MSTYLE.taSizeK = k; const c0 = A.cells[0], c1 = B.cells.find((c) => c.code === c0.code); const ctr = (c) => [c.r[0] + c.r[2] / 2, c.r[1] + c.r[3] / 2].map((v) => Math.round(v)); return 'side x' + (c1.r[2] / c0.r[2]).toFixed(2) + ', centre kept ' + (ctr(c0).join() === ctr(c1).join()) + ', frame kept ' + (A.bbox.map(Math.round).join() === B.bbox.map(Math.round).join()) + ''; })()")))
            js2("(() => { const t = document.querySelector('#tg-panel [data-tg=title]'); t.value = 'Target header'; t.dispatchEvent(new Event('input', {bubbles: true})); })()"); pg.wait_for_timeout(1200)
            errors.append("mini targets on map: " + str(js2("document.querySelectorAll('#mv-tg [data-mvdrag^=\"tg|\"]').length")))
            g = pg.query_selector('#mv-tg [data-mvdrag^="tg|"]'); bb = g and g.bounding_box()
            if bb: pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); pg.mouse.down(); pg.mouse.move(bb["x"] + bb["width"] / 2 + 40, bb["y"] + bb["height"] / 2 + 20, steps=6); pg.mouse.up(); pg.wait_for_timeout(1200)
            js2("(() => { MSTYLE.annot = ['owner', 'income']; store.set('map-style', JSON.stringify(MSTYLE)); restyle(); })()"); pg.wait_for_timeout(1500)
            errors.append("scale pickers: " + str(js2("document.querySelectorAll('#tg-panel [data-tgscale]').length")))
            js2("(() => { const x = document.querySelector('#tg-panel [data-tgscale=lot]'); if (x) { x.value = 'log'; x.dispatchEvent(new Event('change', {bubbles: true})); } })()"); pg.wait_for_timeout(1200)
            errors.append("scale set: " + str(js2("JSON.stringify(tgOpt().scales)")))
            errors.append("scheme pickers: " + str(js2("document.querySelectorAll('#tg-panel [data-tgscheme]').length")))
            js2("(() => { const x = document.querySelector('#tg-panel [data-tgscheme=separate]'); if (x) { x.value = 'purples'; x.dispatchEvent(new Event('change', {bubbles: true})); } })()"); pg.wait_for_timeout(1500)
            errors.append("scheme set: " + str(js2("JSON.stringify(tgOpt().schemes)")) + ", key swatches in preview " + str(js2("(document.querySelector('#tg-prev svg') || {innerHTML: ''}).innerHTML.split('tgk').length - 1")) + ", purples at 0.8 -> " + str(js2("interp(SCHEMES.purples[1], 0.8)")))
            svgt = js2("'<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"-80 -80 160 160\" width=\"480\" height=\"480\"><rect x=\"-80\" y=\"-80\" width=\"160\" height=\"160\" fill=\"#fff\"/>' + miniTarget(0, 0, 60, [1, 0.5, 0.2, 0.8, null], '#888', { wedgeRamps: [SCHEMES.blues[1], SCHEMES.oranges[1], SCHEMES.purples[1], SCHEMES.viridis[1], null], wedgeLabels: ['A','B','C','D','E'] }) + '</svg>'")
            open(os.path.join(OUT, "wedge_gradient.svg"), "w").write(svgt)
            errors.append("radial gradients: " + str(svgt.count("<radialGradient")))
            errors.append("wedge colour drawing: " + str(js2("(() => { const h = miniTarget(0, 0, 50, [0.5, 0.7, 0.3], '#123456', { wedgeCols: [col2(90000), null, col3(70)] }); return [(h.match(/fill=\"([^\"]+)\" fill-opacity=\"1\"/g) || []).length + ' solid legend wedges', 'income 90k -> ' + col2(90000), 'owner 70% -> ' + col3(70), (h.match(/fill=\"#123456\" fill-opacity=\"0\\.35\"/g) || []).length + ' area-colour wedge'].join('; '); })()")))
            errors.append("wedge legend colours: " + str(js2("(() => { const T = targetData(); return T.wcols.map(r => r.filter(Boolean).length).join(',') + ' coloured wedges per area; levels ' + ['fill','edge','wsa'].map(id => id + '=' + LV(id).get()).join(' '); })()")))
            nt = lambda: js2("[...document.querySelectorAll('#mv-glyph text')].filter(t => /·/.test(t.textContent)).length")
            a0 = nt(); js2("(() => { MSTYLE.annotShow = false; restyle(true); })()"); pg.wait_for_timeout(1500)
            errors.append("header hide: map export " + str(js2("(() => { const k = [MSTYLE.title, MSTYLE.titleShow]; MSTYLE.title = 'Head X'; MSTYLE.titleShow = false; const a = exportDecor([0, 0, 1000, 800], 1600).head.includes('Head X'); MSTYLE.titleShow = true; const b = exportDecor([0, 0, 1000, 800], 1600).head.includes('Head X'); MSTYLE.title = k[0]; MSTYLE.titleShow = k[1]; return 'hidden ' + !a + ', shown ' + b; })()"))
              + "; target " + str(js2("(async () => { const T = tgOpt(), k = [T.title, T.titleShow]; T.title = 'Head Y'; T.titleShow = false; const a = (await targetSVG()).out.includes('Head Y'); T.titleShow = true; const b = (await targetSVG()).out.includes('Head Y'); T.title = k[0]; T.titleShow = k[1]; return 'hidden ' + !a + ', shown ' + b; })()")))
            errors.append(f"annotations toggle: shown {a0} -> hidden {nt()}; still chosen " + str(js2("JSON.stringify(MSTYLE.annot)")) + "; targets " + str(js2("document.querySelectorAll('#mv-tg [data-mvdrag^=\"tg|\"]').length")) + "; target stats " + str(js2("radarStats().map(f => f[0]).slice(0, 2).join(',')")))
            js2("(() => { MSTYLE.annotShow = true; restyle(true); })()"); pg.wait_for_timeout(1200)
            errors.append("annotation id order: " + str(js2("(() => { const g = [...document.querySelectorAll('#mv-glyph text')].map(t => t.textContent).filter(t => /^\\[[A-Z]+\\]/.test(t)); return g.slice(0, 4).map(t => t.match(/^\\[([A-Z]+)\\]/)[1]).join(','); })()")) + ", target order " + str(js2("radarStats().map(f => f[0]).join(',')")))
            errors.append("wedge labels: map " + str(js2("[...document.querySelectorAll('#mv-tg text')].map(t => t.textContent).slice(0, 6).join(',')")) + "; annotation ids " + str(js2("[...document.querySelectorAll('#mv-glyph text')].map(t => t.textContent).filter(t => /^\\[[A-Z]+\\]/.test(t)).slice(0, 2).join(' | ')")))
            js2("(() => { const x = document.querySelector('#tg-panel [data-tg=wedgeLabel]'); x.value = 'name'; x.dispatchEvent(new Event('change', {bubbles: true})); })()"); pg.wait_for_timeout(1500)
            errors.append("wedge names in file: " + str(js2("/Owner-occupied/.test(document.querySelector('#tg-prev svg').innerHTML)")) + ", on map " + str(js2("[...document.querySelectorAll('#mv-tg text')].map(t => t.textContent).slice(0, 3).join(',')")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_target_labels.png"))
            sc = lambda: js2("(() => { const t = [...document.querySelectorAll('#mv-glyph text')].find(t => /Owner-occupied/.test(t.textContent)); return t ? +(t.getAttribute('transform').match(/scale\\(([^)]+)\\)/) || [0, 0])[1] : 0; })()")
            a1 = sc(); js2("document.querySelector('[data-tgclose]').click()"); pg.wait_for_timeout(1000)
            js2("(() => { const x = document.querySelector('#mv-legend [data-mvannotsize]'); if (x) { x.value = '2'; x.dispatchEvent(new Event('change', {bubbles: true})); } })()"); pg.wait_for_timeout(1500)
            errors.append(f"annotation size x2: scale {a1:.3g} -> {sc():.3g}; mini targets kept after closing: " + str(js2("document.querySelectorAll('#mv-tg [data-mvdrag^=\"tg|\"]').length")))
            with pg.expect_download() as dl: js2("downloadSVG()")
            path = os.path.join(OUT, "export_targets.svg"); dl.value.save_as(path); tx = open(path).read()
            errors.append(f"svg export with mini targets: {'#e9edf2' in tx}")
            js2("(() => { MSTYLE.annotSize = 1; tgOpt().onMap = false; store.set('map-style', JSON.stringify(MSTYLE)); restyle(true); })()"); pg.wait_for_timeout(1800)
            js2("document.querySelector('[data-tgopen]').click()"); pg.wait_for_timeout(1500)
            js2("(() => { MSTYLE.annot = []; store.set('map-style', JSON.stringify(MSTYLE)); })()")
            errors.append("mini target moved: " + str(js2("Object.keys(posGet().tg || {}).length")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_target_map.png"))
            errors.append("target header in preview: " + str(js2("!!document.querySelector('#tg-prev svg') && /Target header/.test(document.querySelector('#tg-prev svg').innerHTML)")))
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_target_panel.png"))
            js2("(() => { for (const k of ['title', 'subtitle']) { const t = document.querySelector('#tg-panel [data-tg=' + k + ']'); t.value = ''; t.dispatchEvent(new Event('input', {bubbles: true})); } })()"); pg.wait_for_timeout(1200)
            errors.append("headers cleared: " + str(js2("!/Target header|Test export/.test(document.querySelector('#tg-prev svg').innerHTML)")))
            js2("MSTYLE.radarTextSize = 30; MSTYLE.radarLegendSize = 24")
            js2("document.querySelector('[data-tgopen]').click()"); pg.wait_for_timeout(1500)
            with pg.expect_download() as dl: js2("document.querySelector('[data-tgdownload]').click()")
            dl.value.save_as(os.path.join(OUT, "radars_big.svg")); js2("MSTYLE.radarTextSize = 14; MSTYLE.radarLegendSize = 13; document.querySelector('[data-tgclose]') && document.querySelector('[data-tgclose]').click()")
            js2("(() => { const t = document.querySelector('[data-tgclose]'); if (t) t.click(); MSP.open = false; for (const k of Object.keys(MSTYLE)) delete MSTYLE[k]; Object.assign(MSTYLE, MSTYLE_DEFAULT); store.set('map-style', JSON.stringify(MSTYLE)); legendHTML(); })()"); pg.wait_for_timeout(800)
            js2("document.querySelector('#mv-legend [data-mvtascale=linear]').click(); BATCH.tas = window._tasKeep"); pg.wait_for_timeout(800)
            js2("document.querySelector('#mv-legend [data-mvlayer=map]').click()"); pg.wait_for_timeout(1500)
            el = pg.query_selector("#datamap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_map_ta.png"))
            for k in ("suburbs", "territories"): js2(f"document.querySelector('#mv-legend [data-mvlayer={k}]').click()"); pg.wait_for_timeout(800)
            js2("document.querySelector('#mv-legend [data-mvscope=study]').click()"); pg.wait_for_timeout(1500)
        if st == "explore" and pg.query_selector("#datamap"):   # one suburb selection: data map click, Ctrl+click, Region detail tab, table
            js = lambda q: pg.evaluate(q)
            pg.wait_for_timeout(1500)
            ids = js("[...new Set([...document.querySelectorAll('#mv-map [data-mvsub]')].map((e) => e.dataset.mvsub))].slice(0, 3)")
            if ids:
                js(f"document.querySelector('#mv-map [data-mvsub=\"{ids[0]}\"]').dispatchEvent(new MouseEvent('click', {{bubbles: true}}))"); pg.wait_for_timeout(1500)
                if len(ids) > 1: js(f"document.querySelector('#mv-map [data-mvsub=\"{ids[1]}\"]').dispatchEvent(new MouseEvent('click', {{bubbles: true, ctrlKey: true}}))"); pg.wait_for_timeout(1200)
                errors.append("selection after click + ctrl+click: " + str(js("subSelIds()")) + " outlined " + str(js("document.querySelectorAll('#mv-selx path').length")))
                el = pg.query_selector("#ex-overview"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_selection_datamap.png"))
            errors.append("data map toolbar has Region detail: " + str(js("!!document.querySelector('#mv-map .zmap > .row [data-extab2=region]')")))
            js("document.querySelector('#mv-map .zmap > .row [data-extab2=region]').click()"); pg.wait_for_timeout(2500)
            errors.append("region mode: data map gone " + str(js("!document.querySelector('#datamap')")) + ", region map " + str(js("!!document.querySelector('#rg-map svg')")) + ", back button " + str(js("!!document.querySelector('#rgmap [data-extab2=map]')")) + ", pools menu " + str(js("!!document.querySelector('#pt-menu')")) + ", overview kept " + str(js("document.body.innerText.includes('Regions in this study')")))
            el = pg.query_selector("#ex-overview"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_region_tab_selected.png"))
            errors.append("region tab: rg paths faded " + str(js("[...document.querySelectorAll('#rg-map [data-rgsub]')].filter((e) => e.getAttribute('fill-opacity') === '0.18').length")) + " of " + str(js("document.querySelectorAll('#rg-map [data-rgsub]').length")) + "; scope " + js("RGV.scope"))
            p0 = js("(document.querySelector('#rg-map [data-rgsub]') || {}).dataset ? document.querySelector('#rg-map [data-rgsub]').dataset.rgsub : null")
            if p0: js(f"document.querySelector('#rg-map [data-rgsub=\"{p0}\"]').dispatchEvent(new MouseEvent('click', {{bubbles: true}}))"); pg.wait_for_timeout(1200); errors.append("region map click selects: " + str(js("subSelIds()")))
            # the Suburbs table: sort, group (recolours the region map), Ctrl+click a row (adds to the selection), add to chart
            js("document.querySelector('[data-dt-sort=\"tbl-sub|LotSize\"]').click()"); pg.wait_for_timeout(300)
            js("document.querySelector('[data-dt-menu=\"tbl-sub|LotSize\"]').click()"); pg.wait_for_timeout(300)
            js("document.querySelector('#dt-gm').value='quantile'; document.querySelector('#dt-gn').value='3'; document.querySelector('#dt-ga').value='median'; document.querySelector('[data-dt-apply]').click()"); pg.wait_for_timeout(800)
            el = pg.query_selector('[data-dt="tbl-sub"]'); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_suburbs_grouped.png"))
            el = pg.query_selector("#rgmap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_map_grouped.png"))
            js("document.querySelector('[data-dt-ungroup=\"tbl-sub\"]').click()"); pg.wait_for_timeout(400)
            for sel in ['[data-dt-sort="tbl-sub|LotSize"]', '[data-dt-sort="tbl-sub|PercPool"]', '[data-dt-row^="tbl-sub|"]:not([data-dt-row="tbl-sub|' + str(p0) + '"])']:
                js(f"document.querySelector('{sel}').dispatchEvent(new MouseEvent('click', {{bubbles: true, ctrlKey: true}}))"); pg.wait_for_timeout(400)
            errors.append("after table ctrl+click: " + str(js("subSelIds()")))
            js("document.querySelector('[data-dt-chart=\"tbl-sub\"]').click()"); pg.wait_for_timeout(800)
            el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_chart_from_table.png"))
            js("SUBSEL.clear(); subSelChanged({keepRegion: true})"); pg.wait_for_timeout(1500)
        if st == "explore" and pg.query_selector("#ex-logx"):   # comparison scatter with log axes
            pg.click("#ex-logx"); pg.wait_for_timeout(300); pg.click("#ex-logy"); pg.wait_for_timeout(500)
            el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_compare_log.png"))
        if st == "explore" and pg.query_selector("#rg-map svg"):   # region map: boundaries on, zoom to the fake items, click a pool
            pg.evaluate("document.querySelector('[data-rgload=sec]').click()"); pg.wait_for_timeout(1200)
            pg.evaluate(f"setView(document.querySelector('#rg-map svg'), [{_cx - 150}, {-(_cy + 400)}, 500, 500])"); pg.wait_for_timeout(1200)
            el = pg.query_selector("#rgmap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_region_map.png"))
            errors.append("dot sizes (screen px, smallest): " + str(js2("(() => { const out = {}; for (const [k, sel] of [['region pools', '#rg-pres circle[data-pz]'], ['region gardens', '#rg-pres circle[data-sel^=garden]'], ['map dots', '#mv-map circle']]) { const d = [...document.querySelectorAll(sel)].map((c) => c.getBoundingClientRect().width).filter((w) => w > 0); out[k] = d.length ? d.length + ' dots, min ' + Math.min(...d).toFixed(1) : 'none'; } return JSON.stringify(out); })()")))
            pg.evaluate("store.set('metric', 'GardSize'); render()"); pg.wait_for_timeout(1500)
            pg.evaluate(f"setView(document.querySelector('#rg-map svg'), [{_cx - 150}, {-(_cy + 400)}, 500, 500])"); pg.wait_for_timeout(1000)
            el = pg.query_selector("#rgmap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_region_map_garden.png"))
            pg.evaluate("store.set('metric', 'PercPool'); render()"); pg.wait_for_timeout(1500)
            pg.evaluate(f"setView(document.querySelector('#rg-map svg'), [{_cx - 150}, {-(_cy + 400)}, 500, 500])"); pg.wait_for_timeout(800)
            d = pg.query_selector("#rg-map [data-pz=pool]")
            if d: pg.evaluate("document.querySelector('#rg-map [data-pz=pool]').dispatchEvent(new MouseEvent('click', {bubbles: true}))"); pg.wait_for_timeout(1500);
            el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_selected_item.png"))
            if d: errors.append("after pool click: " + pg.evaluate("document.querySelector('#rg-map svg').getAttribute('viewBox')"))
            # pools added by hand: tagging mode, a click on the map, then a found tag selected
            if pg.query_selector("#pt-add"):
                pg.evaluate("document.querySelector('#pt-add').click()"); pg.wait_for_timeout(300)
                bb = pg.evaluate("(() => { const r = document.querySelector('#rg-map svg').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
                pg.evaluate("document.querySelector('#rgmap').scrollIntoView()"); pg.wait_for_timeout(300)
                bb = pg.evaluate("(() => { const r = document.querySelector('#rg-map svg').getBoundingClientRect(); return [r.x + r.width / 3, r.y + r.height / 3]; })()")
                pg.mouse.click(bb[0], bb[1]); pg.wait_for_timeout(1200)
                vb0 = pg.evaluate("document.querySelector('#rg-map svg').getAttribute('viewBox')"); nt = pg.evaluate("(PT.tags[ptRegion()] || []).length")
                pg.mouse.move(bb[0], bb[1]); pg.mouse.down(button="middle"); pg.mouse.move(bb[0] + 80, bb[1] + 40, steps=5); pg.mouse.up(button="middle"); pg.wait_for_timeout(600)
                errors.append("middle-drag pan: viewBox changed " + str(vb0 != pg.evaluate("document.querySelector('#rg-map svg').getAttribute('viewBox')")) + ", tags added " + str(pg.evaluate("(PT.tags[ptRegion()] || []).length") - nt) + ", still adding " + str(pg.evaluate("PT.on")))
                el = pg.query_selector("#rgmap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_add_pool_map.png"))
                pg.evaluate("document.querySelector('#ex-compare').scrollIntoView({block: 'end'})"); pg.wait_for_timeout(200); el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_add_pool_queued.png"))
                errors.append("tags drawn: " + pg.evaluate("document.querySelectorAll('#rg-map [data-pt]').length + ' mode ' + PT.on"))
                pg.keyboard.press("Escape")
                if pg.query_selector("#rg-map [data-pt='7']"):
                    pg.evaluate("document.querySelector('#rg-map [data-pt=\"7\"]').dispatchEvent(new MouseEvent('click', {bubbles: true}))"); pg.wait_for_timeout(1500)
                    pg.evaluate("document.querySelector('#ex-compare').scrollIntoView({block: 'end'})"); pg.wait_for_timeout(200); el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_add_pool_found.png"))
                # Pools menu, progress bar, Validate pools (review) with the arrow keys
                # Gardens menu: garden dots at every zoom (minimum size), Validate gardens
                pg.evaluate("document.querySelector('#gd-menu').open = true"); pg.wait_for_timeout(300)
                errors.append("gardens menu: " + pg.evaluate("[...document.querySelectorAll('#gd-menu .card button')].map((b) => b.textContent.trim()).join(' | ')"))
                pg.evaluate("document.querySelector('#gd-dots').click()"); pg.wait_for_timeout(800)
                pg.evaluate("document.querySelector('#gd-menu').open = true"); pg.wait_for_timeout(300)
                el = pg.query_selector("#rgmap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_gardens_menu.png"))
                errors.append("garden dots: " + pg.evaluate("(() => { const d = [...document.querySelectorAll('#rg-pres circle[data-sel^=garden]')].map((c) => c.getBoundingClientRect().width); return d.length ? d.length + ' dots, min ' + Math.min(...d).toFixed(1) + ' px' : 'none'; })()"))
                pg.evaluate("document.querySelector('#gd-menu [data-rvtask=garden]').click()"); pg.wait_for_timeout(2000)
                errors.append("validate gardens: " + pg.evaluate("(() => { const c = document.querySelector('#ex-compare'); return RV.task + ' · ' + (c ? c.innerText.replace(/\\s+/g, ' ').slice(0, 160) : 'no pane'); })()"))
                el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_validate_gardens.png"))
                pg.evaluate("document.querySelector('#gd-dots') || 0"); pg.evaluate("RGV.gdots = false")
                pg.evaluate("document.querySelector('#pt-menu').open = true"); pg.wait_for_timeout(300)
                el = pg.query_selector("#rgmap"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_pools_menu.png"))
                pg.evaluate("document.querySelector('#rv-open').click()"); pg.wait_for_timeout(2000)
                pg.evaluate("document.querySelector('#ex-compare').scrollIntoView({block: 'end'})"); pg.wait_for_timeout(200)
                el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_validate_pools.png"))
                n0 = pg.evaluate("(RV.items[ptRegion()] || []).length"); pg.keyboard.press("ArrowRight"); pg.wait_for_timeout(1200)
                errors.append(f"review queue {n0} -> " + str(pg.evaluate("(RV.items[ptRegion()] || []).length")) + " tab " + pg.evaluate("SELV.tab"))
                el = pg.query_selector("#ex-compare"); el and el.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_validate_pools_undo.png"))
                pg.keyboard.press("Control+z"); pg.wait_for_timeout(1200)
                errors.append("after undo: " + str(pg.evaluate("(RV.items[ptRegion()] || []).length")) + " pos " + str(pg.evaluate("RV.pos")) + " undo left " + str(pg.evaluate("UNDO.length")))
        if st == "context" and pg.query_selector("[data-cx-row]"):   # suburb detail: click the first suburb row
            pg.click("[data-cx-row]"); pg.wait_for_timeout(800)
            pg.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_detail.png"), full_page=True)
            pg.click("[data-cx-close]"); pg.wait_for_timeout(300)
        if st == "context" and pg.query_selector("[data-cx-add]"):   # add a region from the database tree, tick data, chart it
            pg.evaluate("document.querySelectorAll('#cx-left details').forEach((d) => d.open = true)")
            pg.click("[data-cx-add]"); pg.wait_for_timeout(1500)
            pg.evaluate("document.querySelectorAll('#cx-left details').forEach((d) => d.open = true)")
            pg.click("[data-cx-all='census|2023']"); pg.wait_for_timeout(500)
            el = pg.query_selector("[data-cx-sel]"); el and el.click(); pg.wait_for_timeout(500)
            pg.screenshot(path=os.path.join(OUT, f"{i + 1:02d}_{st}_added.png"), full_page=True)
    br.close()
srv.shutdown()
open(os.path.join(OUT, "errors.txt"), "w").write("\n".join(errors))
print(len(errors), "console errors/warnings; see errors.txt")
