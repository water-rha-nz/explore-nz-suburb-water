"""nzsw worker CLI (docs/SPEC.md section 17).
  python -m nzsw.cli worker            claim and run queued jobs until none are runnable
  python -m nzsw.cli run <region> [--steps climate,census,publish]    run steps for one region directly
  python -m nzsw.cli enqueue <region> [--steps ...]                   queue a job (for cron: climate top-up)
One region per job; every external call goes through limits.Client; budgets live in api_usage."""
import time
import os
import hashlib
import argparse, datetime as dt, json, sys, traceback
from . import limits as L
from .db import connect, DbLedger, sync_rates
from .steps import STEPS
from . import steps as _steps
from . import prepare
STEPS = {**STEPS, **prepare.STEPS}
PREPARE_STEPS = ["linz", "imagery_index", "imagery", "census", "publish_new", "climate"]

DEFAULT_STEPS = ["climate", "census", "publish"]


# Public logs: the repository is public, so GitHub Actions logs are readable by anyone. There the worker prints only anonymous
# lines (a salted job token, step names, statuses and durations); full detail goes to job_runs, which only the job's owner
# and admins can read (row-level security).
PUBLIC = os.environ.get("GITHUB_ACTIONS") == "true"
_SALT = (os.environ.get("NZSW_LOG_SALT") or os.environ.get("SUPABASE_DB_URL") or "local").encode()


def token(x):
    """Anonymous, stable token for a job (salted with a secret, so it can't be matched to a region by guessing)."""
    return hashlib.sha256(_SALT + str(x).encode()).hexdigest()[:8]


def quiet(_msg):
    pass


def public(msg):
    print(msg, flush=True)


class Reporter:
    """Log function for a step that also reports to the app while the step runs: the latest lines, an optional progress
    fraction and a heartbeat, written to job_runs at most every few seconds."""
    def __init__(self, con, run_id, log, every=4.0):
        self.con, self.run_id, self.log, self.every, self.lines, self.frac, self.t = con, run_id, log, every, [], None, 0.0
    def __call__(self, msg):
        self.log(msg)
        self.lines = (self.lines + [f"{dt.datetime.now(dt.timezone.utc):%H:%M:%S} {msg}"])[-12:]
        self.flush()
    def progress(self, frac, msg=None):
        self.frac = None if frac is None else max(0.0, min(1.0, float(frac)))
        self(msg) if msg else self.flush()
    def flush(self, force=False):
        if not self.run_id or (not force and time.monotonic() - self.t < self.every):
            return
        self.t = time.monotonic()
        try:
            self.con.execute("update job_runs set detail=%s, progress=%s, updated_at=now() where id=%s", ("\n".join(self.lines), self.frac, self.run_id))
        except Exception:  # noqa: BLE001  (feedback must never break a run)
            pass


