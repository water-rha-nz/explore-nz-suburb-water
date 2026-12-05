"""Pool recognition study (docs/SPEC.md section 60): measure how well each way of judging a pool candidate agrees with the
people who validated it, on the labelled candidates already in the database, and print anonymous aggregates only.

Ways compared (all scored against the people's majority verdict):
  - the fixed rules as stored, and as they would judge now (defaults, capture and region-tuned rules);
  - the learned check (logistic regression) on the stored features, and on features from the revised image processing:
    the candidate's water body re-detected in a 40 m window around it (loose rules), with colour (HSV), contrast with its
    surroundings (a 1.5 m ring), edge sharpness, glint, shape (elongation, circularity) and the water index's spread;
  - Claude in two layers, done in a Claude Code session (no Claude API calls from the worker): the worker writes a review pack
    (pack()) of image crops of public LINZ aerial imagery: coarse contact sheets of nine 80 m views, and a targeted 24 m view
    (true colour beside near-infrared false colour) per candidate, with the people's verdicts in a separate file, and no
    coordinates, candidate ids or region names. The pack is encrypted with a public key given at dispatch (only the holder of
    the private key can read the workflow artifact); pack numbers map back to candidates in review_pack_items (worker only).

Runs in the worker only (GitHub Actions), read-only apart from the pack mapping. Printed results are counts and rates.
"""
import base64, json, math, os, time
import numpy as np

from . import prepare

R_COARSE, R_FINE = 24.0, 10.0   # half-widths (m): coarse view and measuring window 48 m; targeted view 20 m
FEATS_NEW = ["found", "log_area", "solidity", "rectfill", "elong", "circ", "ndwi_mean", "ndwi_p10", "ndwi_std", "b_r", "g_r", "n_g",
             "hue_cos", "hue_sin", "sat", "val", "val_std", "ring_val", "ring_ndvi", "contrast", "edge", "glint"]


# ---------------------------------------------------------------- data
def labelled(con):
    """Candidates the people validated (majority of labellers, map labels, added pools and blind review; ties left out):
    (candidate id, region, capture, x, y, stored features, area, tool_pool, model_pool, p_model, verdict 1/0, cog_url, region cal)."""
    return con.execute("""
      with l as (select item_id, label from validation_labels union all
                 select c.item_id, r.label from review_chips c join review_labels r on r.token = c.token),
      v as (select i.candidate_id id, sum(case when l.label = 'pool' then 1 when l.label in ('not_pool', 'water') then -1 else 0 end) vote
            from validation_items i join l on l.item_id = i.id where i.task = 'pool' and i.candidate_id is not null group by 1)
      select p.id, s.region_id, p.capture_id, st_x(p.geom), st_y(p.geom), p.features, p.area_m2, p.tool_pool, p.model_pool, p.p_model,
             case when v.vote > 0 then 1 else 0 end,
             (select t.cog_url from imagery_tiles t where t.region_id = s.region_id and t.capture_id = p.capture_id and st_intersects(t.geom, p.geom) limit 1),
             c.calibration, r.pool_calibration
      from v join pool_candidates p on p.id = v.id join sections s on s.parcel_id = p.section_id
      left join imagery_captures c on c.id = p.capture_id left join regions r on r.id = s.region_id
      where v.vote <> 0 order by p.id""").fetchall()


def read_window(url, x, y, R):
    """Bands (R, G, B, NIR, alpha) of a square of half-width R metres around (x, y), and its transform."""
    import rasterio
    from rasterio.windows import from_bounds
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR"); os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tiff")
    with rasterio.open("/vsicurl/" + url, OVERVIEW_LEVEL=0) as src:
        win = from_bounds(x - R, y - R, x + R, y + R, src.transform).round_offsets().round_lengths()
        win = win.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        return src.read(window=win), src.window_transform(win)


# ---------------------------------------------------------------- revised image processing: features of the water body
def blob_features(a, tf, x, y, near=4.0):
    """Re-detect the candidate's water body (loose rules) in the window and measure it and its surroundings."""
    import cv2
    out = {k: 0.0 for k in FEATS_NEW}
    if a.shape[0] < 5: return out, None
    cal = {**prepare.POOL_CAL, **prepare.POOL_CAL_LOOSE}
    bodies = prepare._water_bodies(a, tf, cal)
    col, row = ~tf * (x, y); col, row = int(col), int(row)
    hit = [b for b in bodies if 0 <= row < b[5].shape[0] and 0 <= col < b[5].shape[1] and b[5][row, col]]
    if not hit:
        near_b = sorted(bodies, key=lambda b: (b[0] - x) ** 2 + (b[1] - y) ** 2)
        hit = [near_b[0]] if near_b and (near_b[0][0] - x) ** 2 + (near_b[0][1] - y) ** 2 <= near ** 2 else []
    if not hit: return out, None
    X, Y, ar, f, tool, m = hit[0]
    R_, G, B, N = [a[i].astype(np.float32) for i in range(4)]
    ps = math.sqrt(abs(tf.a * tf.e))   # pixel size, metres
    rgb = np.dstack([R_, G, B]).clip(0, 255).astype(np.uint8)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    nd = lambda p, q: (p - q) / np.maximum(p + q, 1)
    ndwi, ndvi = nd(G, N), nd(N, R_)
    mu = m.astype(np.uint8)
    k = max(3, int(round(2 * 1.5 / ps)) | 1)   # a 1.5 m ring around the water body
    ring = (cv2.dilate(mu, np.ones((k, k), np.uint8)) > 0) & ~m
    cs, _ = cv2.findContours(mu, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cc = max(cs, key=cv2.contourArea)
    perim = cv2.arcLength(cc, True) * ps; (_, _), (rw, rh), _ = cv2.minAreaRect(cc)
    gx, gy = cv2.Sobel(hsv[:, :, 2], cv2.CV_32F, 1, 0), cv2.Sobel(hsv[:, :, 2], cv2.CV_32F, 0, 1); grad = np.hypot(gx, gy)
    edge = (cv2.dilate(mu, np.ones((3, 3), np.uint8)) > 0) & ~(cv2.erode(mu, np.ones((3, 3), np.uint8)) > 0)
    h = hsv[:, :, 0][m] * (2 * math.pi / 180)
    out.update(found=1.0, log_area=math.log1p(ar), solidity=float(f["solidity"]), rectfill=float(f["rectfill"]),
               elong=float(max(rw, rh) / max(1e-6, min(rw, rh))), circ=float(4 * math.pi * ar / max(1e-6, perim ** 2)),
               ndwi_mean=float(ndwi[m].mean()), ndwi_p10=float(np.percentile(ndwi[m], 10)), ndwi_std=float(ndwi[m].std()),
               b_r=float(B[m].mean() - R_[m].mean()) / 255, g_r=float(G[m].mean() - R_[m].mean()) / 255, n_g=float(N[m].mean() / max(1.0, G[m].mean())),
               hue_cos=float(np.cos(h).mean()), hue_sin=float(np.sin(h).mean()), sat=float(hsv[:, :, 1][m].mean() / 255), val=float(hsv[:, :, 2][m].mean() / 255),
               val_std=float(hsv[:, :, 2][m].std() / 255), ring_val=float(hsv[:, :, 2][ring].mean() / 255) if ring.any() else 0.0,
               ring_ndvi=float(ndvi[ring].mean()) if ring.any() else 0.0, edge=float(grad[edge].mean() / 255) if edge.any() else 0.0,
               glint=float((hsv[:, :, 2][m] > 240).mean()))
    out["contrast"] = out["val"] - out["ring_val"]
    return out, m


# ---------------------------------------------------------------- scoring
def rates(pred, y):
    pred, y = np.asarray(pred, int), np.asarray(y, int)
    tp = int(((pred == 1) & (y == 1)).sum()); fp = int(((pred == 1) & (y == 0)).sum()); fn = int(((pred == 0) & (y == 1)).sum()); tn = int(((pred == 0) & (y == 0)).sum())
    tpr = tp / (tp + fn) if tp + fn else None; fpr = fp / (fp + tn) if fp + tn else None; prec = tp / (tp + fp) if tp + fp else None
    f1 = 2 * prec * tpr / (prec + tpr) if prec and tpr else 0.0
    return dict(tp=tp, fp=fp, fn=fn, tn=tn, tpr=tpr, fpr=fpr, precision=prec, f1=f1)


def auc(score, y):
    score, y = np.asarray(score, float), np.asarray(y, int)
    if y.sum() == 0 or (1 - y).sum() == 0: return None
    order = score.argsort(); ranks = np.empty(len(score)); ranks[order] = np.arange(1, len(score) + 1)
    return float((ranks[y == 1].sum() - y.sum() * (y.sum() + 1) / 2) / (y.sum() * (1 - y).sum()))


def cv_scores(X, y, folds):
    """Out-of-fold probabilities of the learned check (prepare._fit_logistic) for each item."""
    p = np.full(len(y), np.nan)
    for f in sorted(set(folds)):
        te = folds == f; tr = ~te
        if tr.sum() < 10 or len(set(y[tr])) < 2: continue
        p[te] = prepare._predict(prepare._fit_logistic(X[tr], y[tr].astype(float)), X[te])
    return p


def fmt_rates(name, r, extra=""):
    pc = lambda v: "-" if v is None else f"{100 * v:.0f}%"
    print(f"  {name:<44} TPR {pc(r['tpr']):>4}  FPR {pc(r['fpr']):>4}  precision {pc(r['precision']):>4}  F1 {r['f1']:.2f}  "
          f"(tp {r['tp']}, fp {r['fp']}, fn {r['fn']}, tn {r['tn']}){extra}", flush=True)


# ---------------------------------------------------------------- Claude, two layers
# what the reviewer is asked for each layer (the review rubric)
PROMPTS = {
  "v1": dict(
    l1="Each numbered tile is an aerial photograph of a New Zealand suburb, about 48 m across, with a red circle (about 14 m across) at its centre. "
       "For every tile, say whether a swimming pool is inside the red circle: pool, not_pool, or unsure.",
    l2="Two views of the same spot in a New Zealand suburb, about 20 m across, with a red circle about 12 m across at the centre: true colour (left) and near-infrared false colour "
       "(right; vegetation red, water dark). Is there a swimming pool inside the red circle?"),
  "v2": dict(
    l1="Each numbered tile is an aerial photograph of a New Zealand suburb, about 48 m across, with a red circle (about 14 m across) at its centre. "
       "For every tile, say whether a residential swimming pool is inside the red circle. Pools are usually rectangular, kidney or "
       "round, light blue to turquoise (green if neglected, dark if covered), with a crisp edge of paving or coping, beside a house. "
       "Not pools: ponds and streams (irregular, vegetated edges), blue roofs, tarps, trampolines, shade sails, cars, courts. "
       "A neglected pool can be green or dark and look like a pond or a round water tank: look for a regular shape, coping "
       "or a pool fence. A pool anywhere inside the circle counts, not only at its centre. "
       "Answer pool, not_pool, or unsure (when the circle is too small to tell).",
    l2="Two views of the same spot in a New Zealand suburb, about 20 m across, with a red circle about 12 m across at the centre: true colour (left) and near-infrared false colour "
       "(right; vegetation red, water very dark). Is there a residential swimming pool inside the red circle? A pool has a regular "
       "shape and a crisp edge, and is very dark in near-infrared (water absorbs it); a blue roof, tarp or trampoline is bright in "
       "near-infrared. A covered or empty pool counts as a pool; a pond, stream, water feature or spa alone does not."),
}


def _png(img):
    import cv2
    ok, b = cv2.imencode(".png", cv2.cvtColor(img, cv2.COLOR_RGB2BGR)); return base64.standard_b64encode(b.tobytes()).decode()


def _stretch(a):
    lo, hi = np.percentile(a, 1), np.percentile(a, 99); return ((a - lo) / max(1, hi - lo) * 255).clip(0, 255).astype(np.uint8)


def _bands(a):
    rgb = np.dstack([_stretch(a[0].astype(np.float32)), _stretch(a[1].astype(np.float32)), _stretch(a[2].astype(np.float32))])
    return rgb, np.dstack([_stretch(a[3].astype(np.float32)), rgb[:, :, 0], rgb[:, :, 1]])


def _crop(img, tf, x, y, R, S, circle_m):
    """A square of half-width R metres around (x, y), resized to S px, with a red circle of radius circle_m metres (marks the
    spot without covering a pool's edge)."""
    import cv2
    col, row = ~tf * (x, y); px = math.sqrt(abs(tf.a * tf.e)); r = int(R / px); c0, r0 = int(col) - r, int(row) - r
    pad = cv2.copyMakeBorder(img, r, r, r, r, cv2.BORDER_CONSTANT, value=(30, 30, 30))
    c = cv2.resize(pad[r0 + r:r0 + 3 * r, c0 + r:c0 + 3 * r], (S, S), interpolation=cv2.INTER_AREA)
    cv2.circle(c, (S // 2, S // 2), max(6, int(circle_m / (2 * R) * S)), (255, 40, 40), 2); return c


def coarse_view(a, tf, x, y):
    """Coarse layer: 48 m true colour at 192 px (0.25 m a pixel; a pool spans 20-40 px), circle of radius 7 m."""
    return _crop(_bands(a)[0], tf, x, y, R_COARSE, 192, 7)


def fine_view(a, tf, x, y):
    """Targeted layer: 20 m at 256 px, true colour beside near-infrared false colour, circle of radius 6 m."""
    rgb, fc = _bands(a); return np.hstack([_crop(rgb, tf, x, y, R_FINE, 256, 6), _crop(fc, tf, x, y, R_FINE, 256, 6)])


def contact_sheet(tiles):
    import cv2
    S = tiles[0].shape[0]; n = len(tiles); cols = 3; rows = (n + cols - 1) // cols
    sheet = np.full((rows * (S + 4), cols * (S + 4), 3), 255, np.uint8)
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols); y0, x0 = r * (S + 4), c * (S + 4); sheet[y0:y0 + S, x0:x0 + S] = t
        cv2.rectangle(sheet, (x0, y0), (x0 + 34, y0 + 30), (255, 255, 255), -1)
        cv2.putText(sheet, str(i + 1), (x0 + 6, y0 + 24), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)
    return sheet


# ---------------------------------------------------------------- the study
def study(con, log=print, use_claude=False):
    t0 = time.monotonic()
    rows = labelled(con)
    y = np.array([r[10] for r in rows], int)
    print(f"validated candidates: {len(rows)} ({int(y.sum())} pools, {int((1 - y).sum())} not pools) in {len({r[1] for r in rows})} region(s)", flush=True)
    if not rows: return
    # 1. what the stored verdicts say
    stored = lambda r: (r[8] if r[8] is not None else r[7])
    now = [prepare._tool_verdict(r[5] if isinstance(r[5], dict) else json.loads(r[5] or "{}"), {**prepare.POOL_CAL, **(r[12] or {}), **(r[13] or {})}) for r in rows]
    print("agreement with the people's verdicts (TPR = pools found, FPR = not-pools called pools):")
    fmt_rates("fixed rules, as detected", rates([1 if r[7] else 0 for r in rows], y))
    fmt_rates("fixed rules, as they judge now (tuned)", rates([1 if v else 0 for v in now], y))
    fmt_rates("published verdict (learned check, else rules)", rates([1 if stored(r) else 0 for r in rows], y))
    # 2. revised image processing: re-detect and measure each candidate (40 m window)
    feats, kept, V, nbytes = [], [], {}, 0   # V: the two views per candidate (only when Claude reviews), small
    for i, r in enumerate(rows):
        if not r[11]: continue
        if time.monotonic() - t0 > float(os.environ.get("NZSW_STUDY_S", 2400)): print(f"(time limit: {len(kept)} of {len(rows)} measured)"); break
        try: a, tf = read_window(r[11], r[3], r[4], R_COARSE)
        except Exception: continue
        nbytes += a.nbytes // 3
        f, _m = blob_features(a, tf, r[3], r[4]); feats.append(f); kept.append(i)
        if use_claude: V[i] = coarse_view(a, tf, r[3], r[4])
    print(f"re-measured {len(kept)} candidates from imagery (~{nbytes / 1e6:.0f} MB read); water body re-found for {sum(1 for f in feats if f['found'])}")
    yk = y[kept]; folds = np.array([int(rows[i][0]) % 5 for i in kept])
    Xo = np.array([prepare._pool_x(rows[i][5], rows[i][6]) for i in kept]); Xn = np.array([[f[k] for k in FEATS_NEW] for f in feats])
    res = {}
    for name, X in (("learned check, stored features", Xo), ("learned check, revised features", Xn), ("learned check, both", np.hstack([Xo, Xn]))):
        p = cv_scores(X, yk, folds); ok = ~np.isnan(p)
        if ok.sum() < 10: print(f"  {name}: too few labels for cross-validation"); continue
        res[name] = p
        for th in (0.5, 0.7):
            fmt_rates(f"{name} (p ≥ {th})", rates((p[ok] >= th).astype(int), yk[ok]), f"  AUC {auc(p[ok], yk[ok]) or 0:.2f}" if th == 0.5 else "")
    # across regions: train on the other regions, test on each (leave one region out), per region (anonymous tokens)
    from .cli import token
    regs = np.array([rows[i][1] for i in kept]); X = np.hstack([Xo, Xn]); ruled = np.array([1 if rows[i][7] else 0 for i in kept])
    if len(set(regs)) > 1:
        for name, XX in (("stored features", Xo), ("both", X)):
            p = cv_scores(XX, yk, regs); ok = ~np.isnan(p)
            if ok.sum() >= 10: fmt_rates(f"learned check, {name}, region held out", rates((p[ok] >= 0.5).astype(int), yk[ok]), f"  AUC {auc(p[ok], yk[ok]) or 0:.2f}")
            res["loro " + name] = p
        print("per region (rules | learned check trained on the other regions, both feature sets):")
        for rg in sorted(set(regs)):
            m = regs == rg; p = res["loro both"][m]; ok = ~np.isnan(p)
            print(f" region {token(rg)}: {int(m.sum())} candidates ({int(yk[m].sum())} pools)")
            fmt_rates("   fixed rules", rates(ruled[m], yk[m]))
            if ok.sum(): fmt_rates("   learned check (other regions)", rates((p[ok] >= 0.5).astype(int), yk[m][ok]))
    # which revised features separate pools from not-pools (standardised mean difference)
    if (yk == 0).sum() >= 3 and (yk == 1).sum() >= 3:
        d = {k: (Xn[yk == 1, j].mean() - Xn[yk == 0, j].mean()) / (Xn[:, j].std() or 1) for j, k in enumerate(FEATS_NEW)}
        print("revised features, pools vs not-pools (standardised difference): " + ", ".join(f"{k} {v:+.2f}" for k, v in sorted(d.items(), key=lambda kv: -abs(kv[1]))[:12]))
    return dict(rows=rows, y=y, kept=kept, feats=feats, V=V, cv=res)


def pack(con, out_dir, n=180, log=print):
    """Stage 1 of a blind review pack of up to n validated candidates (all not-pools, then pools; shuffled) in out_dir:
    sheets/sNN.jpg (coarse layer, nine numbered views each), manifest.json (sheet -> pack numbers),
    labels.json (pack number -> people's verdict, rules' verdicts, revised features). Returns the pack id."""
    import cv2, secrets
    r = study(con, log, use_claude=True)
    if not r: return None
    rows, y, kept, feats, V = r["rows"], r["y"], r["kept"], r["feats"], r["V"]
    have = [j for j, i in enumerate(kept) if i in V]; rng = np.random.default_rng(int.from_bytes(os.urandom(4), "little"))
    neg = [j for j in have if y[kept[j]] == 0]; pos = [j for j in have if y[kept[j]] == 1]
    take = list(rng.permutation(neg))[: n // 2]; take += list(rng.permutation(pos))[: n - len(take)]
    take = [int(j) for j in rng.permutation(take)]
    pid = secrets.token_hex(4); os.makedirs(os.path.join(out_dir, "sheets"), exist_ok=True)
    manifest, labels = {"pack": pid, "sheets": {}}, {}
    from .cli import token
    pcv = r["cv"].get("learned check, both")   # stage 1: coarse sheets only; targeted views on request (fine_pack)
    for s0 in range(0, len(take), 9):
        grp = take[s0:s0 + 9]; name = f"s{s0 // 9 + 1:02d}"
        cv2.imwrite(os.path.join(out_dir, "sheets", name + ".jpg"), cv2.cvtColor(contact_sheet([V[kept[j]] for j in grp]), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
        manifest["sheets"][name] = [s0 + k + 1 for k in range(len(grp))]
    with con.cursor() as cur:
        for k, j in enumerate(take):
            num = k + 1; i = kept[j]; row = rows[i]
            f0 = row[5] if isinstance(row[5], dict) else json.loads(row[5] or "{}")
            labels[num] = dict(region=token(row[1]), people=int(y[i]), rules_detected=int(bool(row[7])), published=int(bool(row[8] if row[8] is not None else row[7])),
                               p_cv=None if pcv is None or np.isnan(pcv[j]) else round(float(pcv[j]), 3), area=round(float(row[6] or 0), 1),
                               stored={k2: f0.get(k2) for k2 in ("ndwi", "r", "g", "b", "n", "solidity", "rectfill")},
                               revised={k2: round(float(v), 3) for k2, v in feats[j].items()})
            cur.execute("insert into review_pack_items (pack_id, num, candidate_id) values (%s, %s, %s)", (pid, num, row[0]))
    json.dump(manifest, open(os.path.join(out_dir, "manifest.json"), "w"), indent=1)
    json.dump(labels, open(os.path.join(out_dir, "labels.json"), "w"), indent=1)
    print(f"review pack {pid}: {len(take)} candidates ({sum(int(y[kept[j]]) for j in take)} validated as pools) in {len(manifest['sheets'])} sheets")
    return pid


def fine_pack(con, pid, nums, out_dir):
    """Stage 2: targeted views (fine/NNNN.jpg) for the pack numbers the coarse review sends on, read from 20 m windows."""
    import cv2
    os.makedirs(os.path.join(out_dir, "fine"), exist_ok=True); n = 0
    rows = con.execute("""select k.num, st_x(p.geom), st_y(p.geom),
                                 (select t.cog_url from imagery_tiles t where t.capture_id = p.capture_id and st_intersects(t.geom, p.geom) limit 1)
                          from review_pack_items k join pool_candidates p on p.id = k.candidate_id
                          where k.pack_id = %s and k.num = any(%s) order by k.num""", (pid, list(nums))).fetchall()
    for num, x, y, url in rows:
        if not url: continue
        try: a, tf = read_window(url, x, y, R_FINE + 2)
        except Exception: continue
        cv2.imwrite(os.path.join(out_dir, "fine", f"{num:04d}.jpg"), cv2.cvtColor(fine_view(a, tf, x, y), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85]); n += 1
    print(f"review pack {pid}: {n} targeted views of {len(nums)} requested")


# ---------------------------------------------------------------- production review loop (started from a Claude Code session)
def pack_confident(con, out_dir, n=180):
    """A random sample of counted pools no person or review has judged, that the learned check is sure of (p > 0.85) or that
    only the fixed rules judged: the sweep (pack_unlabelled) never sends these, so their false positives go unseen."""
    return pack_unlabelled(con, out_dir, n, where="""coalesce(p.model_pool, p.tool_pool) and p.dup_of is null and (p.p_model > 0.85 or p.p_model is null)""",
                           order="random()")


def pack_negatives(con, out_dir, n=360):
    """Candidates counted as not a pool that no person or review has judged (the learned check or the fixed rules said no), most
    likely pools first: the false negatives among stored candidates."""
    return pack_unlabelled(con, out_dir, n, where="""p.dup_of is null and not coalesce(p.model_pool, p.tool_pool, false)""",
                           order="coalesce(p.p_model, case when p.tool_pool then 0.5 else 0 end) desc, p.id")


# the faster plan for missed pools: the candidates still counted as not a pool and unjudged, narrowed to where pools are likely.
# Residential: sections with at least one title, 150-3,000 m2. stage "reg": one region (its anonymous token), residential,
# pool-sized (4-120 m2); "shape": all regions, residential, 6-80 m2 and compact (solidity >= 0.8); "random": a random sample of
# all that are left (to estimate the miss rate that remains).
_NEG = "p.dup_of is null and not coalesce(p.model_pool, p.tool_pool, false)"
_RES = """s.n_titles >= 1 and coalesce(s.polygon_m2, s.survey_area, 0) between 150 and 3000"""
def pack_neg_fast(con, out_dir, n, stage, region_token=None):
    from .cli import token
    if stage == "reg":
        regs = [r for (r,) in con.execute("select distinct region_id from sections where region_id is not null").fetchall() if token(r) == region_token]
        if not regs: raise SystemExit(f"no region with token {region_token}")
        where = f"{_NEG} and {_RES} and coalesce(p.area_m2, 0) between 4 and 120 and s.region_id = any(array{regs!r}::text[])"
        order = "coalesce(p.p_model, case when p.tool_pool then 0.5 else 0 end) desc, p.id"
    elif stage == "shape":
        where = f"{_NEG} and {_RES} and coalesce(p.area_m2, 0) between 6 and 80 and coalesce((p.features->>'solidity')::float8, 0) >= 0.8"
        order = "coalesce(p.p_model, case when p.tool_pool then 0.5 else 0 end) desc, p.id"
    elif stage == "random":
        where, order = _NEG, "md5(p.id::text || 'spot-check')"
    else: raise SystemExit("stage: reg | shape | random")
    return pack_unlabelled(con, out_dir, n, where=where, order=order)


def pack_unlabelled(con, out_dir, n=180, where="((p.p_model between 0.15 and 0.85) or (p.p_model is null and p.tool_pool))",
                    order="(p.p_model is null), abs(coalesce(p.p_model, 0.5) - 0.5), p.id"):
    """Stage 1 pack of candidates no person has validated and no review has judged, where a review helps most: those the learned
    check is unsure of (p 0.15-0.85, least sure first), then rule-only pools where no learned check scored them. Coarse sheets
    only; labels.json carries the anonymous region token and the machine verdicts (no ground truth)."""
    import cv2, secrets
    from .cli import token
    left = con.execute(f"""select s.region_id, count(*) from pool_candidates p join sections s on s.parcel_id = p.section_id
                          where p.human_pool is null and p.ai_pool is null and not exists (select 1 from ai_reviews a where a.candidate_id = p.id)
                            and {where} group by 1 order by 2 desc""").fetchall()
    print(f"left to review: {sum(c for _, c in left):,} candidates (" + ", ".join(f"region {token(r)} {c:,}" for r, c in left) + ")")
    rows = con.execute(f"""select p.id, s.region_id, st_x(p.geom), st_y(p.geom), p.p_model, p.tool_pool,
                                 (select t.cog_url from imagery_tiles t where t.region_id = s.region_id and t.capture_id = p.capture_id and st_intersects(t.geom, p.geom) limit 1)
                          from pool_candidates p join sections s on s.parcel_id = p.section_id
                          where p.human_pool is null and p.ai_pool is null and not exists (select 1 from ai_reviews a where a.candidate_id = p.id)
                            and {where}
                          order by {order} limit %s""", (n,)).fetchall()
    pid = secrets.token_hex(4); os.makedirs(os.path.join(out_dir, "sheets"), exist_ok=True)
    tiles, nums, labels, num = [], [], {}, 0
    with con.cursor() as cur:
        for cid, reg, x, y, pm, tool, url in rows:
            if not url: continue
            try: a, tf = read_window(url, x, y, R_COARSE)
            except Exception: continue
            num += 1; tiles.append(coarse_view(a, tf, x, y)); nums.append(num)
            labels[num] = dict(region=token(reg), p_model=None if pm is None else round(float(pm), 3), rules=int(bool(tool)))
            cur.execute("insert into review_pack_items (pack_id, num, candidate_id) values (%s, %s, %s)", (pid, num, cid))
    manifest = {"pack": pid, "sheets": {}}
    for s0 in range(0, len(tiles), 9):
        name = f"s{s0 // 9 + 1:02d}"
        cv2.imwrite(os.path.join(out_dir, "sheets", name + ".jpg"), cv2.cvtColor(contact_sheet(tiles[s0:s0 + 9]), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
        manifest["sheets"][name] = nums[s0:s0 + 9]
    json.dump(manifest, open(os.path.join(out_dir, "manifest.json"), "w"), indent=1)
    json.dump(labels, open(os.path.join(out_dir, "labels.json"), "w"), indent=1)
    print(f"review pack {pid}: {num} unvalidated candidates in {len(manifest['sheets'])} sheets")
    return pid


def apply_reviews(con, spec, reviewer="claude-code"):
    """Apply a session's verdicts: spec 'PACKID|12p,13n,14tu,...' (p pool, n not pool, u unsure; t = from the targeted layer,
    else coarse). Each verdict is kept in ai_reviews; pool / not pool set pool_candidates.ai_pool (unsure leaves it empty)."""
    pid, _, body = spec.partition("|")
    if not pid.isalnum(): raise SystemExit("bad pack id")
    n = {"p": 0, "n": 0, "u": 0}
    with con.cursor() as cur:
        for e in body.split(","):
            e = e.strip().lower()
            if not e or not e[:-1].rstrip("t").isdigit() or e[-1] not in "pnu": continue
            layer = "targeted" if e[:-1].endswith("t") else "coarse"; num = int(e[:-1].rstrip("t")); v = {"p": "pool", "n": "not_pool", "u": "unsure"}[e[-1]]
            row = cur.execute("select candidate_id from review_pack_items where pack_id = %s and num = %s", (pid, num)).fetchone()
            if not row: continue
            cur.execute("""insert into ai_reviews (candidate_id, reviewer, layer, verdict, pack_id) values (%s, %s, %s, %s, %s)
                           on conflict (candidate_id, reviewer, layer) do update set verdict = excluded.verdict, pack_id = excluded.pack_id, created_at = now()""",
                        (row[0], reviewer, layer, v, pid))
            cur.execute("update pool_candidates set ai_pool = %s where id = %s", ({"pool": True, "not_pool": False}.get(v), row[0])); n[e[-1]] += 1
    print(f"review pack {pid}: applied {n['p']} pool, {n['n']} not pool, {n['u']} unsure")


# ---------------------------------------------------------------- households with more than one pool (docs/SPEC.md section 62)
def pack_households(con, out_dir, n=180, marked=36):
    """Blind pack of sections (household boundaries) that still count 2+ pools after the duplicate rule, plus a sample of sections
    where the rule marked a duplicate (to check it). One view per section (true colour, the section outline in yellow, its pools
    numbered 1-9 at their centres). review_pack_items maps num = item * 10 + k to the pool numbered k. labels.json keeps, per
    item, the measures the rule used (distances, areas, same / other capture, people's and review verdicts), opened after review."""
    import cv2, secrets
    from .cli import token
    multi = [r[0] for r in con.execute("""select p.section_id from pool_candidates p where coalesce(p.human_pool, p.ai_pool, p.model_pool, p.tool_pool)
                 and p.dup_of is null group by 1 having count(*) > 1 order by random() limit %s""", (n,)).fetchall()]
    dups = [r[0] for r in con.execute("""select distinct p.section_id from pool_candidates p where p.dup_of is not null order by 1""").fetchall()]
    rng = np.random.default_rng(int.from_bytes(os.urandom(4), "little"))
    dups = [int(x) for x in rng.permutation(dups)[:marked]] if dups else []
    items = [(s, "multi") for s in multi] + [(s, "marked") for s in dups]; items = [items[i] for i in rng.permutation(len(items))]
    pid = secrets.token_hex(4); os.makedirs(os.path.join(out_dir, "sheets"), exist_ok=True)
    tiles, labels, manifest, cur = [], {}, {"pack": pid, "sheets": {}}, con.cursor()
    item = 0
    for sec, kind in items:
        ps = con.execute(f"""select p.id, st_x(p.geom), st_y(p.geom), coalesce(p.area_m2, 0)::float8, p.capture_id, p.human_pool, p.ai_pool, p.dup_of,
                                    (select t.cog_url from imagery_tiles t where t.capture_id = p.capture_id and st_intersects(t.geom, p.geom) limit 1)
                             from pool_candidates p where p.section_id = %s and (coalesce(p.human_pool, p.ai_pool, p.model_pool, p.tool_pool) or p.dup_of is not null)
                             order by p.id limit 9""", (sec,)).fetchall()
        g = con.execute("select st_asbinary(geom), s.region_id, (select si.capture_id from section_imagery si where si.section_id = s.parcel_id order by si.valid_m2 desc nulls last limit 1) from sections s where parcel_id = %s", (sec,)).fetchone()
        if len(ps) < 2 or not g: continue
        best = g[2]; url = next((p[8] for p in ps if p[4] == best and p[8]), None) or next((p[8] for p in ps if p[8]), None)
        if not url: continue
        from shapely import wkb as W
        geom = W.loads(bytes(g[0])); x0, y0, x1, y1 = geom.bounds
        # centred on the pools (a large section would leave them outside the view); the section outline is drawn where it falls
        pxs, pys = [p[1] for p in ps], [p[2] for p in ps]
        cx, cy = (min(pxs) + max(pxs)) / 2, (min(pys) + max(pys)) / 2
        R = min(40.0, max(14.0, max(max(pxs) - min(pxs), max(pys) - min(pys)) / 2 + 10, min(max(x1 - x0, y1 - y0) / 2 + 4, 40.0)))
        try: a, tf = read_window(url, cx, cy, R)
        except Exception: continue
        S = 384; rgb = _bands(a)[0]; px = math.sqrt(abs(tf.a * tf.e))
        col, row = ~tf * (cx, cy); r = int(R / px); pad = cv2.copyMakeBorder(rgb, r, r, r, r, cv2.BORDER_CONSTANT, value=(30, 30, 30))
        c0, r0 = int(col) - r, int(row) - r
        img = cv2.resize(pad[r0 + r:r0 + 3 * r, c0 + r:c0 + 3 * r], (S, S), interpolation=cv2.INTER_AREA)
        to = lambda X, Y: (int((X - (cx - R)) / (2 * R) * S), int(((cy + R) - Y) / (2 * R) * S))
        polys = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
        for pg in polys: cv2.polylines(img, [np.array([to(X, Y) for X, Y in pg.exterior.coords], np.int32)], True, (255, 220, 0), 1)
        item += 1
        for k, p in enumerate(ps, 1):
            X, Y = to(p[1], p[2]); cv2.circle(img, (X, Y), 9, (255, 40, 40), 2)
            cv2.putText(img, str(k), (X + 8, Y - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 3); cv2.putText(img, str(k), (X + 8, Y - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (230, 30, 30), 1)
            cur.execute("insert into review_pack_items (pack_id, num, candidate_id) values (%s, %s, %s)", (pid, item * 10 + k, p[0]))
        tiles.append((item, img))
        idx = {p[0]: k for k, p in enumerate(ps, 1)}
        labels[item] = dict(kind=kind, region=token(g[1]), pools=[dict(k=k, area=round(p[3], 1), capture=token(p[4]), best_capture=p[4] == best, human=p[5], review=p[6],
                                                                     dup_of=idx.get(p[7]) if p[7] else None) for k, p in enumerate(ps, 1)],
                            dist=[[k1, k2, round(math.hypot(ps[k1 - 1][1] - ps[k2 - 1][1], ps[k1 - 1][2] - ps[k2 - 1][2]), 1)] for k1 in range(1, len(ps) + 1) for k2 in range(k1 + 1, len(ps) + 1)])
    for s0 in range(0, len(tiles), 9):
        name = f"s{s0 // 9 + 1:02d}"; grp = tiles[s0:s0 + 9]
        sheet = np.full((3 * (S + 4), 3 * (S + 4), 3), 255, np.uint8)
        for j, (it, im) in enumerate(grp):
            rr, cc = divmod(j, 3); sheet[rr * (S + 4):rr * (S + 4) + S, cc * (S + 4):cc * (S + 4) + S] = im
            cv2.rectangle(sheet, (cc * (S + 4), rr * (S + 4)), (cc * (S + 4) + 52, rr * (S + 4) + 28), (255, 255, 255), -1)
            cv2.putText(sheet, str(it), (cc * (S + 4) + 4, rr * (S + 4) + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 0, 0), 2)
        cv2.imwrite(os.path.join(out_dir, "sheets", name + ".jpg"), cv2.cvtColor(sheet, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
        manifest["sheets"][name] = [it for it, _ in grp]
    json.dump(manifest, open(os.path.join(out_dir, "manifest.json"), "w"), indent=1)
    json.dump(labels, open(os.path.join(out_dir, "labels.json"), "w"), indent=1)
    print(f"review pack {pid}: {item} households ({sum(1 for v in labels.values() if v['kind'] == 'multi')} with 2+ pools, "
          f"{sum(1 for v in labels.values() if v['kind'] == 'marked')} with a marked duplicate) in {len(manifest['sheets'])} sheets")


def apply_households(con, spec):
    """'PACKID|12:2>1,12:3>1,15:2=0': in item 12, pool 2 is a duplicate of pool 1; in item 15, pool 2 is not a duplicate."""
    pid, _, body = spec.partition("|")
    if not pid.isalnum(): raise SystemExit("bad pack id")
    get = lambda it, k: (con.execute("select candidate_id from review_pack_items where pack_id = %s and num = %s", (pid, it * 10 + k)).fetchone() or [None])[0]
    n = {"marked": 0, "cleared": 0}
    for e in body.split(","):
        e = e.strip()
        if ":" not in e: continue
        it, rest = e.split(":", 1)
        if ">" in rest:
            k, keep = rest.split(">"); a, b = get(int(it), int(k)), get(int(it), int(keep))
            if a and b: con.execute("update pool_candidates set dup_of = %s where id = %s", (b, a)); n["marked"] += 1
        elif rest.endswith("=0"):
            a = get(int(it), int(rest[:-2]))
            if a: con.execute("update pool_candidates set dup_of = null where id = %s", (a,)); n["cleared"] += 1
    print(f"review pack {pid}: {n['marked']} duplicates marked, {n['cleared']} cleared")