def run_steps(con, region, steps, job_id=None, log=print, params=None):
    sync_rates(con)
    # keys: the job creator's own keys (Vault) where set, else the project keys; budgets are counted per key owner
    _steps.USER_KEYS.clear()
    owners = {}
    SVC = {"linz": "linz_wfs", "statsnz_ade": "statsnz_ade", "statsnz_datafinder": "statsnz_datafinder", "openmeteo": "openmeteo"}
    if job_id:
        for name, service in SVC.items():
            r = con.execute("select key, owner from job_api_key(%s, %s)", (job_id, name)).fetchone()
            if r and r[0]:
                # budgets per key, not per person: a replaced key starts with its own daily budget. The ledger holds only a short
                # one-way fingerprint of the key, never the key
                _steps.USER_KEYS[name] = r[0]; owners[service] = f"{r[1]}:{hashlib.sha256(r[0].encode()).hexdigest()[:8]}"
    if owners:
        log(f"using the job creator's own keys for: {', '.join(sorted(owners))}")
    client = L.Client(ledger=DbLedger(con, owners), log=log)
    if con.execute("select count(*) from regions where id=%s", (region,)).fetchone()[0] != 1:
        raise ValueError(f"unknown region {region!r}")   # one region per run; no national/multi-region path exists
    results = {}
    done_before = set()
    if job_id:   # resuming a parked or requeued job: skip steps it already finished
        done_before = {r[0] for r in con.execute("select step from job_runs where job_id=%s and status='done'", (job_id,)).fetchall()}
    for s in steps:
        if s in done_before:
            (public(f"job {token(job_id or region)}: {s}: already done") if PUBLIC else log(f"[{region}] {s}: already done, skipped")); results[s] = dict(status="done", message="already done", seconds=0); continue
        if s not in STEPS:
            raise ValueError(f"unknown step {s!r} (available: {', '.join(STEPS)})")
        t0 = dt.datetime.now(dt.timezone.utc)
        run_id = con.execute("insert into job_runs (job_id, step, status) values (%s,%s,'running') returning id", (job_id, s)).fetchone()[0] if job_id else None
        rep = Reporter(con, run_id, log); prepare.NOTE = rep; prepare.PARAMS = params or {}
        try:
            msg = STEPS[s](con, client, region, rep)
            status = "done"
        except (L.QuotaExceeded, L.ServicePaused) as e:
            msg, status = str(e), "paused_quota"
        except prepare.Continue as e:
            msg, status = str(e), "queued"
        except L.RunTooLarge as e:
            msg, status = str(e), "failed"
            if PUBLIC: public(f"job {token(job_id or region)}: {s}: error RunTooLarge")
        except Exception as e:  # noqa: BLE001
            msg, status = f"{type(e).__name__}: {e}", "failed"
            (public(f"job {token(job_id or region)}: {s}: error {type(e).__name__}") if PUBLIC else log(traceback.format_exc(limit=3)))
        prepare.NOTE = None
        if run_id:
            try:
                con.execute("update job_runs set status=%s, finished_at=now(), log=%s, detail=%s, progress=%s, updated_at=now() where id=%s",
                            (status, msg[:4000], "\n".join(rep.lines), 1.0 if status == "done" else rep.frac, run_id))
            except Exception:  # noqa: BLE001  (progress columns not there yet: record the result anyway)
                con.execute("update job_runs set status=%s, finished_at=now(), log=%s where id=%s", (status, msg[:4000], run_id))
        results[s] = dict(status=status, message=msg, seconds=round((dt.datetime.now(dt.timezone.utc) - t0).total_seconds(), 1))
        if PUBLIC:
            public(f"job {token(job_id or region)}: {s}: {status} ({results[s]['seconds']:.0f} s)")
        else:
            log(f"[{region}] {s}: {status}: {msg}")
        if status != "done":
            return status, results   # 'queued' = out of run time: the next run continues from here
    return "done", results


def pool_diagnose(con):
    """Why validated pools are or aren't counted, per region with pools validated on the map, added by hand or found by a
    re-search: anonymous aggregates only (the region as a salted token; no coordinates, ids, labellers or file contents)."""
    regs = [r[0] for r in con.execute("""select distinct region_id from validation_items where task = 'pool' and grp in ('map', 'tag', 'retune') and region_id is not null
                                         union select distinct region_id from pool_tags""").fetchall()]
    labs = """(select item_id, label from validation_labels union all select c.item_id, r.label from review_chips c join review_labels r on r.token = c.token)"""
    for reg in regs:
        print(f"== region {token(reg)}")
        tags = con.execute("select status, coalesce(p.features ->> 'found_by', '-'), count(*) from pool_tags t left join pool_candidates p on p.id = t.candidate_id where t.region_id = %s group by 1, 2 order by 1, 2", (reg,)).fetchall()
        print("added by hand: " + ("; ".join(f"{s} / {fb}: {n}" for s, fb, n in tags) or "none"))
        rows = con.execute(f"""select p.features, p.area_m2, p.tool_pool, p.model_pool, p.p_model, v.grp,
                                      sum(case when l.label = 'pool' then 1 when l.label in ('not_pool', 'water') then -1 else 0 end) vote
                               from validation_items v join pool_candidates p on p.id = v.candidate_id join {labs} l on l.item_id = v.id
                               where v.task = 'pool' and v.region_id = %s group by p.id, v.grp""", (reg,)).fetchall()
        cal = {**prepare.POOL_CAL}
        c2 = con.execute("select c.calibration from imagery_captures c where c.id = (select imagery_captures[1] from regions where id = %s)", (reg,)).fetchone()
        rc = con.execute("select pool_calibration from regions where id = %s", (reg,)).fetchone()
        cal.update((c2 and c2[0]) or {}); base = dict(cal); cal.update((rc and rc[0]) or {})
        print("rules in use: " + ", ".join(f"{k} {v}" + (f" (capture {base[k]})" if base.get(k) != v else "") for k, v in cal.items()))
        for grp_name, sel in (("all", lambda g: True), ("map/tag/retune", lambda g: g in ("map", "tag", "retune"))):
            P = [r for r in rows if r[6] > 0 and sel(r[5])]; N = [r for r in rows if r[6] < 0 and sel(r[5])]
            if not P and not N: continue
            counted = sum(1 for r in P if (r[3] if r[3] is not None else r[2]))
            fp = sum(1 for r in N if (r[3] if r[3] is not None else r[2]))
            print(f"[{grp_name}] validated pools {len(P)}: counted {counted} ({100 * counted / max(1, len(P)):.0f}%), "
                  f"rejected by fixed rules {sum(1 for r in P if not r[2])}, rejected by learned check {sum(1 for r in P if r[3] is False)}, "
                  f"learned check overrode a rule pass {sum(1 for r in P if r[2] and r[3] is False)}; validated not-pools {len(N)}: counted {fp}")
            F = lambda r: r[0] if isinstance(r[0], dict) else json.loads(r[0] or "{}")
            rules = dict(pool_ndwi_min=lambda f, a: f.get("ndwi", 0) >= cal["pool_ndwi_min"], pool_g_min=lambda f, a: f.get("g", 0) >= cal["pool_g_min"],
                         pool_b_min=lambda f, a: f.get("b", 0) >= cal["pool_b_min"], solidity_min=lambda f, a: f.get("solidity", 0) >= cal["solidity_min"],
                         rectfill_min=lambda f, a: f.get("rectfill", 0) >= cal["rectfill_min"])
            rej = [r for r in P if not r[2]]
            if rej: print("   rules failed by the validated pools the fixed rules reject: " + ", ".join(f"{k} {sum(1 for r in rej if not fn(F(r), r[1]))}" for k, fn in rules.items()))
            def pct(xs):
                xs = sorted(x for x in xs if x is not None)
                return "-" if not xs else "/".join(f"{xs[min(len(xs) - 1, int(q * len(xs)))]:.2f}" if isinstance(xs[0], float) else str(xs[min(len(xs) - 1, int(q * len(xs)))]) for q in (0.1, 0.5, 0.9))
            feats = dict(ndwi=lambda f, a: float(f.get("ndwi", 0)), r=lambda f, a: int(f.get("r", 0)), g=lambda f, a: int(f.get("g", 0)), b=lambda f, a: int(f.get("b", 0)),
                         nir=lambda f, a: int(f.get("n", 0)), b_minus_r=lambda f, a: int(f.get("b", 0)) - int(f.get("r", 0)),
                         bright=lambda f, a: int((f.get("r", 0) + f.get("g", 0) + f.get("b", 0)) / 3), solidity=lambda f, a: float(f.get("solidity", 0)),
                         rectfill=lambda f, a: float(f.get("rectfill", 0)), area=lambda f, a: float(a or 0), p_model=None)
            for nm, S in (("pools counted", [r for r in P if (r[3] if r[3] is not None else r[2])]), ("pools missed", [r for r in P if not (r[3] if r[3] is not None else r[2])]), ("not-pools", N)):
                if S: print(f"   p10/p50/p90 {nm} (n={len(S)}): " + "; ".join(f"{k} {pct([fn(F(r), r[1]) for r in S]) if fn else pct([float(r[4]) if r[4] is not None else None for r in S])}" for k, fn in feats.items()))
        cands = con.execute("""select count(*), count(*) filter (where coalesce(p.human_pool, p.model_pool, p.tool_pool)), count(*) filter (where p.tool_pool), count(*) filter (where p.model_pool is not null)
                               from pool_candidates p join sections s on s.parcel_id = p.section_id where s.region_id = %s""", (reg,)).fetchone()
        print(f"candidates {cands[0]:,}: counted as pools (validation, else learned check, else rules) {cands[1]:,}, pass fixed rules {cands[2]:,}, scored by learned check {cands[3]:,}")
        for cap, applied, n_tr, n_te, m in con.execute("select m.capture_id, m.applied, m.n_train, m.n_test, m.metrics from pool_models m where m.capture_id in (select distinct capture_id from imagery_tiles where region_id = %s)", (reg,)).fetchall():
            m = m or {}; f2 = lambda v: "-" if v is None else f"{100 * v:.0f}%"
            print(f"learned check: applied {applied}, train {n_tr}, held back {n_te}; held-back precision/recall rules {f2(m.get('tool_precision'))}/{f2(m.get('tool_recall'))}, model {f2(m.get('model_precision'))}/{f2(m.get('model_recall'))}")


def requeue_stale(con, hours=3):
    """Jobs left 'running' by a run that was stopped (e.g. a timed-out GitHub job) with no activity for `hours` (longer than
    any run) are queued again; finished steps are skipped when they resume."""
    rows = con.execute("""update jobs j set status = 'queued', reason = 'queued again: the previous run stopped before finishing'
                          where j.status = 'running' and coalesce((select max(coalesce(r.updated_at, r.finished_at, r.started_at)) from job_runs r where r.job_id = j.id),
                                                                  j.created_at) < now() - make_interval(hours => %s)
                          returning j.id""", (hours,)).fetchall()
    return len(rows)


def worker(con, log=print, max_jobs=20):
    n = 0
    k = requeue_stale(con)
    if k:
        (public(f"{k} stalled job(s) queued again") if PUBLIC else log(f"{k} stalled job(s) queued again"))
    while n < max_jobs:
        row = con.execute("select id, type, region_id, params from claim_job()").fetchone()
        if not row or row[0] is None:
            log("no runnable jobs"); break
        jid, jtype, region, params = row
        steps = (params or {}).get("steps") or DEFAULT_STEPS
        (public(f"job {token(jid)}: started ({len(steps)} steps)") if PUBLIC else log(f"job {jid} ({jtype}) region={region} steps={steps}"))
        status, res = run_steps(con, region, steps, job_id=jid, log=log, params=params)
        when = None
        if status == "paused_quota":
            # daily budgets reset at midnight UTC (13:00 NZDT / 12:00 NZST): resume just after, not at an arbitrary time
            now = dt.datetime.now(dt.timezone.utc)
            when = (dt.datetime.combine(now.date() + dt.timedelta(days=1), dt.time(0, 2), dt.timezone.utc)).isoformat()
        con.execute("update jobs set status=%s, not_before=%s, reason=%s, counts=%s, finished_at=case when %s in ('done','failed') then now() end where id=%s",
                    (status, when, json.dumps({k: v["status"] for k, v in res.items()}), json.dumps(res), status, jid))
        if status == "queued":
            log("run time used up; remaining work continues on the next scheduled run"); break
        n += 1
    return n


def main(argv=None):
    ap = argparse.ArgumentParser(prog="nzsw")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("worker")
    for c in ("run", "enqueue"):
        p = sub.add_parser(c); p.add_argument("region"); p.add_argument("--steps", default=",".join(DEFAULT_STEPS))
    e = sub.add_parser("enqueue-published"); e.add_argument("--steps", default="climate,publish")
    sub.add_parser("pending")
    sub.add_parser("pool-diagnose")
    sub.add_parser("pools-rejudge")
    sub.add_parser("pool-study")
    pk = sub.add_parser("pool-pack"); pk.add_argument("--out", required=True); pk.add_argument("--n", type=int, default=180)
    pk.add_argument("--source", default="validated", choices=["validated", "uncertain", "households", "confident", "negatives", "negreg", "negshape", "negrandom"])
    pk.add_argument("--region", default=None, help="anonymous region token (negreg)")
    ph = sub.add_parser("pool-households-apply"); ph.add_argument("--spec", required=True)
    pa = sub.add_parser("pool-review-apply"); pa.add_argument("--spec", required=True)
    sub.add_parser("pools-score-all")
    rt = sub.add_parser("pool-retune-token"); rt.add_argument("--token", required=True)
    sub.add_parser("census-discover")
    sub.add_parser("census-ta")
    dd = sub.add_parser("pools-dedupe"); dd.add_argument("--apply", action="store_true")
    pf = sub.add_parser("pool-fine"); pf.add_argument("--spec", required=True, help="PACKID:1,2,3"); pf.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    con = connect()
    if a.cmd == "worker":
        worker(con, log=quiet if PUBLIC else print)
    elif a.cmd == "run":
        status, _ = run_steps(con, a.region, a.steps.split(","), log=quiet if PUBLIC else print)
        sys.exit(0 if status == "done" else 2)
    elif a.cmd == "enqueue":
        jid = con.execute("insert into jobs (type, region_id, params, status) values ('refresh', %s, %s, 'queued') returning id",
                          (a.region, json.dumps({"steps": a.steps.split(",")}))).fetchone()[0]
        print(f"queued job {token(jid) if PUBLIC else jid}")
    elif a.cmd == "pending":   # runnable jobs left (same rule as claim_job): the workflow then starts the next run itself
        n = con.execute("""select count(*) from jobs where status in ('queued', 'scheduled', 'paused_quota')
                           and (not_before is null or not_before <= now())""").fetchone()[0]
        print(f"runnable jobs left: {n}")
        try:   # database size: table names, sizes and row counts only (free plan: 0.5 GB)
            z = con.execute("select db_sizes_worker()").fetchone()[0] or {}
            print(f"database size: {z.get('database_bytes', 0) / 1e6:.0f} MB; by schema: " + ", ".join(f"{k} {v / 1e6:.0f} MB" for k, v in sorted((z.get('schemas') or {}).items(), key=lambda x: -x[1])[:6]))
            for t in (z.get("tables") or [])[:15]:
                print(f"  table {t['name']}: {t['total'] / 1e6:.1f} MB (heap {t['heap'] / 1e6:.1f}, indexes {t['idx'] / 1e6:.1f}); rows {t['live_rows']:,}, dead {t['dead_rows']:,}")
        except Exception as e:
            print(f"database size unavailable: {type(e).__name__}")
        try:   # today's use per service (all key owners together) against the effective daily limits: totals only
            day = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
            use = {r[0]: (float(r[1] or 0), int(r[2] or 0), int(r[3])) for r in con.execute(
                "select service, sum(cost), sum(bytes), count(distinct key_owner) from api_usage where period = 'day' and bucket = %s group by 1", (day,)).fetchall()}
            for svc in L.SERVICES:
                eff = L.effective(svc); c, b, owners = use.get(svc, (0.0, 0, 0))
                lim = ", ".join(f"{k} {v / 1e9:.0f} GB" if k.startswith("bytes") else f"{k} {v}" for k, v in eff.items() if v is not None and (k.startswith("budget") or k.startswith("bytes")))
                print(f"usage today {svc}: cost {c:,.0f}, {b / 1e9:.1f} GB, {owners} key owner(s); limits {lim or '-'}")
        except Exception as e:
            print(f"usage unavailable: {type(e).__name__}")
        try:   # charge years that study timelines cover but water_rates lacks: territory codes and years only
            g = con.execute("select ta_code, fy_start from charge_gaps_all() where not covered order by 1, 2").fetchall()
            miss = {}
            for ta, fy in g: miss.setdefault(ta, []).append(f"{fy.year}/{(fy.year + 1) % 100:02d}")
            print("charge years missing for study timelines: " + ("; ".join(f"{ta}: {', '.join(y)}" for ta, y in miss.items()) if miss else "none"))
        except Exception as e:
            print(f"charge years unavailable: {type(e).__name__}")
        out = os.environ.get("GITHUB_OUTPUT")
        if out:
            with open(out, "a") as f:
                f.write(f"more={'true' if n else 'false'}\n")
    elif a.cmd == "pool-study":   # anonymous agreement rates of the rules, the learned check and the revised features
        from . import poolstudy; poolstudy.study(con)
    elif a.cmd == "pool-pack":    # stage 1 of a blind Claude review pack (encrypted by the workflow before upload)
        from . import poolstudy
        if a.source in ("negreg", "negshape", "negrandom"):
            poolstudy.pack_neg_fast(con, a.out, a.n, a.source[3:], a.region)
        else:
          {"validated": poolstudy.pack, "uncertain": poolstudy.pack_unlabelled, "households": poolstudy.pack_households, "confident": poolstudy.pack_confident, "negatives": poolstudy.pack_negatives}[a.source](con, a.out, a.n)
    elif a.cmd == "pool-retune-token":   # queue 'Find more pools like these' for a region given by its anonymous token
        regs = [r for (r,) in con.execute("select id from regions").fetchall() if token(r) == a.token]
        if not regs: raise SystemExit(f"no region with token {a.token}")
        if con.execute("""select 1 from jobs where region_id = %s and status in ('queued','scheduled','running','paused_quota')
                          and coalesce(params -> 'steps', '[]'::jsonb) ? 'pool_retune'""", (regs[0],)).fetchone():
            raise SystemExit("a re-search is already queued for this region")
        jid = con.execute("""insert into jobs (type, region_id, params, status) values ('pool_retune', %s,
                             jsonb_build_object('steps', jsonb_build_array('pool_retune', 'imagery', 'model', 'retune_review', 'publish'), 'suburbs', null), 'queued') returning id""", (regs[0],)).fetchone()[0]
        con.commit(); print(f"re-search queued for region {a.token} (job {token(jid)})")
    elif a.cmd == "pool-households-apply":
        from . import poolstudy; poolstudy.apply_households(con, a.spec)
    elif a.cmd == "pools-dedupe":   # duplicate pools within one household boundary: anonymous counts; --apply marks them (dup_of)
        has = con.execute("select 1 from information_schema.columns where table_name = 'pool_candidates' and column_name = 'dup_of'").fetchone()
        if not has: raise SystemExit("pool_candidates.dup_of is missing: apply the migration first")
        tot = {}
        for (reg,) in con.execute("select distinct s.region_id from pool_candidates p join sections s on s.parcel_id = p.section_id").fetchall():
            d = prepare.pool_duplicates(con, reg)
            counted = con.execute("""select count(*), count(distinct p.section_id) from pool_candidates p join sections s on s.parcel_id = p.section_id
                                     where s.region_id = %s and coalesce(p.human_pool, p.ai_pool, p.model_pool, p.tool_pool) and p.dup_of is null""", (reg,)).fetchone()
            kinds = {}
            for _, _, k in d: kinds[k] = kinds.get(k, 0) + 1
            print(f"region {token(reg)}: {counted[0]:,} pools counted in {counted[1]:,} sections; duplicates {len(d):,} ("
                  + ", ".join(f"{k} {n:,}" for k, n in sorted(kinds.items())) + ")")
            if a.apply and d:
                with con.cursor() as cur:
                    cur.execute("create temp table if not exists _dd (id bigint, keep bigint)"); cur.execute("truncate _dd")
                    with cur.copy("copy _dd (id, keep) from stdin") as cp:
                        for i, k, _ in d: cp.write_row((i, k))
                    cur.execute("update pool_candidates p set dup_of = d.keep from _dd d where d.id = p.id")
            for k, n in kinds.items(): tot[k] = tot.get(k, 0) + n
        print(("marked" if a.apply else "would mark") + f" {sum(tot.values()):,} duplicate pools: " + ", ".join(f"{k} {n:,}" for k, n in sorted(tot.items())))
    elif a.cmd == "census-ta":   # Stats NZ census measures for every territory
        print(_steps.census_ta(con, L.Client(ledger=DbLedger(con, {}), log=print)))
    elif a.cmd == "census-discover":   # which geographies the census tables offer (public codelists; no data)
        import requests as _rq
        from .steps import ADE, ADE_TABLES, key as _key
        H = {"Ocp-Apim-Subscription-Key": _key("statsnz_ade"), "Accept": "application/vnd.sdmx.structure+json;version=1.0"}
        for df in ADE_TABLES:
            r = _rq.get(f"{ADE}/dataflow/STATSNZ/{df}/1.0", params={"references": "all", "detail": "full"}, headers=H, timeout=60)
            print(f"{df}: HTTP {r.status_code}")
            if r.status_code != 200: continue
            j = r.json(); data = j.get("data", j)
            for cl in data.get("codelists", []):
                codes = cl.get("codes", [])
                if "GEO" not in cl.get("id", ""): continue
                nm = lambda c: (c.get("name") if isinstance(c.get("name"), str) else (c.get("names") or {}).get("en")) or ""
                tas = [c for c in codes if any(w in nm(c) for w in ("District", "City", "Auckland"))]
                print(f"  codelist {cl.get('id')}: {len(codes)} codes; e.g. " + "; ".join(f"{c.get('id')}={nm(c)}" for c in codes[:4]) + f" | territory-like {len(tas)}: " + "; ".join(f"{c.get('id')}={nm(c)}" for c in tas[:6]))
    elif a.cmd == "pool-review-apply":   # a Claude Code session's verdicts, by pack number
        from . import poolstudy; poolstudy.apply_reviews(con, a.spec)
    elif a.cmd == "pools-score-all":   # the all-regions learned check, applied where a capture has no applied model of its own
        gm, ga, G, txt = prepare.global_model(con); print(txt)
        if gm is not None:
            for (reg,) in con.execute("select distinct s.region_id from pool_candidates p join sections s on s.parcel_id = p.section_id").fetchall():
                caps = [r[0] for r in con.execute("""select distinct p.capture_id from pool_candidates p join sections s on s.parcel_id = p.section_id
                                                     where s.region_id = %s and not exists (select 1 from pool_models m where m.capture_id = p.capture_id and m.applied)""", (reg,)).fetchall()]
                for cap in caps:
                    use, why = prepare.global_choice(G, cap, ga); n = prepare.score_global(con, reg, [cap], gm, use)
                    print(f"region {token(reg)}, capture {token(cap)}: {n:,} candidates; all-regions model {'applied' if use else 'not applied'} ({why})")
    elif a.cmd == "pool-fine":    # stage 2: targeted views for the pack numbers the coarse review sends on
        from . import poolstudy
        pid, _, nums = a.spec.partition(":")
        if not pid.isalnum(): raise SystemExit("bad pack id")
        poolstudy.fine_pack(con, pid, [int(x) for x in nums.split(",") if x.strip().isdigit()][:600], a.out)
    elif a.cmd == "pools-rejudge":   # the rules now in use applied to every region's stored candidates (anonymous counts)
        for (reg,) in con.execute("select distinct s.region_id from pool_candidates p join sections s on s.parcel_id = p.section_id").fetchall():
            n, up, down = prepare.rejudge(con, reg)
            print(f"region {token(reg)}: {n:,} candidates; {up} now pools, {down} no longer")
    elif a.cmd == "pool-diagnose":   # anonymous aggregates only: region tokens, counts, rule failures, feature percentiles
        pool_diagnose(con)
    elif a.cmd == "enqueue-published":   # daily cron: one small job per published region, run one at a time
        n = 0
        for (rid,) in con.execute("select id from regions where status='published' order by id").fetchall():
            if not con.execute("select 1 from jobs where region_id=%s and status in ('queued','scheduled','running','paused_quota')", (rid,)).fetchone():
                con.execute("insert into jobs (type, region_id, params, status) values ('climate-topup', %s, %s, 'queued')",
                            (rid, json.dumps({"steps": a.steps.split(",")})))
                n += 1
                if not PUBLIC:
                    print(f"queued climate top-up for {rid}")
        if PUBLIC:
            public(f"queued {n} climate top-up job(s)")


if __name__ == "__main__":
    main()
