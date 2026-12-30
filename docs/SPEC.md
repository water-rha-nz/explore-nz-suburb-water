# explore-nz-suburb-water: application specification

Version 0.2 (draft), 2026-11-23

**Status:** specification, static demo and setup prerequisites. Supabase and Google Cloud accounts exist. The Supabase project `explore-nz-suburb-water-syd` (Sydney, free) exists with migrations 0001–0004 applied and secrets set. Google sign-in is live and the first admin is set up (`docs/SETUP.md`). The live app is on Pages (signed-in users only). Data is seeded from the Taupō and Tauranga pilot. The worker runs climate, census and metric steps; imagery and LINZ re-loads still run from the pilot pipeline. The demo is in `demo/`, built from the Taupō and Tauranga pilot.

## 1. Purpose
A web application that prepares, maintains and exports **suburb-level metadata for residential water-demand analysis anywhere in New Zealand**. It covers every explanatory variable of Ghavidelfar, Shamseldin & Melville (2018) *except water consumption*.

It combines four existing workflows into one app backed by a **living Supabase database**, with Google sign-in:

1. **`nz_suburb_lookup`** (single-file HTML reference builder): LINZ suburbs, dwellings, addresses, section sizes, urban/rural classification, provider (PRVDR) mapping, water rates, census demographics joined to suburbs.
2. **Imagery pipeline** (`suburb_pilot/detect.py`, `aggregate.py`): pools, vegetated (garden) area, roofs and unbuilt area per section, from LINZ RGB + near-infrared aerial imagery.
3. **Validation app** (`suburb_pilot/app`): arrow-key labelling of pool and garden chips, with tool-vs-human-vs-reference agreement statistics.
4. **API connectors** (`suburb_pilot/connectors`): LINZ LDS, Stats NZ Datafinder, Stats NZ ADE (census) and Open-Meteo (climate).

### Out of scope
- **Water consumption.** The app never stores or processes meter or billing data. Users join consumption elsewhere, e.g. in the original HTML tool's Report stage or their own models, using the exported keys (`M_SUBURB`, `PRVDR`, SA2 code).
- Census microdata (IDI / Data Lab). Only published aggregate tables are used.
- Earth Sciences NZ (NIWA) data. Climate comes from Open-Meteo (decision 2026-11-23).

## 2. Users, access and roles
- **Authentication:** Supabase Auth with **Google OAuth** only. There is no anonymous access to the app UI.
- **Authorisation:** a `profiles` table with a `role`, enforced by Postgres **row-level security (RLS)** on every table.

| Role | Can |
|---|---|
| `viewer` | Browse regions, suburbs and maps; download exports of published regions |
| `labeller` | Viewer, plus label pool and garden validation items |
| `editor` | Labeller, plus create regions, run pipelines, allocate suburbs and providers, edit water rates, publish a region |
| `admin` | Everything, including managing users and roles, service keys (via secrets, never shown), refresh schedules |

- New Google sign-ins get `viewer`, or wait for approval: **pending** status until an admin approves them (configurable). An optional email-domain allowlist is possible.
- Every edit is recorded in `audit_log` (who, when, table, row, old and new values).

## 3. Architecture

```
Browser SPA (static; GitHub Pages / Vercel / Netlify)
  └─ supabase-js (anon key + user JWT; RLS does all authorisation)
Supabase
  ├─ Postgres + PostGIS   living database (section 4)
  ├─ Auth (Google)        roles in profiles
  ├─ Storage              imagery chips, export bundles, run logs
  ├─ Edge Functions       light API calls: Stats NZ ADE, Datafinder, LINZ WFS, Open-Meteo
  │                       keys held in Supabase secrets; never sent to the browser
  └─ pg_cron              schedules refresh jobs (section 6)
Worker (Python container: GitHub Actions runner, Fly.io, or a local machine)
  └─ heavy jobs, one region at a time: imagery tiles → pools / vegetation; LINZ layers (no national runs, section 20)
     polls a `jobs` table, writes results back with a service-role key held only by the worker
```

- **Why a worker:** imagery processing needs GDAL, rasterio and OpenCV, minutes per tile and gigabytes of reads. That exceeds Edge Function limits. The pilot's Python code becomes the worker with minimal change.
- **Frontend:** TypeScript plus a light framework (e.g. Svelte or React with Vite) and MapLibre GL for maps. The existing pages' visual language (stages, colour tokens, dark mode) carries over.
- **Living database:** every source row records `source`, `source_version` (e.g. capture ID, census year, LDS changeset date) and `fetched_at`. Refreshes add new versions instead of overwriting, so any export can be reproduced for an `as_of` date.

## 4. Data model (core tables)
All geometries are NZTM (EPSG:2193) with a PostGIS GIST index.

| Table | Key | Main columns | Source |
|---|---|---|---|
| `regions` | id | name, TA list, suburb list, imagery capture(s), status (draft/processing/published) | editor |
| `suburbs` | linz_id | name, type, territorial_authority, geom, population_estimate | LINZ 113764 |
| `m_suburbs` | id | M_SUBURB, M_TERRITORY, PRVDR, other spellings | user lists (`nz_suburb_map`, `nz_suburb_provider`) |
| `m_suburb_links` | m_suburb_id, linz_id | allocation, share rule | Allocate workflow |
| `sections` | parcel_id | appellation, intent, survey_area, polygon_m2, geom, suburb_id, sa2_code | LINZ 50772 |
| `titles` | title_no | type (Freehold / Cross lease / Unit title…), issue_date, spatial_extents_shared, parcel links | LINZ 50804 |
| `buildings` | building_id | geom, area_m2, capture_source | LINZ 101290 |
| `addresses` | address_id | geom, unit, suburb_locality, is_land | LINZ addresses |
| `dwellings` | id | section_id, title_no, SECTION_TYPE, NUM_SECTIONS, housing_type (detached / multi-unit; storeys when LiDAR is added) | derived (reference-builder logic) |
| `imagery_captures` | id | s3 prefix, year, resolution, bands, calibration (pool thresholds or model version) | LINZ S3 STAC |
| `section_imagery` | section_id, capture_id | valid_m2, open_m2, veg_m2, building_m2, unbuilt_m2 | worker |
| `pool_candidates` | id | capture_id, geom (point + polygon), area_m2, colour features, tool verdict, section_id | worker |
| `validation_items` / `validation_labels` | item_id / (item_id, user_id) | chip path, task (pool/garden), tool verdict; label, timestamp | validation workflow |
| `sa2` | sa2_code | name, geom, version (2023) | Datafinder 111206 |
| `census_values` | sa2_code, dataflow, year, dims (jsonb) | value, status (c / _U) | ADE |
| `census_metrics` | sa2_code, year | households, % separate/joined, bedrooms, % owner (by type), hh size, median income | derived |
| `climate_daily` | grid_cell_id, date | rain, Tmean, Tmax, ET0 | Open-Meteo (fetched once per grid cell, mapped to suburbs) |
| `water_rates` | PRVDR, valid_from | CHARGING_TYPE, FIXED_PA, VOLUMETRIC_PA, THRESHOLD_Lpd, DATE_EST, source URL, verified | `WATER` constant plus editor edits (history kept for the price variable) |
| `providers` | PRVDR | name, aliases, TAs served, legacy code | reference builder; codes are **uppercase letters and digits only** (`index/providers.csv`) |
| `jobs`, `job_runs` | id | type, region, params, status, log, counts | orchestration |
| `exports` | id | region, as_of, format, file in Storage, checksum | export workflow |

### Derived views (what users consume)
- `v_suburb_metadata` (one row per M_SUBURB or LINZ suburb × year): the paper's variables except DWU:
  - `HhSize`, `Income`, `BRooms`, `Owner` (census, apportioned SA2 → suburb by residential sections)
  - `PercPool`, `PoolArea` (imagery, latest or by capture year)
  - `GardSize` (vegetated m², mean and median), `Unbuilt`, `LotSize`, `Footprint`, `ImperviousProxy` (unbuilt − vegetated)
  - `PctDetached` / `PctJoined` (census and titles), `MedianTitleAge` (title issue_date)
  - `Price` (volumetric water + wastewater $/m³ from `water_rates`; real-terms using CPI)
  - `Temp`, `Rain`, `ET0`, `Deficit`: daily, monthly, and summer-February / winter-June
  - `UrbanRural`, `HH_COUNT`, `PRVDR`
- `v_suburb_metadata_by_type`: the same split detached vs multi-unit where the source supports it (bedrooms, owner, lot, garden, pool).

## 5. Workflows (app stages)
The stage layout of the original tool is kept and extended.

1. **Region:** choose TA(s) and suburbs, or draw an area. The app shows which LINZ imagery captures with near-infrared cover it, and lets you queue the pipeline.
2. **Load:** LINZ layers (suburbs, parcels, titles, buildings, addresses) through the WFS Edge Function or the worker for large areas. Optional user lists (`nz_suburb_map.csv`, `nz_suburb_ref.csv`, `nz_suburb_provider.csv`) and config import (`nz_suburb_builder_config.json`).
3. **Allocate:** suburbs, providers and duplicates, as in the reference builder; saved to `m_suburb_links` and `providers`.
4. **Imagery:** worker runs pools and vegetation per capture, with progress. Calibration is per capture.
5. **Validate:** the arrow-key labeller (← not pool, ↑ water not pool, ↓ unknown, → pool; gardens ← too much, ↑ about right, → too little, ↓ unknown). Multiple labellers; agreement and per-capture precision / recall shown. Labels feed calibration: thresholds, or a small classifier trained on blob features with a held-out test split.
   - **Validation pack** (labeller role): exports the imagery tiles flagged for visual validation and the matching outcome format, so validation can also be done outside the app, e.g. in QGIS or by a contractor. See section 19.
6. **Context:** census (ADE) and climate (Open-Meteo) fetch and refresh; SA2 → suburb apportioning.
7. **Explore:** maps and tables of `v_suburb_metadata`; distributions; comparison across regions.
8. **Export:** section 7. A region must be **published** (editor) before viewers can export it.

## 6. Keeping the database "living"

| Source | Refresh | Mechanism |
|---|---|---|
| LINZ parcels, titles, buildings, addresses | Weekly | LDS changesets (WFS `changeset` endpoint) by region bbox |
| LINZ imagery | When a new capture appears in `nz-imagery` STAC | Weekly STAC poll → job queued for the editor to approve |
| Stats NZ census | Per census release (2028…) | Manual trigger; dataflow version recorded |
| Stats NZ CPI | Quarterly | Edge Function |
| Open-Meteo climate | Daily (append yesterday) or monthly | pg_cron → Edge Function; one call per grid cell |
| Water rates | Annual (July) | Editor workflow with verification status and source link |

## 7. Exports
### 7a. Compatible with the original `suburb_lookup.html`
Same file names, columns, delimiters and encoding, so the files drop straight into the original tool (including its Report stage):

| File | Columns / format |
|---|---|
| `nz_suburb_ref.csv` | M_SUBURB, TYPE, M_TERRITORY, M_SUBURB_HH_COUNT |
| `nz_household_ref.csv` | M_SUBURB, M_DWELLING_ID, SECTION_TYPE, SECTION_SIZE_M2, NUM_SECTIONS, SECTION_AVG_M2 |
| `nz_urban_rural.csv` (**tab-separated**) | SUBURB, TYPE, PROVIDER, NOTE |
| `nz_water_rates.csv` | PROVIDER, CHARGING_TYPE, FIXED_NZD_PA (NZD/yr), VOLUMETRIC_NZD_PER_M3 (NZD per m³), THRESHOLD_L_PER_DAY, DATE_EST, NOTE (the original tool's FIXED_PA, VOLUMETRIC_PA and THRESHOLD_Lpd are an export option; VOLUMETRIC_PA was always NZD per m³, not per year) |
| `nz_suburb_map_allocations.csv`, `nz_suburb_ref_dropped.csv`, `nz_household_ref_dropped.csv` | as the original |
| `nz_suburb_demographics.csv` | M_SUBURB, M_TERRITORY, PRVDR, then one column per metric. **New metric columns** include PercPool, GardSize, etc. |
| SA2-keyed wide tables | One row per SA2, for the original tool's *Demographics* loader (wide format, columns as measures) |
| `nz_suburb_builder_config.json` | `tool`, `version`, `inputs`, `outputs`, `settings`, `prvdrMatches`, `suburbAllocations` |
| Build zip | Optional: `nz-suburb-builder_YYYYMMDD-HHMMSS.zip` layout, so **Restore last build** works |

### 7b. Analysis formats
- `suburb_metadata_panel.csv` / `.parquet`: suburb × year (× season) panel ready for panel models (fixed or random effects), with a data dictionary.
- `section_metadata.parquet` (editor only, if property-level output is enabled): per-section values, **without** pool flags in public exports (privacy, section 10).
- GeoPackage: suburbs, SA2s and sections with metrics.
- `climate_daily.csv.gz` per suburb.
- Every bundle includes `README.md`, `DATA_DICTIONARY.csv`, `ATTRIBUTION.md` and `manifest.json` (as_of, source versions, app version, checksums).

## 8. External services and keys

| Service | Credential (Supabase secret) | Used by |
|---|---|---|
| LINZ Data Service | `LINZ_API_KEY` | Edge Function and worker |
| Stats NZ Datafinder | `STATSNZ_DATAFINDER_KEY` | Edge Function |
| Stats NZ ADE | `STATSNZ_ADE_KEY` (primary; secondary kept for rotation) | Edge Function |
| Open-Meteo | none (non-commercial free tier); `OPENMETEO_API_KEY` if commercial | Edge Function |
| LINZ imagery (S3 `nz-imagery`) | none | worker |
| Google OAuth | client ID and secret (Supabase Auth settings) | Auth |

Keys live only in Supabase secrets and the worker's environment. They are never in the repo, the browser, logs or exports. Locally, `~/.config/{linz,statsnz}/…` files with mode 600 are read via `keys.py`.

## 9. Quality and validation
- Pools: per-capture precision and estimated recall from labels. A capture must pass a threshold (e.g. precision ≥ 95%, recall ≥ 80%, on ≥ 150 labelled chips) before its pool metrics are published.
- Gardens: share of sections labelled "about right" (pilot: 90 of 90 by the user; 82 of 86 judged by Claude).
- Census: suppressed cells (`c`, `_U`) flagged; SA2 → suburb weights recorded.
- Climate: grid-cell ID stored; suburbs sharing a cell are flagged as such.
- Area check: polygon area vs survey area (pilot: 98–99.5% within 1%).

## 10. Privacy and ethics
- Public and viewer exports are aggregated to suburb or SA2, never per-property pool or garden flags. Property-level tables are editor-only and never public.
- No owner names: use LINZ *NZ Property Titles* (open), not the *Including Owners* layer.
- Validation chips are aerial imagery of private sections. They're kept in private Storage and served only to signed-in labellers.

## 11. Licensing and attribution
- **Code:** Apache-2.0 (`LICENSE`).
- **Data outputs:** CC BY 4.0 (`LICENSE-DATA`), with `ATTRIBUTION.md` in the repo and in every export:
  - Toitū Te Whenua LINZ (CC BY 4.0), with imagery credited per survey;
  - Stats NZ (CC BY 4.0);
  - Open-Meteo / Copernicus ERA5 (CC BY 4.0).
- Open-Meteo's free API tier is **non-commercial**. Commercial deployments need an Open-Meteo key.

## 12. Supabase project setup
**Current state (2026-11-23):** a Supabase account exists, but no project yet. These steps create it. Everything below is the target configuration; the starting schema is in `supabase/migrations/0001_init.sql`.

### 12.1 Create the project
1. In the Supabase dashboard, create a new project in the organisation. Name it `explore-nz-suburb-water`.
   - **Region:** Sydney (`ap-southeast-2`), the closest to NZ. LINZ imagery is also in `ap-southeast-2`, so the worker's reads stay in-region.
   - **Plan:** Free is enough for the pilot regions. As regions accumulate one at a time, Pro may be needed for database size (section 16).
   - Save the generated database password in a password manager. Don't commit it.
2. Install the Supabase CLI locally and link it:
   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   supabase db push          # applies supabase/migrations/*.sql
   ```
3. Under **Database → Extensions**, enable `postgis`, `pg_cron` and `pg_net` (the migration also runs `create extension if not exists`).
4. Under **Storage**, create the buckets:

| Bucket | Public | Contents |
|---|---|---|
| `exports` | no (signed URLs) | export bundles |
| `chips` | no | validation image chips (labellers only) |
| `public-exports` | optional, yes | published region metadata, if section 16 Q3 is "public" |

5. **Secrets** (Project settings → Edge Functions → Secrets, or `supabase secrets set`): `LINZ_API_KEY`, `STATSNZ_ADE_KEY`, `STATSNZ_DATAFINDER_KEY`, and `OPENMETEO_API_KEY` (only for commercial use).
6. **Keys used by clients:**
   - The browser uses only the project URL and the **anon** (publishable) key. These are safe to ship, because RLS enforces access.
   - The **service-role** key goes only to the worker and Edge Functions. Never commit it or ship it to the browser.
   - See `.env.example`.

### 12.2 Schema, roles and RLS
- `profiles(id uuid primary key references auth.users, email, display_name, role app_role default 'viewer', status text default 'pending', created_at)`.
  - A trigger on `auth.users` inserts the profile at first sign-in.
  - `app_role` is an enum: `viewer`, `labeller`, `editor`, `admin`.
- A helper `has_role(min app_role)` (`security definer`, `stable`) returns true when the caller's profile is `active` and their role ranks at least `min`. Every policy uses it.
- Policy pattern:

| Table group | select | insert / update / delete |
|---|---|---|
| Reference data (suburbs, sections, titles, buildings, sa2, census, climate, water rates) | `has_role('viewer')`, and the region is `published` or the caller is an editor | `has_role('editor')`; worker via service role |
| `section_imagery`, `pool_candidates` (property-level) | `has_role('editor')` only | worker via service role |
| `validation_items` | `has_role('labeller')` | `has_role('editor')` |
| `validation_labels` | own rows for labellers; all rows for editors | own rows only (`user_id = auth.uid()`) |
| `jobs` | `has_role('editor')` | `has_role('editor')` |
| `profiles` | own row; all rows for admin | admin only (role and status changes) |
| `audit_log` | admin | triggers only |

- Views such as `v_suburb_metadata` are created `with (security_invoker = true)`, so the underlying policies apply.
- **Storage policies:**
  - `chips`: read for `has_role('labeller')`.
  - `exports`: read for the owner or editors. Writes only via service role.

### 12.3 Edge Functions
> **Revised (section 17):** data connectors run in the Python worker, so the codebase stays single and matches the pilot. Edge Functions stay thin: auth checks, `queue-job`, signed export URLs, and starting worker runs. The `fetch-*` functions below remain an option for light refreshes if a TypeScript port is wanted later.
| Function | Role required | Does |
|---|---|---|
| `fetch-linz` | editor | WFS by region bbox (suburbs, parcels, titles, buildings); upserts with `source_version` |
| `fetch-census` | editor | ADE dataflows for the region's SA2s; writes `census_values`, refreshes `census_metrics` |
| `fetch-sa2` | editor | Datafinder SA2 2023 (layer 111206) |
| `fetch-climate` | cron / editor | Open-Meteo archive per grid cell; appends `climate_daily` |
| `queue-job` | editor | inserts a `jobs` row for the worker (imagery and bulk loads) |
| `build-export` | viewer | builds the export bundle (section 7) into `exports` and returns a signed URL |

Each function checks the caller's JWT and role first (`has_role` via RPC), then uses the service-role client.

### 12.4 Scheduling (`pg_cron` + `pg_net`)
- Daily 03:00 NZT: `fetch-climate` (append yesterday).
- Weekly: LINZ changesets for each published region; STAC poll for new `nz-imagery` captures.
- Quarterly: CPI.

## 13. Google sign-in (Supabase Auth)
**Current state:** a Google Cloud account exists, but no OAuth client yet.

1. **Google Cloud console:**
   - Create a project `explore-nz-suburb-water`.
   - Under **APIs & Services → OAuth consent screen**, choose user type **External**. Fill in app name, support email, the app domain (GitHub Pages or a custom domain) and the privacy-policy link. The authorised domains are `water-rha-nz.github.io` and `<project-ref>.supabase.co`, not `supabase.co`: both `github.io` and `supabase.co` are public suffixes.
   - Scopes: `openid`, `email`, `profile` only.
   - Publish the app. While it is in "testing", only listed test users can sign in.
2. **Credentials → Create OAuth client ID:** type **Web application**.
   - Authorised JavaScript origins: the app URL(s), e.g. `https://water-rha-nz.github.io` and `http://localhost:5173`.
   - Authorised redirect URI: **`https://<project-ref>.supabase.co/auth/v1/callback`**.
3. **Supabase dashboard → Authentication → Providers → Google:** enable it and paste the client ID and secret.
4. **Supabase → Authentication → URL configuration:**
   - Site URL: the production app URL.
   - Additional redirect URLs: preview and local URLs.
5. **Client code:**
   ```js
   await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
   ```
   The session JWT is then sent with every query, and RLS uses `auth.uid()`.
6. **Approval flow:**
   - New users arrive as `viewer` with `status = 'pending'`. An admin sets `status = 'active'` (and the role) on the Users page.
   - Optional: auto-activate allowlisted email domains (`app_settings.auto_approve_domains`).
7. Sign-out clears the session. Admins can revoke a user by setting `status = 'disabled'`, which makes `has_role` false immediately.

## 14. Repository layout and the static demo
```
LICENSE                 Apache-2.0 (code)
LICENSE-DATA            CC BY 4.0 legal code (data, exports, labels)
ATTRIBUTION.md          source credits (also shipped in every export)
docs/SPEC.md            this document
supabase/migrations/    SQL migrations (schema, RLS, functions)
demo/                   static demo (GitHub Pages): index.html + data/*.json
index/                  per-region source index: API request templates for 67 TAs (section 18)
tools/                  build_source_index.py (and, from M2, build_demo_data.py)
backend/                Python worker: Dockerfile, requirements, package layout (section 17)
docs/examples/          example GitHub Actions workflow for the worker
.env.example            client and worker configuration names (no values)
```
**Static demo (`demo/`):** a single HTML page that exemplifies this spec without the stack.
- It has all eight stages, with sign-in and roles simulated, and runs on the Taupō and Tauranga pilot data.
- Exports use the original tool's formats, plus the panel, data dictionary, attribution and manifest, all generated in the browser.
- It contains aggregates only (section 10): suburb outlines and statistics, SA2 census values, climate per grid cell, and validation summaries. No property-level pool or garden values and no image chips.
- The one exception is the public LINZ section sizes used by the `nz_household_ref.csv` export.
- The demo data is regenerated from pilot outputs by `build_demo_data.py`, which is in the pilot workspace and will be moved to `tools/` in M2.

## 15. Milestones
1. **M1 Foundation:** Supabase project, PostGIS schema, Google Auth, roles and RLS, jobs table, CI.
2. **M2 Port reference builder:** Load / Allocate / Explore / Export against the database; compatible exports (7a) byte-compatible with the HTML tool, with golden-file tests against `nz_suburb_lookup/data`.
3. **M3 Connectors:** Python worker connectors driven by `index/source_index.json` (LINZ WFS, Datafinder, ADE, Open-Meteo, imagery STAC); census metrics; climate daily.
4. **M4 Worker:** imagery pipeline (pools, vegetation) as a containerised job; per-capture calibration.
5. **M5 Validation:** labeller in the app, multi-user; calibration from labels; quality gates.
6. **M6 Panel and exports:** `v_suburb_metadata`, panel export, data dictionary, manifests.
7. **M7 Living refresh:** pg_cron schedules, changesets, STAC polling, audit.

Pilot data (Taupō and Tauranga: regions, outputs, 552 user labels, 552 Claude labels) is migrated in M1–M5 as seed and test data.

## 16. Open questions
1. Hosting for the worker. **Decision:** GitHub Actions; there are no national runs (section 20).
2. Should viewers need approval, or is any Google account a viewer?
3. Publish completed regions' metadata openly (e.g. a public read-only export bucket) or keep it behind sign-in?
4. Low-rise vs high-rise split: add LINZ LiDAR heights (M8)?
5. Supabase plan size: the free tier holds a handful of regions; move to Pro as more regions are prepared.

## 17. Back-end: running the Python worker
### 17.1 Why Python, and what runs where
The pilot pipeline is Python: GDAL/rasterio, OpenCV, geopandas, pandas and requests. Supabase Edge Functions run Deno (TypeScript) and can't host these libraries. They also have short time limits. So:

| Component | Runtime | Responsibilities |
|---|---|---|
| Browser app | static JS | UI; reads data through supabase-js under RLS |
| Edge Functions | Deno | thin: check the caller's role, insert `jobs`, start a worker run, sign export URLs |
| **Worker** | **Python 3.12 container** | everything heavy or keyed: connectors (via the source index), imagery (pools, vegetation), census metrics, climate, aggregation, export bundles, validation packs |
| Postgres (Supabase) | SQL | storage, RLS, `claim_job()`, materialised aggregates |

### 17.2 Package layout (`backend/`)
```
backend/
  Dockerfile              python:3.12-slim + wheels (rasterio, geopandas and pyogrio ship their own GDAL)
  requirements.txt
  nzsw/
    cli.py                nzsw run --ta "Taupo District" --steps linz,census,climate,imagery,aggregate
                          nzsw worker   (claim and run queued jobs until none remain)
    index.py              loads index/source_index.json, resolves {placeholders}, runs steps in dependency order
    keys.py               secrets from env (GitHub/Cloud secrets) or ~/.config files; redact() for logs
    connectors/           linz.py, statsnz.py, openmeteo.py, imagery_stac.py   (pilot: suburb_pilot/connectors)
    imagery/              detect.py (windowed COG reads, pools + vegetation), calibrate.py (labels -> thresholds/model)
    metrics/              census.py (SA2 -> suburb), aggregate.py (section -> suburb), panel.py
    exports/              writers shared with the demo formats (section 7), validation pack (section 19)
    db.py                 psycopg via the Supabase connection pooler; COPY for bulk upserts; PostGIS from WKB
```

### 17.3 Job flow
1. An editor presses **Queue** in the app. The `queue-job` Edge Function checks `has_role('editor')` and inserts `jobs(type, region_id, params)`.
2. The function **starts a worker run** with a GitHub `repository_dispatch` or `workflow_dispatch` event. An always-on worker would poll instead.
3. The worker claims work atomically:
   ```sql
   create function claim_job() returns jobs language sql as $$
     update jobs set status = 'running' where id = (
       select id from jobs where status = 'queued' order by created_at for update skip locked limit 1)
     returning *; $$;
   ```
4. It runs the steps for the region from the source index (section 18). Every write is an **idempotent upsert** keyed on natural keys plus `source_version`, so a failed run can simply be re-run. Per-tile imagery results are kept, so reruns skip finished tiles.
5. It writes `job_runs` (log, counts, durations) and sets `jobs.status` to `done` or `failed`. The app shows progress through Supabase Realtime on `jobs`.
6. Database access uses a dedicated Postgres role `worker`, granted insert/update on the data tables and nothing on `profiles` or `audit_log`. That avoids handing the full service-role key to the worker. Storage uploads (chips, exports) use a Storage key scoped to those buckets.

### 17.4 Where to run it
The **same Docker image** runs on all of these:

| Option | Fit | Limits / cost | Use for |
|---|---|---|---|
| **GitHub Actions** (`workflow_dispatch`, `repository_dispatch`, `schedule`) | No infrastructure; the repo is public, so standard runners are free | 6 h per job; about 4 vCPU / 16 GB on public-repo runners; secrets in repo or environment secrets | **M1–M5**: per-TA runs (Taupō imagery about 10 min, Tauranga about 2 min on 4 CPUs); daily climate cron |
| ~~Google Cloud Run Jobs~~ | **Not used.** Scaling out would only help national runs, which are ruled out (section 20). | — | — |
| Small always-on VM (Fly.io, Railway, a Lightsail-type host) | Simplest polling worker | monthly fee even when idle | If runs become frequent |
| Your own machine | Zero cost; same CLI and the same limits | manual | Debugging; single-region runs |

**Decision:** GitHub Actions, using `docs/examples/worker.yml`. A run is one region (or one part of a large TA) and fits well within the 6 h job limit. The queue stays in Postgres, so the trigger can change without touching the app. `concurrency: worker` keeps one run at a time, so two runs never share a free key's budget at once.

Note: pushing files under `.github/workflows/` needs a token with the `workflow` scope (`gh auth refresh -s workflow`). The example is kept in `docs/examples/` until then.

### 17.4a Image build, registry and spin-up
**Today nothing is hosted.** No image has been built, no workflow is active, and there is no Supabase project yet. The target lifecycle is:

1. **Build once per change.** A `build-worker` GitHub Actions workflow runs on push to `main` when `backend/**` or `index/**` change. It builds `backend/Dockerfile` and pushes the image to **GitHub Container Registry** as `ghcr.io/water-rha-nz/explore-nz-suburb-water-worker:<git-sha>` and `:latest`.
   - GHCR is free for public images and needs no extra account.
   - The image is about 600 MB: Python plus GDAL wheels, plus the source index.
2. **Trigger.** An editor presses *Queue* in the app.
   - The `queue-job` Edge Function inserts a `jobs` row.
   - It then calls the GitHub REST API (`POST /repos/water-rha-nz/explore-nz-suburb-water/dispatches`, event `job-queued`), using a fine-grained token stored as a Supabase secret and limited to that repo's Actions.
   - Cron schedules and manual "Run workflow" clicks also start runs.
3. **Spin-up (GitHub Actions).**
   - GitHub allocates a fresh **GitHub-hosted Ubuntu VM** (about 4 vCPU / 16 GB for public repos) in its own cloud. Neither you nor Supabase hosts it.
   - The workflow runs `docker pull ghcr.io/…-worker:<sha>` (about 30–60 s), then `docker run` with the secrets passed as environment variables.
   - Inside the container, `nzsw worker` calls `claim_job()`, runs the steps, writes results to Supabase, and claims the next job until the queue is empty.
   - The container exits and the VM is destroyed. Nothing stays running and there is no idle cost.
4. **No fan-out.** One container processes one claimed job: one region, or one part of a large TA. It processes tiles at most 4 at a time, and every external call goes through the limits client (section 20). There is no multi-container or national execution path.
5. **Data paths** during a run:
   - imagery is read straight from public S3 by COG window, with no download to disk;
   - LINZ, Stats NZ and Open-Meteo are reached over HTTPS;
   - results go to Supabase Postgres through the connection pooler, and to Supabase Storage for chips and exports.

Pushing the two workflow files (`build-worker`, `worker`) needs a token with the `workflow` scope.

### 17.5 Scheduled work
| Task | Trigger |
|---|---|
| Climate append (yesterday) | GitHub Actions `schedule` daily, or pg_cron → Edge Function → dispatch |
| LINZ changesets, STAC poll for new captures | weekly schedule; new captures create a `jobs` row for an editor to approve |
| Census refresh | manual, per census release |

### 17.6 Local development
`supabase start` runs the local stack (Postgres + Auth + Storage), then `docker build backend && docker run --env-file .env nzsw run --ta "Taupo District"`. Integration tests use the pilot regions as fixtures. Golden-file tests check that exports are byte-compatible with `suburb_lookup.html`.

## 18. Source index (per-region API requests)
`index/source_index.json`, generated by `tools/build_source_index.py`, holds every API request needed to prepare each of the **67 TAs served by the 64 providers** in the reference builder's water-rates table. That's 1,002 request templates, and **generating the index calls no data API**. Each entry has:
- the TA and its Stats NZ TA code, regional council and imagery folders;
- PRVDR and charging type;
- the TA's SA2 codes;
- `requests[]` (service, URL, params/headers, auth, `depends_on`, paging, expected output).

PRVDR codes are uppercase letters and digits only. The reference builder's 31 underscore codes are rewritten: council codes put the place abbreviation before the council type (`WDC_WHG` → `WHGDC`, `NCC_NPR` → `NPRCC`), and multi-district organisations keep their prefix (`IAWAI_HAM` → `IAWAIHAM`, `WWL_WAIPA` → `WWLWAIPA`). The old codes are kept as aliases (`index/providers.csv`), so files made with the reference builder still match.

The run order is: LINZ suburbs (filter by TA name; yields the bbox and suburb points) → parcels / titles / buildings / addresses (bbox, paged) → Datafinder SA2 and ADE census (chunks of 150 SA2s) → imagery collection list → STAC items → imagery job → Open-Meteo (at most 100 points per call) → provider pages for rate review. Keys are placeholders resolved from secrets at run time. See `index/README.md` for caveats.

## 19. Validation pack and outcome format
Labellers can export the tiles flagged for visual validation and get results back in a fixed format. The same item IDs are used in the app, the public demo and the local pilot app.

| File | Contents |
|---|---|
| `validation_tiles.csv` | `TILE_ID, REGION, CAPTURE_ID, COG_URL, STAC_URL, MINX, MINY, MAXX, MAXY` (NZTM), `ITEMS, POOL_ACCEPTED, POOL_REJECTED, GARDEN, LABELLED, FLAGS, PRIORITY` |
| `validation_items.csv` | `ITEM_ID, TILE_ID, REGION, TASK, GROUP, TOOL_VERDICT`, plus `X_NZTM, Y_NZTM, PARCEL_ID, CHIP_URL` **only for signed-in labellers** (omitted in public outputs) |
| `validation_outcome_template.csv` | `ITEM_ID, TILE_ID, TASK, LABEL, LABELLER, LABELLED_AT, NOTES`, with labels blank |
| `validation_outcome.schema.json` | JSON Schema 2020-12 for one outcome row; `LABEL` must suit `TASK` |

- **Flags:**
  - `calibration sample` (every tile with items);
  - `high miss rate` (at least 3 real pools among rejected candidates, and at least half of them);
  - `false positives`;
  - `unlabelled items`.
- **Priority:** 1 when a tile has any flag beyond the calibration sample.
- **Item ID:** `v` + the first 10 hex characters of SHA-1 of the internal item key, so IDs are stable and opaque.
- **Labels:**
  - pools: `pool`, `not_pool`, `water`, `unknown`;
  - gardens: `over`, `about_right`, `under`, `unknown`.
- `LABELLED_AT` is ISO 8601 with a time zone. `unknown` is discarded from the scores.
- **Import:** an uploaded outcome file is checked against the schema and item list (task match, allowed labels, labeller, timestamp). It's applied to `validation_labels` only if every labelled row is valid. Imported rows record `source = 'outcome-import'` and the labeller.
- Pilot check: the local app's pack and the demo's pack share all 552 item IDs. The pilot outcome file round-trips with 0 errors, and a corrupted row is rejected.

## 20. Usage limits and throttling (free keys only)
The app must work on the **free** keys and tiers of every service it depends on, and must never pull data at national scale. These limits are enforced in code by `backend/nzsw/limits.py`, which is tested in `backend/tests/test_limits.py`. They're also recorded in `index/source_index.json → meta.limits`.

### 20.1 One region per run, no national runs
- A run covers **one TA**. A TA larger than the per-run caps (**80 SA2s**, 60 suburbs, about 400,000 LINZ features, 12 climate cells, 250 imagery tiles) runs as **parts**: contiguous groups of SA2s, which Stats NZ codes in spatial order. The source index lists the parts.
  - 64 of 67 TAs run in one part.
  - Wellington City needs 2, Christchurch 3 and Auckland 8, which are queued separately and run on different days if budgets require.
- Multi-region and national requests are rejected before any call is made (`preflight` → `RunTooLarge` / problems). The app offers no "run all" action, and the worker has no national code path.
- Only one worker runs at a time (`concurrency: worker`), so the budgets apply to the whole project.

### 20.2 Budgets per service (per UTC day, set below the free limits)
| Service | Published free limit | App budget | Pacing | Cost model |
|---|---|---|---|---|
| Open-Meteo (no key) | 600/min, 5,000/h, **10,000/day**; non-commercial | **6,000/day, 3,000/h** | 1 request/s | weighted: locations × max(1, variables/10) × max(1, days/14) |
| LINZ LDS WFS | none published; 3,000 features/request default; ≤ 250,000/request advised | 1,500 requests/day; ≤ 400,000 features/run | 1 request/s, pages of 10,000 | 1 per page |
| Stats NZ Datafinder | none published (same platform as LINZ) | 300/day | 1 request/s | 1 per request (≤ 150 SA2s) |
| Stats NZ ADE | none published; fair use, shared keys may be throttled | 400/day | 1 request / 2 s | 1 per request (≤ 150 SA2s) |
| LINZ imagery (public S3) | no key | ≤ 250 tiles/run; ≤ 25 GB read/day | ≤ 4 parallel reads | bytes read (overview level only) |

**Climate cost control.** Open-Meteo counts long histories as many calls: 19 years for one location is about 491 calls. So:
- suburbs are grouped into grid cells (0.1°) before any call, and each cell is fetched once;
- the backfill starts in **2013**, the first census year used, which is about 361 calls per cell;
- cached cells only fetch the missing tail, so a daily top-up is 1 call per cell.

For scale, a typical single-part TA costs about 1,000–4,300 weighted calls. That's one region per day within the 6,000 budget, leaving room for top-ups. (The pilot's first pulls, one location per suburb from 2008 and repeated, used about 13,300 weighted calls in one day, more than the free cap. The per-cell design prevents this.)

### 20.3 Before a run: preflight
The worker estimates each run's cost per service, from the region's SA2s, suburbs, climate cells and features, and compares it with what's left of today's budget. If it doesn't fit, the job is **not started**: it is set to `scheduled`, with a reason, and the scheduler retries it the next UTC day. The app shows the estimate next to the *Queue* button, and the source index carries a heuristic estimate per part.

### 20.4 During a run: pacing and throttling
- **Pacing:** one request at a time per service, with the minimum interval above.
- **Ledger:** every attempt is counted, including retries, per service and per day/hour. In production this is the `api_usage` table; locally it's `~/.cache/nzsw/api_usage.json`.
- **429 / 503 / 502 / 504:**
  - honour `Retry-After` (seconds or HTTP date);
  - otherwise exponential backoff with jitter (5 s × 2ⁿ, capped at 10 min), up to 5 retries;
  - a 504 from LINZ also logs advice to reduce the page size;
  - S3's `503 SlowDown` counts as throttling.
- **Circuit breaker:** 3 throttled responses within 15 minutes pause that service for 6 hours. The job is parked as `paused_quota` and resumes from where it stopped, because all steps are idempotent upserts and cached tiles and cells are skipped.
- **Budget edges:**
  - a request that would exceed the **hourly** budget waits for the next hour;
  - one that would exceed the **daily** budget stops the run (`paused_quota`), to resume tomorrow;
  - a single request larger than the hourly budget is refused, and must be split.

### 20.5 Caching (don't re-request what we have)
| Data | Refresh |
|---|---|
| Census | once per census release (dataflow version recorded) |
| SA2 boundaries | once per boundary release |
| LINZ layers | weekly changesets for published regions, not full re-downloads |
| Imagery | per capture; processed tiles are never re-read |
| Climate | cells cached; only new days fetched |
| ADE dataflow structures and the geography code list | cached locally |

### 20.6 Adjusting download rates (download progress panel)
While a region downloads, the **Download progress** panel shows each service's calls made against the run's estimate, the time remaining at the current rate, and a rate control.
- **Editors** can raise or lower each service's rate (requests per minute), and its daily or hourly budget, while the run continues. A change applies to the next request.
  - In production the value is written to `app_settings.rates`; locally to `~/.config/nzsw/rates.json`.
  - The worker re-reads it before every request (`limits.effective()`).
- **Ceilings cannot be exceeded.** Values above them are clamped (`limits.set_rate()` → `clamped_to_ceiling`).
- **Automatic step-down:** if a raised rate is throttled (429 / SlowDown), it is halved, but never below the default. The change is logged with `reason = "auto: throttled"`, and the normal Retry-After / backoff / circuit-breaker rules still apply.

| Service | Default | Ceiling | Basis for ceiling |
|---|---|---|---|
| Open-Meteo | 60/min · 6,000/day · 3,000/h | 600/min · 9,500/day · 4,750/h | published free limits (600/min, 10,000/day, 5,000/h), minus a margin |
| LINZ WFS | 60/min · 1,500/day | 240/min · 5,000/day | none published: conservative fair use |
| Stats NZ Datafinder | 60/min · 300/day | 240/min · 1,000/day | none published (same platform as LINZ) |
| Stats NZ ADE | 30/min · 400/day | 120/min · 1,500/day | none published; shared keys get throttled |
| LINZ imagery S3 | 4 parallel · 25 GB/day | 8 parallel · 60 GB/day | public bucket; be a good citizen |

Raising rates never lifts the per-run region caps (section 20.1). A faster download is still one region.

## 21. Access model as deployed (2026-11-23)
- **Pages** serves the app, a landing page for signed-out visitors, and a reference file with NZ outlines, limits and the source index (no suburb results). The static demo isn't published.
- **Database:**
  - every public table has RLS (migration 0007 fails if one doesn't);
  - the `anon` role has no privileges on tables, views, sequences or functions, and default privileges for new objects are revoked too;
  - viewers see published regions only;
  - property-level imagery tables are editor-only;
  - chips are served to labellers by signed URL;
  - the worker uses its own role with explicit policies and no RLS bypass.


## 22. Batch preparation (Batch stage)
- **Select** territorial authorities by clicking them on the map (TA 2023 outlines, from Stats NZ Datafinder layer 111193, in `territorial_authorities`), or by ticking them in the table of 67 TAs with water charging rates. Both stay in sync.
- **Scope** each TA with the user's lists, using the rules of `suburb_lookup.html`. The files are read in the browser:
  - `nz_suburb_map.csv` (`M_SUBURB, PROVIDER, NZ_SUBURB_REF, M_TERRITORY`) keeps the LINZ suburb named in `NZ_SUBURB_REF`.
  - `nz_suburb_ref.csv` (`M_SUBURB, …, M_TERRITORY`) keeps `M_SUBURB`.
  - With both lists for a TA, keep a suburb when it is in **either** or in **both**.
  - `nz_suburb_provider.csv` (`M_SUBURB, Other spellings, PRVDR`) assigns PRVDRs and other spellings (separated by `;` `,` `|` `/`). It scopes a TA only when neither keep-list covers it.
  - Names match with or without macrons. `M_TERRITORY` (or the PRVDR's territories) places a row in its TA. Uploading a file also selects the TAs it names.
- **Queue:**
  - one `batches` row;
  - for each TA, a region (`ta-<code>`, or the existing region for that TA) with its `scope` and the user's `m_suburbs` rows;
  - one `prepare` job: `linz → imagery_index → imagery → census → publish_new → climate`.
  - Jobs run one at a time within budgets (section 20). Large TAs (more than one run part) need a suburb list.
- **Worker steps:**
  - LINZ: suburbs filtered by TA and scope, residential parcels with a building of at least 40 m², buildings, SA2s, climate cells;
  - imagery index: the newest RGB+NIR capture at 0.125 m or finer covering the region's buildings;
  - imagery: windowed reads; pools and vegetation per section; resumable;
  - publish metrics.

  Finished steps are skipped when a job resumes. Imagery hands long runs back to the queue before the runner's time limit.
- **Progress and output:**
  - per-region job status, and **Publish** (editors) once a region is done;
  - **Download tile list (CSV)**: the COG and STAC URLs of the tiles indexed for the batch;
  - the Export stage covers published regions.
- Verified on Kawerau District: 1 suburb, 2,777 sections, 7 tiles of the 2025 0.1 m capture, 20 pools. Climate was parked by the budget and resumed later.

## 23. Per-user API keys (Account stage)
- Each user can set their own LINZ, Stats NZ ADE, Stats NZ Datafinder and (optional, commercial) Open-Meteo keys. Keys are encrypted in **Supabase Vault** through `set_my_api_key` / `delete_my_api_key`. Users see only the last 4 characters (`user_api_keys`) and can't read keys back.
- The worker decrypts a key only through `job_api_key(job, service)` (worker role only), for the user who created the job. Without a user key it uses the project keys (GitHub secrets). The admin's keys are stored the same way.
- Budgets are counted per key owner (`api_usage.key_owner`), since each free-tier key has its own limits.

## 24. Shared data and reuse across accounts
Everything a job downloads goes into shared tables, whichever user's or the project's keys were used, so every approved user sees published regions. The worker checks what is already stored before requesting anything:

| Step | Reused when | Request still made |
|---|---|---|
| `linz` | sections already exist for a scoped suburb | one suburbs lookup to resolve the scope; parcels and buildings only for suburbs not yet stored |
| SA2 | sections already fall in stored SA2 boundaries | a Datafinder request only if some sections are unassigned |
| `census` | `census_metrics` already holds the SA2 | ADE only for missing SA2s; suburb apportioning is recomputed in SQL |
| `imagery_index` | every section is covered by indexed tiles | none |
| `imagery` | tiles already processed (`processed_at`) | none |
| `climate` | cells are shared between regions; days already stored | only new days |

A batch for a TA that already has a region reuses that region; the pilot regions carry their TA codes (021, 023). Verified: re-preparing Kawerau made one LINZ request (the suburbs lookup) and nothing else.

**1 Overview** is a read-only overview of the data already in the database, built from what the app loads at sign-in, with no extra queries and no jobs:
- totals: regions, LINZ suburbs (with housing), residential sections, SA2s, pools detected, providers;
- a map of regions with data;
- the selected region's details;
- a table of all regions: TA, PRVDR, suburbs, sections, SA2s, imagery capture, pools, gardens, census years, climate coverage, status.

Refreshing a region's data, job progress and download rates are on **3 Load**.

**Lazy loading.** Sign-in loads only an index of the regions (one row each: name, TA, PRVDR, status, timeline), not their suburbs, census or climate. **1 Overview** is a light landing page: a map of TA outlines (one cached request) with each region in the database outlined together with its suburbs (simplified outlines only, no data; one small request per region), where clicking a region loads it (loaded regions are filled), and the list of regions (filtered by the header's study), each with a *Load* button, plus *load this study's / all regions* and *load last session's regions*. A region's detail loads on demand when you load it there, add it on the data map, or open a per-region stage (Imagery, Validate, Context, Explore, Export), with a loading view meanwhile. The **detailed overview** (data map, symbols, comparisons, regions table, sources) appears on **3 Load** and **Explore**, for the loaded regions, with an *add regions* control. Refresh jobs and region timelines work from the index, without loading the region.

**Loading.** From the first moment after a refresh, a loading view shows each step (sign-in, profile, then each region as it loads) instead of an empty page.

**1 Overview: data map.** Stage 1 is named *Overview*. The header's study filters it to that study's TAs that have prepared data; when there are none, it says so and outlines the study's TAs. The map is a zoomable, pannable view of the data, kept light: all layers come from data loaded at sign-in plus one cached request for TA outlines.
- **Pan and zoom:** a drag moves only the viewBox, and layers are redrawn once it ends. Drag distance matches the cursor; the wheel zooms in proportion to the scroll, about the cursor; releasing anywhere ends a drag.
- **Suburb statistics, several axes at once:**
  - *layout:* geographic, or an equal-area tile grid (one square per suburb, in the free cell nearest its real centre);
  - *glyph:* **colour** (a continuous scale of one statistic), **radar** in the suburb's own shape (one wedge per statistic, up to 6, reaching toward the suburb's edge in proportion to the value), or **section make-up** (a square per suburb sized by its median section, divided into building, garden, pool and other);
  - *size axis:* a non-contiguous cartogram (area ∝ sections, titles or pools), or tile size in the tile layout;
  - census values come from the chosen census year.
- **Scales and legend:** continuous colour scales with a clearly coloured lightest step (not mistaken for "no data"). *Stretch* sets how values map to colour: **Rank** (default) places each suburb by its position among those shown, which spreads suburbs evenly even when one region stands apart; **Value** uses true values (logarithmic when right-skewed: all positive and skewness > 1). Diverging statistics are always centred on zero. Each spectrum shows its name above it and no printed values. Hover text (value under the cursor and span) sits on a fixed-height line beneath the spectrum, so nothing moves. Scrolling over a spectrum narrows or widens the range about the cursor, and a double-click resets it. Radar wedges use the same scales.
- **Radar wedges** show the spatial statistics only: owner-occupied %, separate houses %, bedrooms per dwelling, titles per km² and median section.
- **Summary symbols** (drawn large: a 26 px radar plus side icons): one symbol per group of suburbs; symbols that would overlap on screen merge into one. It has a compact radar of the spatial statistics; a pool dot (∝ pools) and a green-space dot (∝ green area) on its left; and climate on its right: a water drop filled by rainfall, a thermometer filled by mean temperature, and rising vapour (more and darker wisps for more ET₀). Each part can be switched off. Section-weighted means and totals are used for groups, and a symbol expands on hover. How much is merged depends on the zoom:
  - *zoomed out:* nearby suburbs (centres within ~60 px) merge into one symbol, never more than one per suburb;
  - *suburbs large on screen* (median > 260 px across): one symbol per suburb, with pools and green space as grid dots from `map_presence` (cells ≥ 100 m, ≥ 5 sections);
  - *full zoom* (under ~2.5 km): single pools at true size, each section's garden, and validation chips, from `map_items` (editors).
- **Summary of a clicked suburb or symbol** (below the map): four radars on the same axes (spatial statistics, garden, pools), each axis being its position among all suburbs in the database. The four are the suburb, its provider, its island (North/South, from the TA code) and all suburbs in the database, each group with the suburb's outline overlaid. A table follows, with every statistic for the suburb and a box-and-whisker bar per group (whiskers = range, box = middle half, line = median, ◆ = the suburb) and its rank. A merged symbol lists its other suburbs to switch to. "In database" means suburbs prepared so far, not all of New Zealand.
- **Explanations:** each statistic's note also says *why it matters* for residential water demand (e.g. title density shows how intensively land is subdivided: smaller lots and less garden per dwelling, more connections per km of pipe). Each spectrum, each *Scale suburbs by* option (a radio list: real area, or area ∝ sections, titles or pools) and the *Stretch* setting has an ⓘ superscript. Clicking it opens a short plain-language definition beneath (what the statistic is, how it is built from its sources, how the scaling works); clicking again closes it.
- **Suburb details** (click) appear below the map; **sources** are superscript references to the numbered list at the bottom of the page.

**Header.** The header shows the **study**: the saved configuration in use, selectable. Choosing one loads it and limits the region picker to its TAs. The region picker appears only on stages that work on one region (Imagery onwards).

## 25. Batch preparation: 2 Configure (2.1 Inputs and TAs → 2.2 Allocate → 2.3 Validate suburbs) → 3 Load
These two stages replace the reference builder's Load and Allocate stages. The stage bar runs 1 Region, 2 Configure, 3 Load, then Imagery, Validate, Context, Explore and Export; Configure has three sub-steps.
1. **2.1 Inputs and TAs:**
   - select TAs on a zoomable map (scroll to zoom, drag to pan, +/−, zoom to selection, reset) or in the 67-TA table;
   - the input files have distinct roles, and the tool builds on them:
     - `nz_suburb_provider.csv` (M_SUBURB, Other spellings, PRVDR) is the **study scope**: the study suburbs of interest and their provider;
     - `nz_suburb_map.csv` (M_SUBURB, PROVIDER, NZ_SUBURB_REF, M_TERRITORY) holds the **allocations** of study suburbs to LINZ suburbs;
     - `nz_suburb_ref.csv` (M_SUBURB, TYPE, M_TERRITORY, …) is the **LINZ suburb reference**;
     - without a provider file, map and ref act as keep-lists (either / both), as in the builder;
   - uploaded files apply **only to the selected TAs**: files never change the selection, but TAs they mention can be added with **Select them**;
   - **saving:** every Configure sub-step has a bar to name, save and export the configuration. A loaded configuration saves itself about a second after any change (PRVDRs, mappings, picks, timelines). Choosing a PRVDR for a TA also matches that TA's own file acronyms or unmatched codes (not saved PRVDR codes, and only codes no other TA uses) to it, so it reaches 2.2, the refined files and the builder config's `prvdrMatches`;
   - each selected TA's **PRVDR** is filled from the reference CSVs, resolved as the builder does: `nz_suburb_provider.csv` PRVDR, then `nz_suburb_map.csv` PROVIDER (the most common code among the TA's rows, through your matches; legacy codes, aliases and provider names map to current codes), then a loaded saved configuration, then the TA's saved provider. Provider rows (no M_TERRITORY in the builder's format) reach their TA through the same suburb or spelling in your map/ref lists, else the TA's LINZ suburbs. Your acronym is shown with the saved provider it resolves to (used for rates and stored in the database); codes matching no provider are flagged with a link to 2.2. Only a hand pick (`prvdr_manual`) outranks your files, and it can be reset;
   - each selected TA shows that PRVDR's **charging rates** (type, fixed $/yr, volumetric $/m³, date checked) with a link to the provider's **source**;
   - **timeline per TA, set independently:** each row has its own weather period (two text fields that accept typed or pasted dates such as `2012-01-01`, also `2012/01/01` or NZ-style `1/1/2012`; blank end = latest; invalid or reversed dates are rejected) and census-year pills (’13, ’18, ’23). A template above the table with *Apply to all* copies one timeline to every selected TA, which can then be changed individually. Regions already in the database have their own timeline editor in 3 Load (Refresh a region), saved to `regions.timeline` and used by the region's next climate/census job;
   - **saved configurations** (`batch_configs`) store the selected TAs, PRVDRs, keep rule, provider-code matches (`prvdr_matches`), allocations (`allocations`) and the resulting suburb names, never file contents; they are private to their owner;
   - **input files:** the builder config and the three lists, each in its own slot or several at once (routed by file name);
   - **study section in exported configs:** besides the builder's own fields, an exported config carries a `study` section: the configuration name, keep rule, timeline template and, per selected TA, its PRVDR (with name, origin and whether it was chosen by hand), the acronyms and unmatched codes from your files, its timeline (`weatherFrom`, `weatherTo`, `censusYears`), scope basis and suburbs in scope, picks, every study → LINZ mapping (how it was made, and whether excluded) and the LINZ suburbs to load. It also carries your three list files (name, separator, headers and rows) and the id of the saved configuration it came from. The list files live in the exported file only and are never stored in the database. The reference builder ignores the section. Importing the file here restores the TAs, PRVDRs, timelines, picks, scope and list files, so the CSVs needn't be loaded again, and selects the matching study in the header when it is one of your saved configurations;
   - **builder configs:** `nz_suburb_builder_config.json` from `suburb_lookup.html` can be imported (keep rule, `prvdrMatches`, `suburbAllocations`; it lists which of the lists it expects) and exported in the same format, keeping fields this app doesn't use (data folder, outputs, other settings).
2. **2.2 Allocate** (as the builder's Allocate tab):
   - every PRVDR / PROVIDER value in your files, with the saved provider it resolves to and a picker to assign or override it;
   - on opening, each selected TA's LINZ suburbs are loaded from the shared cache, so study names are cross-referenced without validating first;
   - **one table of study suburbs per TA** (from the provider file, or the keep-lists), each with its status: *not found* (listed first), *mapped* (by an allocation) or *matched* (by name or spelling), its LINZ suburbs as removable chips, and "did you mean" suggestions;
   - **assigning on the map:** tick one or more study suburbs, then click LINZ areas to assign them; clicking an area again unassigns it from all ticked suburbs. A study suburb can use several LINZ suburbs and a LINZ suburb several study suburbs. With nothing ticked, clicking an area ticks the study suburbs that use it;
   - untick *Load* to leave a study suburb out (`suburb_picks.skip`); earlier include/exclude picks still apply and can be cleared. Study suburbs not in your files can be added;
   - **finding suburbs:** names match ignoring macrons, case, punctuation and the abbreviations Mt/Mount, St/Saint, Pt/Point. Suggestions rank LINZ names by edit distance. *Locate not-found names* looks each name up in the **NZ Gazetteer** (LINZ official place names, layer 51681, through the `linz-suburbs` Edge Function, budgeted) and suggests the LINZ suburb containing each place's coordinates. *Re-fetch LINZ suburbs* refreshes a TA's list;
   - **LINZ suburbs of a TA:** LINZ lists 186 suburbs under more than one TA (e.g. "Tauranga City, Western Bay of Plenty District"). The fetch matches any listed TA exactly (Tauranga 32 suburbs instead of 27, Auckland 805 instead of 794), the shared cache is keyed by (suburb, TA), and a TA's list is served from the cache only after a complete fetch (`linz_suburb_fetch`; migration 0022). Earlier caches were refetched once;
   - **suburbs just outside the TA:** *Find not-found names* also searches LINZ nationally for each not-found name (action `nearby`) and keeps suburbs within ~8 km of the TA that aren't in its list. They are offered as ↗ suggestions with the council LINZ places them in and the distance. Choosing one adopts it into the TA's suburb list (action `adopt`; `linz_suburb_index.adopted`, `home_ta`; migration 0023) and assigns it. Adopted suburbs survive re-fetches of the TA and are loaded by the worker with the region;
   - **bulk and exclusions:** *Select all shown*, *Load all shown*, *Exclude all shown*, and a Load / Excluded toggle per row (matched and mapped alike);
   - **combine study suburbs:** treat one study suburb as another spelling of another. Its rows and LINZ suburbs join the kept one, which can be undone (`suburb_picks.alias`);
   - **incomplete allocation is flagged:** the TA buttons and the Next button show how many study suburbs are still unassigned, and moving on to 2.3 asks for confirmation;
   - old builder configs keep working: allocations keyed on the provider list (M_SUBURB) and on the map list (NZ_SUBURB_REF, or M_SUBURB when blank) apply to the matching study suburbs;
   - derived data (scope, PRVDRs, allocation rows, SVG paths) is cached and recomputed only when its inputs change, so switching steps and clicking the map stay quick.
3. **2.3 Validate suburbs:**
   - each selected TA's scoped names are checked against LINZ suburbs (macron-insensitive); allocated rows count as matched, 2.2's picks apply; not-found names show "did you mean" suggestions;
   - the located suburbs are drawn on a zoomable map: in scope in blue, the TA's other suburbs in grey;
   - LINZ suburbs come from the `linz-suburbs` Edge Function, which is editor-only, uses the caller's key or the project key, counts against the key's daily budget, honours Retry-After, and fetches each TA **once into a shared cache** (`linz_suburb_index`, fresh for 30 days); Allocate and Validate share it;
   - the worker reads the same cache, so loading a validated TA makes no suburbs request.
   - **refined input files** (end of 2.2 and 2.3): your refinements (mappings, exclusions, added study suburbs) merged into the three files and saved as **new versions**, never over the originals: `<name>_v<N+1>_<yyyymmdd-hhmm>.csv`, with the same headers, separator and extra columns. Rows for TAs not refined (not selected, or LINZ suburbs not loaded) are kept as they were. *All three* also saves a builder config whose inputs point to the new versions. The refined provider file drops study suburbs whose LINZ suburbs were all excluded and adds study suburbs created in 2.2; the map file has one row per study → LINZ pair; the ref file lists the LINZ suburbs to load.
4. **3 Load:** directly under *Queue batch*, a **live progress panel** shows your recent batches. Each has an overall progress bar and, per region, the job status and each pipeline step (✓ done, ⏳ running, ⏸ paused at the daily limit, ✗ failed, ○ waiting) with its latest log line, reason and *resumes after* time. **Logs are anonymised in public:** the repository is public, so in GitHub Actions the worker prints only anonymous lines: a job token (salted hash, set `NZSW_LOG_SALT` or the database URL secret is used), step names, statuses and durations, and error types without messages. It prints no region or suburb names, IDs, coordinates, capture or tile names, dates or key usage. Full detail is stored only in `job_runs`, readable by the job's owner and admins. While a step runs, the worker reports every few seconds (`job_runs.progress`, `detail` = latest 12 lines, `updated_at`; migration 0025): LINZ pages and features downloaded, tiles processed with pools found, census tables fetched, climate cells. The panel shows the running step's progress bar, latest line, *updated N s ago* (flagged after 10 minutes without an update) and a *details* list. It refreshes every ~8 s while a step runs (15 s otherwise) and while the page is visible, and shows when the worker next runs (every 15 minutes). Batches run on the server (GitHub Actions worker), so refreshing or closing the page doesn't interrupt them. GitHub runs the 15-minute schedule only on a best-effort basis (it has gone hours without a run), so queuing a batch, or *Run worker now*, also asks the `kick-worker` Edge Function to start the worker. It is editors only and needs the secret `GITHUB_DISPATCH_TOKEN`, a fine-grained token for this repository with Actions: read and write. It skips the request when a run is already queued or in progress, or one was requested in the last 5 minutes. The imagery index fetches tile footprints 16 at a time and stops before the run's time limit (continuing next run). At start, the worker queues again any job left *running* with no activity for 3 hours, i.e. a run that was stopped. A region loads in small chunks, each retried twice, with progress on the loading screen: outlines 25 suburbs or SA2s at a time (`suburb_outlines`, `sa2_outlines`), SA2 codes 20 suburbs at a time (`sa2_codes_for`), census in batches of 100, climate one cell at a time (migration 0027, which also adds indexes and reloads the API config). The progress panel offers ↻ Restart on failed jobs and on running jobs with no activity for 20 minutes.  (`statement_timeout` for signed-in users; migration 0026); region outlines load simplified to 20 m, and a region that fails to load shows the error with *Try again*. Each worker run has **three parallel legs**, each claiming a different region (`claim_job` uses `FOR UPDATE SKIP LOCKED`); daily budgets are shared through the database ledger. Before downloading a part, the worker counts its parcels and buildings with a count-only LINZ request and halves the part until both are well within the per-run feature limit. **Imagery search:** the worker reads the public LINZ imagery catalogue (139 RGB+NIR captures with extents), so captures are found whatever regional folder they're in. It ranks them 12.5 cm or finer first (newest, then finest), then the next-finest resolutions (e.g. 20, 25, 30 cm). Tiles are chosen without downloading their descriptions, because a tile's footprint follows from its name on the national NZTM grid (Topo50 sheets from E 988000, N 6234000; checked against real tiles within 5 m). Captures are named by region only, so coverage is decided by geometry. Captures are **combined**: tiles from the best-ranked capture first, then the next capture for buildings still without imagery, and so on until every building is covered or no capture is left. The step reports the captures used and the share of buildings covered. Processing goes best capture first and analyses each section once, from its best capture, with each capture's own calibration. Coarser captures are noted (small pools may be missed there). If the catalogue can't be read, the region's folders from the source index are searched. A region without any RGB+NIR imagery covering its buildings no longer fails: the imagery steps finish with a note that pools and gardens aren't available, and census, metrics and climate continue. Large regions load **in parts**: each run stores at most 60 neighbouring suburbs' parcels and buildings, 80 new SA2s' census data and 250 imagery tiles, then the step continues in the next run until done (the suburb, census and imagery steps raise *continue* instead of refusing the region). Failed regions can be queued again with *Retry failed* (finished steps are skipped). *Queue batch* queues the TAs that are ready (validated, with suburbs to load). Each other TA shows why it isn't ready (not validated, validation failed, nothing to load, too large), and *Validate the rest* validates them from here. *Next* on the last TA of 2.3 goes to 3 Load (and on the last TA of 2.2 to 2.3). Queuing loads only validated LINZ suburbs (`regions.scope`) with the region's PRVDR (`regions.prvdr`). `m_suburbs` keeps your M_SUBURB names with the LINZ suburb each maps to, one row per allocated suburb. Then follow progress, publish, and download the tile list.

## 26. Privacy
- Users see only their own configurations, batches, jobs (plus scheduled project jobs), job runs, validation labels and exports, and usage of their own keys or the project's. Admins see everything.
- `created_by` columns are not readable by users. The rate setting doesn't record who changed it.
- Uploaded files are processed in the browser; only the resulting suburb names and mappings are stored.
- Development workspace: personal data was removed from test fixtures, and the full-access database login was deleted after setup. Tests use the worker's limited login and synthetic users.

## 27. Deploying database changes
- `.github/workflows/deploy-supabase.yml` runs when `supabase/migrations/**` or `supabase/functions/**` change on `main`, or by hand (Actions → Deploy Supabase → Run workflow). It links the project, prints a dry run, applies pending migrations, and deploys every Edge Function.
- Credentials are only in the GitHub `production` environment, restricted to `main`: secrets `SUPABASE_DB_PASSWORD` and `SUPABASE_ACCESS_TOKEN`, variable `SUPABASE_PROJECT_REF`. Development workspaces hold no database admin login.
- Auth settings (`config.toml`) are not pushed by the workflow; change them in the dashboard.

## 28. Labelling for every region, imagery in the browser, self-continuing worker

- **Labelling items:** when a region's imagery step finishes, the worker samples labelling items: 100 accepted and 100 rejected pool candidates, plus 60 garden sections (fixed pseudo-random spread). Each item stores its NZTM centre, its section outline and the public LINZ tile it lies in. Regions prepared earlier get items when imagery is re-run (*Refresh a region → Imagery*). Migration 0028.
- **Chips in the browser:** LINZ RGB+NIR tiles are public Cloud-Optimised GeoTIFFs (ZSTD) that allow cross-site range reads. The app cuts each chip from the tile with geotiff.js (pinned 2.1.3, integrity-checked, loaded only when needed). It draws the section outline in yellow and the candidate in red. For gardens, a second image marks vegetation in green, using the capture's NDVI rule. Pilot chips in private storage still work.
- **Validate** for worker-prepared regions shows counts across all labellers (`validation_tally`: aggregates only, no per-person rows). It gives precision, miss rate, estimated recall, the quality gate, a labellers-vs-tool table and garden verdicts.
- **Map zoom levels:** dots per grid cell, then one dot per section (editors), then, at views 1,200 m wide or less, the aerial imagery itself (any prepared region, read in the browser from the public tiles) under pool and garden rings, with vegetation tinted green by the worker's NDVI rule while the garden layer is on. Loads that finish after the map was redrawn draw on the map shown at that moment. A finer level replaces a coarser one only once its data has arrived, so dots never vanish while zooming. Suburb names are 14 px, semi-bold.
- **Worker chaining:** each run handles a capped part of each region. After the run, a `next` job checks for runnable jobs (same rule as `claim_job`) and, if any remain, dispatches the next run itself (at most 40 follow-ups in a chain). Queued batches therefore keep going without waiting for GitHub's schedule.
- **Study workbook (.xlsx):** on Export, one Excel file for the chosen study (or the export scope when no study is chosen), built in the browser with the user's own access and no third-party code.
  - Sheets: Overview (study, counts, regions); About (each sheet's rows, contents and source; metric definitions; sources and licences); the raw stored tables (regions, suburb metrics and census, SA2 census, monthly and daily climate, sections, imagery captures and tiles, validation counts, water rates, jobs, study configuration); then every CSV output as its own view sheet.
  - Property-level sheets (section imagery measures, pool candidates) appear only for editors.
- **Scope** on Export and Validate offers the chosen study ("Study: <name>") alongside one region and all loaded regions.
- **Budgets per key:** a user's usage is recorded as '<user>:<8-hex key fingerprint>', so a replaced key gets its own daily budget (migration 0029).

## 29. Blind second review (anonymous chips)

- **Chips:** after sampling labelling items, the worker renders each one as a plain JPEG (no georeferencing or metadata) under a random token. Pools show the candidate circled in red within its section (yellow). Gardens show the section beside a copy with vegetation tinted green. Stored in `review_chips` (migration 0033); not readable by app users.
- **Function `review-chips`:**
  - opened only by a single-purpose review key, checked against its SHA-256 in `review_keys` (migration 0034; only the hash is stored, so it can sit in the public repo). Revoke with `revoked = true`;
  - serves token, task and image only (no coordinates, tile, parcel, suburb, region or tool verdict) and records the reviewer's labels in `review_labels`;
  - JWT gateway check off (`.no-verify-jwt`), because the function checks its own key;
  - revoke by deleting the secret.
- **Validate** shows a "Second reviewer (blind) vs tool" table from aggregate counts (`validation_tally.second`).
- **Worker:** coverage for capture combining is judged per residential section (section region index, tile GiST index), and the worker session allows 10 min per statement (migration 0032).

## 30. Study sessions and step prerequisites

- **Study menu** (header): *All regions (no study)*, each saved study, and *+ New study*.
  - New study: clears Configure, opens 2.1, and asks for a name (**Save study** stores the regions, PRVDRs, allocations and timelines; never files).
  - All regions: Configure starts clean, and a region can be prepared without a study.
  - Choosing a saved study: loads its configuration and keeps only its regions in memory (others are unloaded; data loads per page).
- **Stage bar:** ✓ done, • to do, 🔒 needs earlier steps (hover for what's needed).
  - Data stages (Imagery, Validate, Context, Explore, Export) need a prepared region. Without one they show a *Before this step* checklist: study, 2.1 regions chosen, 2.3 suburbs validated, 3 Load queued (with each region's status), each with a Go button.
  - A chosen region that isn't prepared yet is named as such, with the prepared regions offered instead (no silent switch).
  - A region counts as prepared when its status is `published`, which the worker sets when it publishes the region's metrics (migration 0041 marked the regions already published), or when its loaded data has analysed sections. While a stage waits, the app re-checks the waiting regions' statuses every 30 s, so a region that finishes opens without a reload.
- **Configure** starts with the study being edited and an explicit first step: *choose the region(s) for this study*, with the number chosen. Steps 2.2 and 2.3 point back to 2.1 while none is chosen.

## 31. Database size (free plan) and admin tools

- **Building outlines dropped after use:** they're needed only while a region's imagery is analysed (roof masks); roof areas stay per section in `section_imagery`.
  - When every imagery tile of a region is processed **and the blind review of all its chips is complete** (migration 0038; checked after imagery and nightly), `drop_region_buildings` deletes its outlines, keeping any that also touch a region still in progress, and stamps `regions.buildings_dropped_at`. Migration 0037's one-off run, before the review rule existed, dropped the outlines of regions already finished.
  - Re-running imagery on such a region fetches each tile's outlines from LINZ in memory, and keeps the stored roof areas.
- **Compaction:** pg_cron runs `VACUUM FULL` on buildings (03:30 NZDT) and sections (03:45 NZDT), because deleted rows otherwise stay counted in the database size.
- **Admin page:**
  - database size against the 500 MB free plan, per table (`db_sizes`; the worker prints the same report, names and sizes only, through `db_sizes_worker`);
  - review keys: create (made in the browser, shown once, only the SHA-256 stored), revoke, restore.

## 32. Learned pool check (free: review labels train a classifier in the worker)

- **Inputs:** each pool candidate's measured features: water index (NDWI), mean R, G, B and NIR, blue−red and green−red contrasts, solidity, rectangularity and log area.
- **Training:** worker step `model`, per capture. It uses labels from labellers and the blind second reviewer (pool = 1; not pool or water = 0; unknown left out) to fit L2-regularised logistic regression with numpy, by Newton steps.
  - A quarter of the labelled items, chosen by item hash, are held back.
  - It trains once at least 30 labels (5 of each class) are available.
- **Use:**
  - every candidate of the region gets `p_model`;
  - when the model's held-back F1 is at least the fixed rules', its verdict (`model_pool`) replaces `tool_pool` in publishing and on the map; otherwise the fixed rules stay;
  - results are kept in `pool_models` (aggregates only; shown on Validate).
- **Next round:**
  - up to 60 candidates closest to p = 0.5 become new review items (`grp`/`tool_verdict` 'uncertain', left out of the precision and recall figures), and their chips are rendered;
  - when every chip of a region is labelled, `review_label` queues a retrain job (model, publish).
- **When it runs:** new batches run `model` after imagery (it waits for labels on the first pass); *Refresh a region* has a "Learned pool check" option; the worker reads labels as item and label only (migration 0039).

## 33. Export builder (configure, then fetch from the database)

- **Choices** (remembered in the browser):
  - regions: any region in the database, with Study, All and None shortcuts;
  - statistics: by source group; they set the metric columns of `nz_suburb_demographics.csv` and the data dictionary;
  - formats: the standard CSV outputs plus two new ones.
- **Fetching:** at export time, regions not in the session are fetched with the normal region loader for that export only, then released. Output is one .zip of CSVs or one .xlsx, each with `MANIFEST.txt`.
- **Periods:** both new formats follow each region's timeline: the region's own (3 · Load), else the study's for its TA (2 · Configure), else all stored data. Dates typed in the builder override them for every region. The builder lists each region's period, and the manifest records it with the census years.
- **`water_charges_by_period.csv`:**
  - from `water_rates` periods (`valid_from`); END is the day before the provider's next period, blank for the current one;
  - long shape: one row per component (FIXED NZD/yr, VOLUMETRIC NZD/m³, THRESHOLD L/day); wide shape: one row per period;
  - each provider's periods overlapping the union of its regions' periods; a REGIONS column names them.
- **`climate_timeseries.csv`:**
  - stored days from `climate_daily`, keyset paged, over each region's period (per cell: the union of its regions' periods, with a REGIONS column);
  - daily, monthly or annual: rain and ET₀ summed, temperatures averaged; DAYS and COMPLETE flag partial periods;
  - per climate cell, or per suburb (each cell's series repeated for its suburbs).

## 34. Household data and area per title holder

- **`household_rows(region, after, limit)`** (migration 0040; security invoker, paged by parcel id), one row per residential section:
  - LINZ facts: suburb, SA2, parcel intent, area, titles;
  - spatial measures: centre (NZTM to 0.1 m, lon/lat to 6 decimals), perimeter, compactness (4πA/P²);
  - imagery measures: roof, unbuilt, garden and assessed m² from `section_imagery`, and pools and pool m² (learned verdict where applied). Row-level security leaves these blank for non-editors.
- **`nz_household_ref.csv`:** the six standard columns first (suburb_lookup.html format), then SUBURB_LINZ_ID, SA2_CODE, PARCEL_INTENT, NZTM_X/Y, LON/LAT, PERIMETER_M, COMPACTNESS, ROOF_M2, UNBUILT_M2, GARDEN_M2, POOLS, POOL_M2 and IMAGERY_CAPTURE. An export-builder option keeps only the six standard columns.
- **`nz_suburb_hh_area_stats.csv`:** per suburb and measure, N, MEAN, MEDIAN, SD, P10, P25, P75, P90 and IQR of area per title holder:
  - LAND_M2_PER_TITLE (LINZ parcels and titles);
  - ROOF_M2_PER_TITLE, UNBUILT_M2_PER_TITLE and GARDEN_M2_PER_TITLE (imagery measures);
  - TITLES_PER_SECTION.

## 35. Explore: summary tables

- Below the map, for the regions in scope (the chosen study's loaded regions, else all loaded), with a data type selector (all statistics, or one source group: Imagery, LINZ, LINZ + imagery, LINZ titles, Stats NZ, Open-Meteo).
  - Study regions that are published but not loaded can be loaded from a button.
- **Per provider:**
  - regions, suburbs and residential sections;
  - for each statistic, the mean over the provider's suburbs weighted by residential sections (unweighted when sections are unknown), with the median, range and suburb count on hover.
- **Per suburb:** territory, provider, sections and each statistic; sortable by any column.
- **Downloads:** both tables as CSV; the provider CSV adds _MEAN_W, _MEDIAN, _MIN, _MAX and _N per statistic.
- **Billing** (beneath *Regions in this study*):
  - for each in-scope provider, every charging period from `water_rates`: start to the day before its next period, or *now*;
  - the charging type, fixed NZD/yr (water + wastewater), volumetric NZD per m³, threshold L/day, verified flag and date, and source link;
  - the row that applies today is highlighted;
  - read from the database when shown.

## 36. Water charges research

- **`data/water_rates_research.csv`:** one row per provider and start date, researched from each provider's official 2026/27 documents (rates resolution, annual plan funding impact statement, or fees schedule). Columns: PRVDR, VALID_FROM, CHARGING_TYPE, FIXED_NZD_PA (water + wastewater for a typical connected household), VOLUMETRIC_NZD_PER_M3, THRESHOLD_L_PER_DAY, VALUE_RATE_PER_DOLLAR (water + wastewater charged on property value, dollars per dollar), VALUE_BASIS (capital or land value), VERIFIED (yes / partly), WEBSITE_URL (the provider's rates or charges web page), POLICY_URL (its pricing policy document: rates resolution, funding impact statement or fees schedule), CHECKED, NOTE.
- **Rules:**
  - the charging type is always recorded;
  - a figure only where the source states it;
  - charges based on property value are quantified as a rate per dollar of capital or land value (a proxy cost per $1M of value), never presented as a flat figure; an average bill is not a fixed charge;
  - two sources per charge: the website link and the pricing policy document, either of which gives the figures;
  - plain wording: per household, per toilet, capital value, m³ (no rating jargon such as SUIP, pan or CV);
  - sample-property or average bills are never recorded as fixed charges;
  - per-scheme charges and other details go in NOTE;
  - verified only where read from the official document.
- **`tools/water_rates_migration.py NNNN`** writes a migration that upserts these rows into `water_rates` (0042 first batch; 0043 adds value_rate, value_basis, website_url and policy_url; 0044 corrects QLDC and adds Christchurch).
- **Billing (Explore) and the charge exports** show the value-based rate (per $1M of value) and both source links; `water_charges_by_period.csv` has a VALUE_BASED component.
- **Full tariffs** (`water_rates.tariff`, migration 0048) where a provider publishes one: Tiaki Wai's 2026/27 calculator parameters per city (Wellington, Hutt, Porirua, Upper Hutt), taken from the `data-rates` of its billing-page calculator and checked against its Pricing Policy (1 July 2026, POL_0416) and year-one charging page.
  - The calculator's own code isn't published with the page, so the app's **bill estimator** (Billing, Explore) rebuilds the residential formula from the parameters and the policy's rules: water, wastewater and stormwater by city, capital value, meter and m³ used, and SUIPs.
  - Results are labelled indicative.
- **Billing is per region / territory** (migration 0050).
  - `water_rates.ta_code` is the territorial authority a charge applies to; rows without it apply to every territory of the provider that has no rows of its own. The key is provider, territory and start date.
  - Billing (Explore) lists each region in scope with its territory, provider, and its territory's charge periods (else the provider-wide ones, marked as such). `water_charges_by_period.csv` gives REGION, TA_CODE and TERRITORY per row.
  - Tiaki Wai has one row per city: Wellington 047, Hutt 046, Porirua 044, Upper Hutt 045. The research file has a TA_CODE column.
- **Billing is keyed by territory** (migration 0052).
  - Every charge row carries its territorial authority; rows of providers that serve one territory were stamped with it.
  - Billing and `water_charges_by_period.csv` select charges by the region's territory, whichever provider bills it. A study may link a region to a provider outside that provider's jurisdiction; the charges shown stay the territory's, and the differing link is flagged (STUDY_LINKED_PROVIDER in the export).
  - Tiaki Wai's per-city rows cite each city's own billing page; all their figures appear in the Pricing Policy's section for that city.
- **PRVDR vs Provider.**
  - **PRVDR** is the acronym from the study's `nz_suburb_provider.csv`: a data key, kept verbatim (saved per territory in `batch_configs.prvdr_acronyms`, migration 0054). It is never replaced by an internal provider code; a territory without one shows "–".
  - **Provider** is the legal entity that acronym stands for, inferred from names, not from the territory a provider serves: an exact code, alias or name match among providers, else the names whose initials spell the acronym (providers' legal names and each territory's council, e.g. WCC = Wellington City Council), preferring the one tied to the acronym's own territory. Blank when nothing matches.
  - Billing stays keyed by territory; its Provider column names whoever bills that territory.
  - After a reload, the selected study is read again from the database (quietly) whenever it isn't the one already loaded, so PRVDR and the other saved choices show as configured. A study already loaded in the session, with its files, is never replaced.

- **Charge periods over each study timeline** (migration 0062). Charges are researched for every financial year (1 July to 30 June) that overlaps a study region's timeline, the same timeline used for climate, not only the current year.
  - One row per territory and start date; a period ends the day before the next one starts, and the last stays open.
  - The 2026-11-29 study: Kāpiti 2024/25 to 2026/27; Tauranga 2025/26 and 2026/27; Taupō 2014/15 to 2026/27 (its timeline runs from the climate start; 2013/14 isn't published online, and each water scheme had its own charge until 2020/21, Taupō Township's is used); Marlborough (Blenheim) and Lower Hutt 2026/27.
  - Mackenzie is still unrecorded: its website refuses automated downloads, so its documents need reading by hand.

## 37. Components to load (3 · Load)

- A checklist above *Queue batch* chooses what a batch prepares:
  - LINZ suburbs, sections and buildings (`linz`);
  - imagery: pools and gardens (`imagery_index`, `imagery`; needs LINZ);
  - learned pool check (`model`; needs imagery);
  - census (`census`; needs LINZ);
  - climate (`climate`; needs LINZ).
- Ticking a component ticks what it needs. Unticking imagery unticks the learned pool check. Unticking LINZ keeps the others, which then use the LINZ sections already stored for each region (flagged).
- `publish_new` (suburb metrics) always runs after the chosen components, in the order linz → imagery_index → imagery → model → census → publish_new → climate.
- The choice is remembered in the browser and recorded in each job (`params.steps`, `params.components`); the worker runs exactly those steps.
- **Editing a queued batch:** each unfinished batch in the progress panel has *✎ Components*, the same checklist pre-filled from its unfinished jobs. Saving rewrites those jobs' steps, for example to skip climate. Steps a region already finished are skipped as before, and a step in progress finishes first.
- **Commerce Commission charges disclosures** (Water Services Information Disclosure Determination 2026, clause 4.8 *Charges and IFF levies*) are the preferred pricing-policy source per provider and territory. They use a standard template: one row per charge with service, charge type, property use, area, circumstances, amount and basis, plus a cover sheet naming the provider, operating model and districts. First used for IAWAI (Hamilton City 016: $42 fixed + 0.00148824 per $ of capital value; Waikato District 013: $2,490.61 + $2.74/m³ metered; migration 0055).

## 38. Valid geometries

- Some outlines delivered by LINZ are invalid polygons; a union over them fails ("TopologyException: unable to assign free hole to a shell"), which broke `region_centroids` at sign-in.
- Migration 0056:
  - `region_centroids` uses the centroid of the collected outlines (no union);
  - invalid stored outlines in suburbs, sections, SA2 and the LINZ suburb cache are repaired (`ST_MakeValid`, polygon parts kept, as MultiPolygon);
  - a trigger repairs any invalid outline on insert or update.
- The app treats region centroids as optional at sign-in.

## 39. Partly loaded regions; faster climate

- **Climate:** each cell and range is saved with one bulk copy (temporary table, then insert with conflict skipped), instead of one insert per day, which was a database round trip per day and took hours for a large region.
- **Early publish:**
  - batches with LINZ and later components run `publish_partial` straight after LINZ;
  - this publishes suburb metrics from the LINZ sections and marks the region `partial` (never downgrading a published one; migration 0057 allows the status);
  - editors can open partial regions on the data pages with a "partly loaded" notice; figures fill in as imagery, census and climate finish, and the final `publish_new` marks the region published.
- *Refresh a region* offers "Publish what's loaded so far" for batches queued before this change, and each batch in the progress panel has a **Publish what's loaded so far** button that queues it for all of its unfinished regions at once (published regions skipped).

## 40. Export corrections

- **Household exports timed out (57014):** `household_rows` probed `pool_candidates` by section with no index. Indexes on `pool_candidates(section_id)` and `sections(region_id, parcel_id)` (migration 0060).
- **LINZ statistics missing without imagery:** `publish` computed median section and shared-section share only over sections with imagery results. It now uses all residential sections for LINZ statistics and the analysed ones for imagery statistics (pools and pool % only where analysed); 0060 filled in the missing values.
- **Suburb lists** (`nz_suburb_ref`, `nz_urban_rural`, `nz_suburb_demographics`):
  - LINZ features that aren't settlements (bays, islands, lakes and similar) are left out unless they hold residential sections;
  - M_SUBURB is unique within a territory (the LINZ type is added, and the LINZ id if still tied);
  - PRVDR / PROVIDER is the study's acronym;
  - urban/rural TYPE is "Non-residential" where a feature has no residential sections.
- **`nz_water_rates.csv`:** one row per territory in scope (its charges for today, else the latest), keyed by the PRVDR acronym, with VALUE_RATE_PER_DOLLAR, VALUE_BASIS, WEBSITE_URL and POLICY_URL.
- **`water_charges_by_period.csv`:** every region appears.
  - When no charge period falls inside its timeline, the closest period is given with a PERIOD_NOTE.
  - Territories with no charges recorded get a NONE row.

## 41. Labelling chips; sortable imagery table

- **Starting labelling** loads only the region's items and the labeller's own labels for those items; the imagery reader loads at the same time.
- **Chips** are read from the item's public tile, with one retry and a 30 s limit per read. Where that fails, or the chip crosses a tile edge, the other tiles of the same capture covering the chip are used (`item_tiles(item)`, migration 0063, runs with the caller's rights). The next two chips are read ahead while the labeller works.
- **4 · Imagery's per-suburb table** sorts by any column (click a heading; blanks last) and filters by suburb name and by pools (all, with, without).
- **Zstandard tiles.** LINZ RGB+NIR tiles use Zstandard compression (TIFF code 50000), which geotiff.js 2.1.3 doesn't decode itself. fzstd 0.1.1 (pinned and integrity-checked, loaded with geotiff.js) is registered as the decoder for code 50000. This applies to labelling chips and map imagery.
- **Pools on the map at full zoom.** Single pools and gardens are fetched for every study region in view (up to four), not only the region at the centre. A layer with no single items in view (for example pools hidden from a non-editor, or none returned) keeps its 100 m grouped dots, so pools don't vanish when the suburb symbols give way. Pool rings over the aerial imagery have a white halo. The grouped dots use the same pool verdict as the published counts (learned check where it applies, else the fixed rules; migration 0064).
- **Charge years for study timelines** (migration 0065). `charge_gaps()` lists, per territory, every financial year covered by a timeline (climate dates on a region or on a study's territory; a blank start is the climate backfill start, 2013-01-01, and a blank end is today) and whether a charge period starting in that year is recorded. It returns territory codes, years and counts only. Billing (Explore) shows editors the missing years for the regions in scope. The worker's run log prints the missing years for all studies (`charge_gaps_all()`, worker only), so research can follow them.
- **Gap years researched** (migration 0066, 2026-11-30): 24 of the 34 territory-years `charge_gaps` listed, from rates resolutions, annual or long-term plans and Watercare's price schedules. Charges set by a council before its water organisation took over (Wellington and Lower Hutt before Tiaki Wai, Waikato District before IAWAI) stay under the territory's current provider code, so each period ends where the next begins. Still open: Hastings 2022/23, New Plymouth 2021/22, South Wairarapa 2021/22 to 2023/24 (their resolutions hold the amounts as images), Christchurch 2022/23, Queenstown-Lakes 2021/22, Mackenzie and Dunedin 2024/25 (their sites refuse automated downloads), Southland 2024/25.
- **Drinking water only** (migrations 0067 and 0068). Charges are drinking water only: FIXED, VOLUMETRIC and VALUE_RATE leave out wastewater and stormwater (earlier rows added water and wastewater; all 71 researched rows were re-derived from their sources' water figures). `water_only` marks confirmed rows; the original tool's unresearched rows show "may include wastewater".
  - **Thresholds** say which side the per-m³ charge applies to and what they are: `threshold_rule` 'above' (an allowance included in the fixed charge; water used above it is charged per m³) or 'below' (the per-m³ rate applies up to the threshold), and `threshold_meaning` in plain words (e.g. "Allowance of 225 m³ a year (616 L a day) included in the fixed charge"). A rule can be known while the volume isn't (THRESHOLD blank, "allowance (volume not stated)").
  - Billing (Explore) heads its columns Water fixed, Water NZD/m³, Threshold (with the rule; hover for the meaning) and Water on property value. The Tiaki Wai estimator shows drinking water only. `nz_water_rates.csv` adds THRESHOLD_RULE and THRESHOLD_MEANING; `water_charges_by_period.csv` adds WATER_ONLY and THRESHOLD_MEANING, and a THRESHOLD row's UNIT carries the rule.
- **Documents read from their pages** (migration 0069): where a PDF's rates couldn't be found in its text layer, its pages were rendered and read as images. Added South Wairarapa 2021/22 to 2023/24, Christchurch 2022/23, Queenstown-Lakes 2021/22, Hastings 2022/23 and New Plymouth 2021/22 (stated excluding GST, converted at 15%). Corrected Christchurch's residential threshold to the resolutions' fixed allowance (700 L a day in 2022/23, 900 L a day per household from 2023/24), and South Wairarapa's metered allowance (350 m³ a year to 2023/24, 250 m³ from 2024/25). Still open: Mackenzie and Dunedin 2024/25 (sites refuse automated downloads) and Southland 2024/25 (adopted figures not found online).

## 42. Billing table: views, column tools and copy

- **Views.** *Full history*: every charge period per region (the period applying today highlighted). *Latest in study*: one row per provider and territory, the newest period that starts within its regions' study timelines (region timeline on 3 · Load, else the study's territory timeline on 2 · Configure; open when neither is set), listing the regions it covers and the combined timeline.
- **Columns** can be sorted (click the heading; again reverses, a third time clears), moved (◀ ▶), filtered (type under the heading; numeric columns take >, <, >=, <=) and highlighted (tick). Choices are kept in the browser per view.
- **Copy table** copies the rows shown (after filters, in the current order) the way Excel does: an HTML table (bordered, header row, numbers right-aligned and kept as numbers, text cells marked as text so codes keep leading zeros, links clickable) plus tab-separated text with Excel quoting (cells with a tab, line break or quote are quoted, quotes doubled, CRLF rows), falling back to text only, then to copying a hidden rendered table. Columns: the naming columns (Region, Territory, Provider; or Provider, Territory, Regions) plus the highlighted columns, or every column when none is highlighted. Links and notes are copied as plain text.

## 43. Context: data explorer

- **Left pane, Navigate:** a tree of *data sources* (Stats NZ Census 2013 / 2018 / 2023, climate annual and seasonal, LINZ parcels / titles / buildings, aerial imagery pools and gardens), each leaf a column, with all / none per branch; and *sub-samples* (territorial authority → region, with suburb counts), plus "only suburbs with housing". No data column is on by default.
- **Left pane, About:** opened by ⓘ on a column heading: the column's sources (linked), date pulled per region in the sample (climate months covered; census year and the date suburb figures were rebuilt; imagery capture and publish date), how it's calculated, brief pseudo-code, and how the Lorenz curve treats it.
- **Table:** Suburb, Territorial authority, Region (coloured dot, suburb count) plus the chosen columns; search (suburb, territory or region), sort, sticky header, pages of 100, Copy table (like Excel, all matching rows). A heading's tick selects it for the chart (up to two; the oldest drops).
- **Chart:** one column → Lorenz curve: suburbs ordered by value per household (titles as the household count); x = cumulative share of households, y = cumulative share of the total (counts as is; levels and percentages × households), with the line of equality and the Gini coefficient. Two columns → scatter (first on x, second on y). One point per suburb, coloured by region (validated categorical palette, light and dark; a 9th region onward in grey), tooltip on hover, legend. There is no single-region section: census by year is in the Census 2013 / 2018 / 2023 columns, and clicking any suburb row (any region of the sample) opens a **suburb detail** panel under the table with its climate: monthly rain and ET₀ averages, daily rain and maximum temperature since July 2024, and February / June values by year (with the deficit), noting how many suburbs share its grid cell.

## 44. Study data in the background

- Choosing a study queues every region of the study and loads them in the background, two at a time, the focus region first; they stay loaded while the study is selected (switching studies keeps what's loaded). With no study chosen, regions load on demand as before.
- Pages update in stages as regions arrive: shortly after the first, then batched; a refresh waits while the user is typing, clicking or scrolling, and keeps the scroll position. Context redraws only its own panes.
- A header pill shows progress ("Loading study data 3 of 8: …"), then "Study data loaded" briefly; failed regions are counted with a Retry button.
- The header region picker is now **Focus region**: it lists the study's regions with suburb counts and their loading state, and only the per-region pages use it (Imagery, Validate, Explore's region detail, Context's single-region detail). A page whose focus region isn't loaded yet shows a loaded region of the study instead of waiting. Export works on the whole study.
- Regions are shown with their number of LINZ suburbs in brackets throughout (header, overview tables, map chips, batches, billing, summaries).

## 45. UX pass and UI review harness

- **Header:** no region picker. Pages that look at one region carry their own region switcher (Imagery, Validate, Explore's region detail, Context's single-region detail), listing the study's regions with suburb counts and loading state. The loading pill is short ("⟳ Loading 3/8: …", "✓ 8 regions loaded") so the header stays on one line.
- **Overview** describes background loading. **Load** keeps queueing, batches, region refresh and download rates; the loaded data (map, regions, billing, sources) lives on Explore and Context, linked from Load.
- **Explore** opens with its title and a sticky section menu (Data map & regions, Billing, Summary tables, Sources, Region detail), then the study overview, then the region detail.
- **Context** can add regions beyond the study: an *Add regions* branch lists every region in the database by territorial authority (with suburb counts); added regions load in the background and join the table and chart in the next colours.
- Region menus show suburb counts everywhere; the info icon is drawn with CSS.
- **One suburb count per region** (migration 0072, `region_suburb_counts()`): LINZ suburbs and localities assigned to the region, not counting bays, islands, lakes and other features that aren't settlements (the exports' rule). It's computed in the database for every region at sign-in, so it's the same whether or not a region is loaded and whatever a study configured; the overview's Suburbs figures use it too.
- **Configure** shows each territory's current drinking-water charge (with its start date), keyed by territory like Billing. Maps with nothing to show open on New Zealand's extent instead of an invalid box.
- **PRVDR per suburb:** in `nz_suburb_demographics.csv` and `nz_urban_rural.csv`, PRVDR / PROVIDER follow the suburb's own territory (M_TERRITORY): the study's acronym for that territory, else that territory's provider, else blank. Previously every suburb took its region's PRVDR, which was wrong for suburbs of a neighbouring territory.
- **`tests/ui/harness.py`** renders every tab offline (fake Supabase client `tests/ui/fake_supabase.js`, demo data, researched charges) and screenshots them, with console errors in `errors.txt`. Options: `--study` (a study of the demo regions), `--study-ta 021` (a study of one territory, to exercise Context's Add regions), `--width`. Needs Python Playwright and Chromium with its system libraries.
- **Explore, Compare suburbs:** every region of the study (plus regions added on Context), coloured like Context, with a legend and tooltips; X and Y each have a log option (ticks at 1, 2, 5 × powers of ten, or powers of ten when wide); suburbs with zero or negative values are left out of a log axis and counted under the chart. Circle area follows residential sections.

## 46. Explore maps: pool images, click-to-zoom, region map

- **Data map → Pools → Pool images** (option under the Pools symbol): at close zoom (single pools; editors), each pool shows as a 24 m aerial chip cut in the browser from the study region's public LINZ tile, kept at least 44 px on screen at every close zoom, outlined in pool blue; chips load in the background and appear as they arrive.
- **Blue dots navigate:** a grouped pool dot (grid cell) zooms in four times about itself until finer dots appear; a single pool dot zooms to a 140 m box around the pool, where the aerial imagery is drawn.
- **Region detail map:** Explore's region detail (and Validate) shows a zoomable map of the region (choropleth of the "Map shows" statistic), locked to the region's extent. Everything is held in memory per region for the session, so panning and zooming only redraw:
  - **Pools** (editors) load for the whole region when the map opens (`map_items` over 1.5 km squares) and are always drawn: the pool's 24 m image once pool images are loaded and the image is at least as large as the dot, otherwise a fixed-size blue dot. Clicking a pool zooms to it and selects it.
  - **Load buttons** (with progress, then Show / Hide): *pool images* (a chip per pool), *aerial imagery* and *garden area* (every LINZ tile of the region at 640 px; garden area is the NDVI vegetation overlay from the same read; tiles in view are sharpened once to 2,000 px at close zoom and kept), *household boundaries* (all residential section outlines, `map_sections` over 1.9 km squares).
  - **Gardens** (green diamonds) appear at close zoom or once garden area is shown; click to select.

## 47. Selected map items

- Clicking a pool or garden on the region map selects it (ringed in red). Explore's comparison pane gains a **Selected item** tab (beside *Compare suburbs*); Validate shows the same map with the item beside it.
- **Details** (`map_item_info`, migration 0074; editors, row-level security): the aerial chip (gardens with the vegetation overlay), pool or garden area, section size and share, roof and unbuilt area (gardens), ratio to the suburb and region medians, rank in the region (larger than x% of its pools or gardens), the tool's verdict (learned check with its probability, else the fixed rules), capture, labels so far.
- **Label buttons** (labellers): Pool / Water, not pool / Not pool / Unknown, or Too little / About right / Too much garden / Unknown. `label_map_item` finds the item's validation item or creates one (`grp = 'map'`) and saves the label. The learned pool check trains on map labels but leaves them out of its held-back test, as they're chosen by people rather than sampled.
- `map_items` gardens now carry their section id.
- **Tile reads bypass the browser's HTTP cache** (`cache: "no-store"` on ranged requests for .tif/.tiff): parallel range reads of one tile could fail in Chrome with `net::ERR_CACHE_OPERATION_NOT_SUPPORTED`, leaving tiles missing; geotiff.js keeps its own block cache. The app also has an inline favicon.
- **Whole-region imagery coverage:** the imagery index holds only tiles with residential sections, so the region map also derives every tile of the same capture on the LINZ sheet grid that covers the region's extent (from the indexed tiles' base address and scale) and loads those too; a grid position with no file in the capture is marked absent, not counted as missing.
- **geotiff.js 3.0.5** (pinned, SRI) replaces 2.1.3: 2.1.3 failed on LINZ's sparse tiles (coastal tiles that leave empty blocks out) with "Cannot read properties of undefined (reading 'offset')", which showed as tiles missing on the region map. Zstandard still comes from fzstd; the API used (fromUrl, readRasters, addDecoder, BaseDecoder) is unchanged.
- **Reload from LINZ:** the region map's *Load pool images*, *Load aerial imagery* and *Load garden area* stay clickable when nothing is available (no pools, no tiles, or no tile could be read); a Yes / No dialog offers to reload images from LINZ, and Yes (editors) queues an imagery job for the region (`imagery_index → imagery → model → publish`), followed on 3 · Load.
- **Pan margin:** the region map may sit off-centre and zoom out to 1.6× the region, as long as at least a fifth of the view (or of the region) stays on the region.

## 48. Requesting missing data again; Billing scope

- **Missing data:** a component counts as missing for a loaded region when none of its suburbs with housing has it (LINZ sections; imagery pools or gardens; census; climate months). Explore shows a *Missing data* note under its section menu listing each missing component with its regions and a *Request again…* button; the data map legend's "no data yet" statistics carry the same button (component from the statistic's source); the region map's image buttons use it for imagery.
- **Request again** opens a Yes / No dialog; Yes (editors) queues a refresh job per region: LINZ `linz → publish`, imagery `imagery_index → imagery → model → publish`, census `census → publish`, climate `climate → publish`. Jobs are followed on 3 · Load.
- **Billing scope:** Billing lists the regions shown in Explore (loaded) by default; *Show all regions* adds the study's other regions (or every region when no study is chosen) and reloads the charges.
- **Region pools and gardens in one query each** (migration 0075): `region_pools(region)` and `region_gardens(region)` return compact arrays (`[id, x, y, area]`, `[section id, x, y, vegetated m²]`) using the sections-by-region and candidates-by-section indexes; the region map loads pools first, then gardens. Querying `map_items` over many 1.5 km boxes timed out on larger regions. A spatial index on pool locations speeds up `map_items`.

## 49. Region map: shading, density, scope, themes

- **Shading** (next to *Map shows*): quantiles (5 classes), equal intervals, log scale or continuous, with a matching legend. *Map shows* gains *Pool density (pools per km²)* and *Pools per 100 sections* for the region map.
- **Colour schemes follow the statistic** (single-hue ramps): gardens green, pools blue, rain / ET₀ blue-teal, temperature orange-red, census purple, property (sections, roofs, unbuilt) brown. With a garden statistic the map draws gardens as green dots (at every zoom) instead of pools; otherwise pools as blue dots.
- **Pool dot size** is inversely proportional to the suburb's pool density: √(region median ÷ suburb density), within 0.5× to 2× (each pool's suburb found once by point-in-polygon).
- **Load scope:** *Load images for* All suburbs / Suburbs in view / Chosen suburbs (a checklist, saved per region). The image buttons load only what's missing in that scope; Show / Hide appears once the scope is loaded.
- **Paged loading** (migration 0076): `region_pools_page` / `region_gardens_page` return keyset pages of up to 4,000 (gardens aggregate per section before taking centroids), so no single statement runs long.
- **Suburb metadata → map:** clicking a row zooms the region map to that suburb and outlines it.

## 50. One table component (DTable)

Every data table (Explore's suburb metadata, summary tables per provider and per suburb, Billing; Imagery's suburb table; Context's suburb table) uses one component, `app/live_dtable.js`, with the same behaviour:
- **Sort** by clicking headings: each click adds the column to the sort (numbered 1, 2, 3 …); clicking again reverses it, a third time removes it.
- **▾ menu** per heading: *filter* (text contains; numbers min–max; filters on several columns combine), *group rows by this column* (numbers: percentiles, log-spaced, equal widths or set limits, with a number of buckets; text: by value) with the other columns *aggregated per bucket* (mean, median, sum, min, max, count; text columns count their distinct values), and *move* the column left or right. The grouped column comes first; its rows show the bucket range and size.
- **Ctrl+click (⌘+click)** a heading selects the column (where the table supports it: Billing and the metadata table for copying, Context for charting); Ctrl+click a row or group row selects it.
- **Toolbar:** row counts, active filters and grouping as removable chips, *Clear all*, pages where a table is paged (Context: 100 rows), *Copy table* (like Excel: naming columns plus selected columns, or all), and *Add to chart* where a table feeds a chart.
- **Add to chart** (Explore's suburb metadata): the selected columns become the Compare suburbs chart's x then y; selected suburbs (and every member of selected group rows) are ringed with the others faded.
- **Grouping colours the region map:** when the suburb metadata table is grouped by a statistic, the region map is coloured by those buckets (in that statistic's colour scheme) with a matching legend.
- Sort, filters, grouping and column order are kept in the browser per table.
- **Region jobs outside batches on 3 · Load:** jobs queued without a batch (Refresh a region, Explore's *Request again*, the region map's reload dialog) for the study's regions show in Batch progress as *Region jobs (outside batches)* while active, failed, or finished within a day, with the same step progress, Restart and *▶ Run worker now*. Requests from Explore ask for a worker run straight away (`kick-worker`).
- **No duplicate requests:** *Request again* skips regions that already have an unfinished job (queued, running, scheduled or paused) whose steps cover the request, and says so; previously each click queued another copy (imagery, the most expensive step, ran three times for one region).
- **After a job:** the region map keeps a region's pools and gardens in memory for the session, so a job that finishes later isn't seen until they're fetched again. *Load pool images* now fetches the pools again before concluding there are none; if an imagery job is still unfinished it says so, if one finished within a week and found no pools it says that (instead of offering another job), otherwise it offers the reload dialog. *↻ Refresh region data* on the region map reloads the region's published figures, pools and gardens from the database.
- **Imagery after a partial LINZ load:** a tile with no sections is marked processed, so a tile analysed before its suburbs' sections were downloaded (a region loaded in parts, or LINZ finishing after imagery) used to be skipped for good, and re-requesting imagery found nothing new. The imagery step now re-opens tiles processed before such sections were downloaded that still lack imagery results (it can't repeat: after re-analysis the tile's processed time is later than the download). *Request again* for imagery starts with `linz`, so an incomplete region finishes its LINZ download first (a complete one reuses its stored sections without downloads).

## 51. Pools added by hand, and finding more pools like the verified ones

- **Add pool** (labellers; region map in Explore's region detail and on Validate): the button puts the map in tagging mode (crosshair; Esc or the button again stops). A click saves the spot as a *pool tag* (`tag_pool`: inside one of the region's imagery tiles; at most 200 an hour per person; not twice within 2 m while waiting) and queues one job per region, `pool_tags → model → publish`, unless one is already waiting.
- **Re-analysis** (worker step `pool_tags`): for each waiting tag, a 60 m window of the best capture covering the point is read (not the whole tile). An existing candidate within 4 m is used as it is (*matched*). Otherwise water bodies are detected with, in turn, the capture's rules, rules tuned to the region's verified pools (below), and loose rules (any blue-ish water body of 3–400 m²); the one under the point, or within 4 m of it, becomes a new pool candidate (*found*; its features record `tagged` and which rules found it). No water body: *not found*. A found or matched candidate gets a validation item with group `tag`: the learned check trains on its labels but keeps them out of its held-back test, as with labels given on the map (`map`).
- **Verification**: tags are drawn on the region map as rings (orange dashed: waiting; blue: found or matched, to verify; grey: nothing found). Selecting one shows it in the item pane (Explore's *Selected item* tab, and beside the map on Validate), headed by what the analysis found, with the candidate's details and the label buttons (Pool, Water not pool, Not pool, Unknown). The author or an editor can remove a tag; the candidate it found stays. Tags waiting for analysis are re-checked every 30 s while the map is open.
- **Find more pools like these** (editors; at least 5 verified pools in the region): queues `pool_retune → imagery → model → publish`. Verified pools are candidates labelled *pool* by majority of the labellers' and blind reviewers' labels. Each detection threshold (water index, blue over red, brightness, colour, shape) is lowered to just include the 5th percentile of the verified pools' measured values, and the area range widened to their 2nd and 98th percentiles (with a margin); rules are never tightened. The result is stored per region (`regions.pool_calibration`) and applied over each capture's own rules whenever the region is analysed. Every analysed tile of the region is then re-scanned for pools only: section tallies (imaged, open and vegetated area) are kept as they are, and candidates within 2 m of one already stored are not added again. The learned check then scores the new candidates and adds its least certain ones to the next review round.

## 52. PRVDR is private to the user whose configuration chose it

- The water provider (PRVDR) chosen for a region in a study configuration is stored per user in `region_prvdr` (region, user, PRVDR, configuration). Row-level security returns only the user's own rows, with no exception for admins. Queuing a batch writes the user's own row (or removes it when no PRVDR was chosen).
- Shared tables no longer hold anyone's choice: `regions.prvdr` is dropped, `m_suburbs.prvdr` is cleared and no longer written, and the published `suburb_metrics.prvdr` is the territory's own provider (public reference data, `territorial_authorities`).
- The app merges the user's own PRVDR into the regions it loads, so Overview, Billing, Explore and the exports use it first, then the territory's provider. The Excel export's *Regions* sheet notes that `prvdr` is the reader's own.
- Migration: an existing region PRVDR was moved to the user who queued that region's batch; where the batch has no known owner it was dropped.

## 53. Validating pools from the region map, and re-searching chosen suburbs

- **One Pools menu.** *Pools ▾* on the region map holds *Load / Show / Hide pool images*, *+ Add pool*, *Validate pools (n)* and *Find more pools like these* (editors). The other image buttons are unchanged. The menu's label shows *adding* in tagging mode and *working…* while a pool job runs.
- **Quick keys.** The *Selected item* pane labels with the same four keys as Validate's labelling: ← Not pool, ↑ Water, not pool, ↓ Unknown, → Pool (or the garden labels). Your current label is outlined. The arrow keys work while the pane is open, except during Validate's capture labelling, which keeps its own keys.
- **Add pool mode.** A click on an empty spot tags it (section 51). When the worker finds the pool, it records the tagger's label *Pool* on its validation item; the tagger can change it with the quick keys. A click on a detected pool validates it as a pool at once (`label_map_item`) and selects it.
- **Validate pools.** The *Validate pools* tab of the right-hand pane (Explore, and beside the map on Validate) is a queue of the region's pool validation items you haven't labelled. Re-search finds come first (`retune`), then pools added by hand (`tag`), then those the learned check is unsure of (`uncertain`), then the rest. Each item shows its aerial chip with the candidate circled, and the map zooms to it. The arrow keys label it and move to the next; Backspace goes back; *Skip* moves on without a label.
- **Find more pools like these** works on the suburbs chosen under *Load images for*: suburbs in view, chosen suburbs, or all of them (the whole region). `retune_pools(region, suburbs)` needs 5 or more pools validated in the region. It queues `pool_retune → imagery → model → retune_review → publish` with the suburbs in the job's params.
  - **Tuning:** thresholds are tuned to the pools validated as pools in the chosen suburbs when there are 5 or more there, else to the region's.
  - **Re-scan:** only tiles that intersect the chosen suburbs' sections are re-scanned, for pools only.
  - **Review:** `retune_review` flags up to 300 new candidates from the re-scan for review (grp `retune`), most likely pools first. Labels on them train the learned check and stay out of its held-back test.
- **Progress.** While a re-search or added-pool job runs, a progress bar under the map buttons shows its step (tuning, re-searching the imagery, learned check, flagging for review, publishing), the step's progress line and an overall percentage. It also shows when the job is queued or paused by the daily imagery budget. `region_pool_jobs` returns only job type, status, step and progress, never log text; it is open to labellers. When the job ends, the region's pools, tags and review queue reload.

## 54. Undo a label

- **Ctrl+Z** (⌘Z on a Mac), or the *↶ Undo …* button, takes back your last pool or garden label. It covers *Validate pools*, the *Selected item* pane, Add pool mode (a detected pool clicked) and Validate's capture labelling. Text fields keep their own undo.
- Undo restores the label you had before, or deletes yours if there was none. Only your own labels are touched (row-level security). Repeated presses step back through up to 50 labels from the current page session.
- After an undo, the item comes back where you can label it again: at its place in the *Validate pools* queue, as the current capture item, or refreshed in the item pane.

## 55. Middle-button pan; pool-detection diagnostics

- Maps pan with a middle-button drag as well as a left-button drag. A middle-button press on a map doesn't start the browser's autoscroll, and it never tags a pool or selects anything, so it is the way to move around in Add pool mode.
- `python -m nzsw.cli pool-diagnose`, also run from Actions → worker → *Run workflow* with *diagnose* = `pools`, prints anonymous aggregates for each region that has pools validated on the map, added by hand or found by a re-search. The region appears only as a salted token: no coordinates, ids, labellers or file contents. The output covers:
  - added pools by outcome and by the rules that found them;
  - validated pools that are counted versus those rejected by the fixed rules or by the learned check, and which rule each rejected pool fails;
  - 10th, 50th and 90th percentiles of the measured features for pools counted, pools missed and not-pools;
  - the rules in use;
  - the learned check's held-back precision and recall.

## 56. Validated pools count; tuned rules reach stored candidates

- **Why:** diagnostics for one region showed 91 pools validated by people but only 2 counted. Its clear pools have a water index (NDWI) of 0.17–0.34, while the capture's fixed rule required 0.4. The learned check couldn't take over because it trains only with at least 5 validated not-pools, and the region had 1. *Find more pools like these* had tuned the region's rules (0.146), but stored candidates kept the verdict of the rules they were detected with.
- **People's verdict first.** `pool_candidates.human_pool` is the majority of a candidate's labels (labellers, map labels, added pools, blind review; null for none or a tie). Triggers on the label tables keep it current, so undoing a label updates it too.
  - Every "is it a pool" decision now uses `coalesce(human_pool, model_pool, tool_pool)`: published counts and areas, household rows, map dots and cells, region pool lists, and the item pane, which shows *validated by people*.
  - Validations show on the map after ↻ Refresh region data, and in the published figures after the next publish.
- **Rules re-applied.** `rejudge(region)` applies the rules now in use (defaults, then the capture's rules, then the region's tuned rules) to every stored candidate of the region. It runs at the start of each learned-check step and after *Find more pools like these* tunes the rules. `nzsw.cli pools-rejudge` runs it for every region; the worker dispatch input `diagnose=rejudge` runs it and then the diagnostics.

## 57. Explore streamlined: one suburb selection, Region detail as a tab, one Suburbs table, shared caches

- **Sections**, in order and in the section menu: *Data map & regions*, *Billing*, *Summary tables*, *Sources*.
- **One map card, two modes** (no tabs). The data map's toolbar (+, −, *Data*, *Reset*) ends with **Region detail**, which swaps the card in place for the region detail map and everything that goes with it:
  - its settings: *Map shows*, *Shading*, *SA2 outlines*, the region buttons and *↻ Refresh region data*;
  - image loading (aerial imagery, garden area, household boundaries);
  - the *Pools ▾* menu: pool images, *+ Add pool*, *Validate pools*, *Find more pools like these* (re-search and retraining), with its progress bar;
  - the *Compare suburbs / Selected item / Validate pools* pane beside it.
- **Back and around:** the region map's toolbar has **Data map** to go back; the selection bar offers *Region detail →* or *← Data map*. The rest of the overview (KPIs, *Selected region*, *About*, *Regions in this study*) stays below in both modes. Only the mode shown is drawn, so the other map neither downloads nor holds anything.
- **One suburb selection** for the page, kept in the browser. A click on a suburb (on the data map, on the region map, or in the Suburbs table) selects it; Ctrl+click (⌘+click) adds or removes one.
  - A bar above the tabs lists the selection, with × per suburb, *Clear*, and *Region detail →*.
  - The data map outlines the selected suburbs in red. Selecting a suburb in another region switches the region shown.
- **Region detail follows the selection.** There is no suburb list to choose from: the former *Load images for* menu and the chosen-suburbs checklist are gone.
  - With suburbs selected, the region map zooms to them, fades the others, and outlines the selection. It draws only their pools and gardens and loads aerial imagery, garden area and pool images for them only.
  - The selection is also the scope of *Find more pools like these*.
  - With none selected, Region detail covers the whole region.
- **Validate's map** is the same region map, with the same selection and caches.
- **One Suburbs table** (Summary tables). The former *Suburb metadata* table is merged into the per-suburb table.
  - **Columns:** suburb, region, territory, provider, sections, the chosen statistics, and (with *All statistics*) the pool and density ones.
  - **Selection:** its row selection is the page's suburb selection.
  - **Tools:** sort, ▾ filters and grouping (grouping colours the region map), Ctrl+click headings with *Add to chart*, and *Copy table*.
- **Nothing downloaded twice; caches bounded**:
  - Once Region detail has loaded a region's pools and gardens, the data map's full-zoom pools and gardens come from those lists instead of `map_items`, so validation chips no longer appear on the data map.
  - When Region detail's sharp tiles cover the data map's view, its aerial imagery is composed from them instead of read again; with the vegetation overlay on, the data map still reads its own.
  - Validation items and "labelled by you" are fetched once per region and shared by Validate's labelling and *Validate pools*. Labels and undo keep that list current; it is refetched after pool jobs finish or after *↻ Refresh region data*.
  - At most 40 data-map item boxes and 3,000 pool chips are kept (oldest dropped first).

## 58. Region names never read like suburbs

- A region is named after its territory or study area only. Suburb names or counts once stored in a name, such as "Tauranga (Bethlehem, Matua)" or "Taupo District (5 suburbs)", are dropped when shown (`regionName`). Batches store the territory's name only; migration 0081 removed the stored "(N suburbs)" suffixes.
- Region labels spell out the count: "Taupō (7 suburbs)", not "Taupō (7)".
- Beside a suburb's name the region is shown by name only (`regName`): "Rangatira Park · Taupō" in the selection bar, the item pane and the Suburbs table's *Region* column. On the data map a suburb's tooltip reads "Bethlehem, a suburb of Tauranga".

## 59. Imagery reads only where there are sections

- The imagery step reads a tile in 4,000-pixel windows, and now skips any window that no section's bounding box overlaps. Pools and section tallies are measured inside sections only, so the results don't change. Tiles at the edge of a region or covering parks, water, farmland or industry are read only in part.
- The daily imagery budget is charged for each tile's share of windows actually read, not for the whole tile. A re-search (*Find more pools like these*) or a region's first analysis therefore gets further on a day's allowance.
- Each worker run's summary prints today's use per service (cost, GB, number of key owners) against the effective daily limits, so a job paused for quota can be explained from the log. It prints totals only.

## 60. Pool recognition study and Claude review (in a Claude Code session)

- **Study** (`nzsw.cli pool-study`; worker dispatch `diagnose=study`). It measures agreement with the people's majority verdict for every validated candidate, printed as anonymous aggregates:
  - true-positive rate, false-positive rate, precision and F1;
  - the fixed rules (as detected, and as they judge now), the published verdict, and the learned check (5-fold cross-validated, AUC) on the stored features, on the revised features, and on both.
- **Revised image processing.** The candidate's water body is re-detected in a 48 m window (loose rules) and measured: area, solidity, rectangle fill, elongation, circularity; the water index's mean, 10th percentile and spread; blue − red, green − red and NIR/green; hue, saturation and value; contrast with a 1.5 m ring around it, and the ring's vegetation index; edge sharpness; and glint.
- **Claude review, two layers, done in a Claude Code session.** The worker makes no Claude API calls. Packs are blind (labels in a separate file), carry no coordinates, candidate ids or region names, and are encrypted to the reviewer's RSA public key (dispatch input `pubkey`). The artifact on the public repository can be read only with the private key, and it is kept one day.
  - **Coarse:** `diagnose=pack` writes contact sheets of nine numbered 48 m views at 192 px (0.25 m a pixel), with a red circle of radius 7 m at each spot.
  - **Targeted:** `diagnose=fine`, `pack=ID:1,2,…` writes 20 m views at 256 px, true colour beside near-infrared false colour, only for the pack numbers the coarse review sends on. This keeps transfer low: about 100 KB per nine candidates for the coarse layer, about 60 KB per targeted view.
- **Storage.** `review_pack_items` maps pack numbers to candidates (worker only). `ai_reviews` keeps the reviewer's verdicts apart from people's labels: they don't train the learned check or count as validation.

## 61. Better pool recognition: all-regions learned check and Claude review from a Claude Code session

- **What the study found** (section 60; 1,079 validated candidates, 4 regions):
  - **Fixed rules:** found 84% of pools but called 65% of not-pools pools.
  - **Learned check trained on all labels together:** 94–96% of pools found, 5% of not-pools called pools (cross-validated).
  - **Why it wasn't in use:** it trained per capture and was never applied, because no capture had enough not-pool labels of its own.
- **All-regions learned check.** The model step trains the learned check on the labels of every region (pool_models row `_all`). It scores a capture's candidates wherever that capture has no applied model of its own.
  - **Per capture, where it has labels:** a capture with 8 or more held-back labels (a quarter of its sampled items) uses the model only if the model, trained on every other label, beats the rules on them.
  - **Otherwise:** the model is used if it beats the rules on regions it wasn't trained on (each region held out in turn, at least 30 held-out labels).
  - **Why per capture:** with a region held out, the model found 87% of pools and called 10% of not-pools pools, against the rules' 82% and 65%. But in one region whose tuned rules already worked (4% false alarms), a model trained elsewhere did worse (25%).
  - `nzsw.cli pools-score-all` (dispatch `diagnose=score`) applies it to every region at once.
  - The study reports the same region-held-out test, per region (anonymous tokens).
- **Claude review, from a Claude Code session.** The session starts the workflow and does the review; the worker makes no Claude API calls.
  - **Measured on 180 validated candidates** (blind, balanced, 4 regions), a coarse pass with a targeted pass only for unsure candidates found 97% of pools and called 2% of not-pools pools (precision 98%).
  - **Data:** about 2.4 MB of coarse sheets plus about 60 KB per targeted view.
  - **Targeted views aren't needed for confident coarse calls:** on a check sample they agreed with the coarse calls 100% of the time.
  - **Review guide:** neglected (green or dark) pools that look like ponds or round tanks count, as does a pool anywhere inside the circle.
- **Production loop:**
  1. `diagnose=pack` with `pack=uncertain` makes coarse sheets of unvalidated candidates the learned check is unsure of (p 0.15–0.85, least sure first), then rule-only pools.
  2. The session reviews them; `diagnose=fine` fetches targeted views for the unsure ones.
  3. `diagnose=apply` with `pack=ID|12p,13n,14tu` applies the verdicts (t marks the targeted layer).
  - **Storage:** verdicts are kept in `ai_reviews`, and pool / not pool set `pool_candidates.ai_pool`.
  - **Verdict order everywhere:** people (`human_pool`), then the Claude review (`ai_pool`), then the learned check, then the fixed rules.
  - Claude's verdicts never train the learned check or count as validation.

## 62. Duplicate pools within one household boundary

- The same pool can be stored more than once in a section (household boundary): imaged in two captures, or found again by a *Find more pools* re-scan or an added pool. `pool_candidates.dup_of` marks a duplicate with the pool kept. Nothing is deleted, and clearing `dup_of` undoes it.
- **What counts as a duplicate:** two pools counted in the same section where
  - they come from different captures with centres within 10 m, or
  - they come from the same capture and their footprints overlap: centres closer than 0.8 × (r₁ + r₂), with r = √(area/π), or closer than 2 m.
  - Two pools both validated as pools by people are never merged, since a pool and a spa can sit side by side.
- **Rules added after reviewing households:** in a review of 90 households (sections still counting 2+ pools, plus a sample of marked duplicates), every duplicate the first rule marked was right. It missed two kinds:
  - a pool cut at a tile edge and detected as two fragments, now marked when same capture, neighbouring tiles and centres within 12 m (*tile seam*);
  - two detections of one pool within 5.5 m in the same capture, now marked as *overlapping*. No two real pools in a reviewed household were closer than 5.6 m.
  - A pool split into blobs by lane ropes or shadows (5–22 m apart) can't be told from two pools by distance; household review packs (`pack=households`) catch those.
- **False positives the sweep never saw:** the uncertainty sweep (section 61) only sends candidates the learned check is unsure of. Confident ones (p > 0.85), such as silage bales, roofs, vehicles, trampolines, car parks and sea, were never reviewed. `pack=confident` is a random sample of unreviewed confident pools to measure and correct this.
- **Which one is kept:** the one validated by people, then one with a review verdict, then one from the section's best capture (most imaged area), then the larger, then the older.
- **Where duplicates are left out:** every pool count, area, list and map; published pool areas and household pool counts; and the region map. The item pane shows `dup_of`.
- **When it runs:** marking runs at each learned-check step. `nzsw.cli pools-dedupe` (dispatch `diagnose=dedupe`) prints anonymous counts per region; `--apply` (`diagnose=dedupe-apply`) marks the duplicates and republishes every published region.

## 63. Smart water meter deployments

- **Table:** `meter_deployments` has one row per provider, scheme and phase, loaded from `nz_meter_deployments.xlsx` (search of 3 Dec 2026). Migration 0086 loaded 26 rows with 102 values.
- **Only verified values were loaded:** grade A (green), meaning a council or tender document states it. Vendor or press claims (B), values inferred from another fact (I), unverified leads (C) and blank cells were left out, and rows with no grade A value were skipped.
- **Sources:** `sources` keeps each value's link and quote. Local-copy links were not loaded.
- **Derived columns:** coverage % and capex per meter are computed in the view `meter_deployments_v`, not stored.
- **Access:** viewers can read the table. Admins edit any field with `edit_meter_deployment(id, field, value)`, which records the edit in `sources` with grade `manual`, who made it and when.
- **Explore → Smart meters** (between Summary tables and Sources) is a sortable, filterable, copyable table. A green dot links each value to its source, and ✎ marks admin edits. Admins click a value to edit it.

## 64. Data map: layouts, territories, information tabs, water services

- **Layers, combined freely:** *Map*, *Territories* and *Suburbs*.
  - **With the map:** suburbs and territories are their outlines. Territories are filled by their value when suburbs are off.
  - **Without the map (no GIS information):** each territory is a square, area proportional to its water service (residential sections, water connections from meter data, or equal), on a linear or logarithmic scale (log₁₀(1 + n), so small territories stay visible).
    - **Placement:** squares start at their territory's real position. Overlaps are pushed apart, the smaller square moving more, while each square is pulled toward its island's weighted centre and, more weakly, back to its real position (a Demers cartogram). The squares pack closely, each island keeps its rough shape, and north, south, east and west relationships are kept.
    - **Islands:** each is outlined by the padded convex hull of its squares. Membership comes from the territory's position: north of Cook Strait, or the lower North Island east of it.
    - **Suburbs:** packed without gaps inside their territory's square by a geographic treemap (area ∝ residential sections, same scale).
  - **Nothing is named without the map:** territories show their rank of value (T1 = highest), tooltips give values only, and suburb selection, pools and labels are off.
- **Territories:** *This study's* or *All*. On the map this filters the territory outlines; in territory tiles it sets which territories get a tile. Territories without loaded suburbs have no suburb statistics, but they do have water-service values.
- **Information tabs**, added additively: Census, Property (LINZ), Imagery, Climate and Water services. Only the statistics of the selected tabs are listed.
- **Water services**, at territory level (each suburb takes its territory's value):
  - smart meter coverage %, meters installed and smart metering (1 = yes), from grade A meter deployment values;
  - the current residential fixed charge ($/yr), volumetric charge ($/m³) and charged by volume (1 = yes), drinking water only.

## 65. Data map: SVG export with settings

- **Export SVG…** on the map toolbar opens the export settings in the side panel, in place of the legend (*← Back to legend* returns). The map redraws as settings change, including while typing or picking a colour, so what you see is what is exported. Settings are kept in the browser; *Reset settings* restores the defaults but keeps the crop area.
  - **Text:** title and subtitle (font, sizes, colour); area labels (font, size ×, colour); island labels (size ×, colour); legend (font, size, on or off).
  - **Colours and lines:** background; area edges, territory outlines and island outlines (colour and width each); the colour ramp (default blue, or custom from → to).
  - **Spacing (no-map view):** the maximum gap between areas, as a multiple of the median square. Empty keeps the geographic spacing; 0 closes every gap. An area farther than this from its nearest neighbour is moved toward it while overlaps are still pushed apart, even where that departs from the real distances.
  - **Export area:** *Place a crop area on the map* shows a red dashed box with the outside dimmed, and the panel stays open. Drag to draw it, drag inside it to move it, then *Done* (or Enter). Without a crop area the current view is exported; *Clear crop* removes it. The crop is kept per layout.
  - **File:** width in pixels.
- **The file** is a self-contained SVG of the crop area (or view) with the visible layers. Title and subtitle sit in a band above and the legend (statistic, ramp, lowest and highest values) in a band below. Page colours are resolved to plain colours, and interaction, tooltips and the crop overlay are removed.
- **Spacing settings for the no-map view:**
  - *maximum gap between areas* (above);
  - *maximum gap between the islands* (× median square): the South Island's squares move together toward the North Island until the closest pair is that far apart, never overlapping;
  - *island outline distance from its areas* (× median square, default 0.25).
- **Labels:** territory and island labels in the no-map view are drawn at a size browsers render and scaled to the size wanted, because browsers cap font sizes and map units are metres. Size, colour and font follow the settings. Suburb names in map view follow the label size, font and colour too.

## 66. Order of the study's regions

- *Regions in this study* has a **#** column showing each region's territory number on the data map (T1, T2, …), with ↑ ↓ buttons to reorder. The order is kept in the browser for each study.
- Territory numbers in the no-map view follow this order. Territories outside the study come after it, numbered by value.

## 67. Census for all territories; a second statistic on boundaries; spacing

- **Census per territory:** `ta_census` holds Stats NZ's own territory figures from the 2023 census tables (territory codes in the same geography list), for all 67 territories and the 2013, 2018 and 2023 censuses. Territory views use them for the census statistics (household size, income, owner-occupied, separate houses, bedrooms), so every territory has census values, not only those with loaded suburbs. Suburbs keep their SA2-based values. The census doesn't record section size; that comes from LINZ parcels where loaded. Refresh with `nzsw.cli census-ta` (dispatch `diagnose=census-ta`).
- **Second statistic:** Ctrl+click (⌘+click) a statistic in the legend. The first statistic fills the areas; the second colours their boundaries on an orange ramp. When suburbs are shown, their boundaries are coloured by their own values, and each water service area's outline by its aggregate (the territory figure, or the section-weighted mean over its suburbs). Without suburbs, the water service outlines are coloured. This works with and without the map. The legend shows its ramp, with *Clear second statistic*.
- **Spacing:** *Spacing between water service areas* (× their size, default 0.12, up from 0.02) sets the minimum gap between territory squares. *Maximum gap between water service areas* (× median square) closes larger gaps.
- **Third statistic:** a second Ctrl+click colours the water service areas themselves on a green ramp. Without the map and with suburbs shown, it fills the area's margin around its suburbs (wider when set); without suburbs, an inner band. In map view it fills the territory under its suburbs. Ctrl+clicking a chosen statistic clears it; *None* clears both. The exported legend shows all chosen statistics.
- **Island label offset:** horizontal and vertical, in multiples of the label size (Export settings → Text).
- **Display table** at the top of the legend: one row per visual property, each with its statistic, a picker, its colour scale (or size note) and the value range. ↑ ↓ swap statistics between neighbouring properties where they fit.
  - **Area fill:** suburbs, or water service areas.
  - **Boundary colour:** suburb edges, with water service area outlines as the aggregate; or the outlines alone.
  - **Water service area colour.**
  - **Area size:** the no-map view. Squares (and suburbs within) are sized by residential sections, water connections, equal, or any statistic; areas with no value get the smallest size. Linear or log scale.
  - Size measures (sections, connections, equal) can't move to a colour property. A plain click on a statistic still sets the area fill, and Ctrl+click still sets the boundary, then the water service area colour.

## 68. One Display panel with levels

- The legend beside the data map is one **Display** panel. It has three parts, in order:
  - **Levels:** one row per visual property.
  - **Statistics:** the list to drag from, with the information kinds to add.
  - **Settings:** Show (Map, Territories, Suburbs), Territories (this study's or all), Suburb glyph (map view), Colour stretch, Census year, Symbols and Labels (map view).
- **Levels:**
  - Each level is a visual property: *Area fill*, *Boundary colour*, *Water service area colour* and *Area size*.
  - Each row is labelled on its left: an icon of the property, its name, and which map element it applies to.
- **Dragging statistics onto levels:**
  - Drag a statistic from the list onto a level to show it there.
  - Drag a level's statistic onto another level to swap the two. If the other level can't take the statistic that comes back, that level goes blank.
  - Drag a level's statistic back to the list, press × or press Delete to leave the level blank.
  - Levels that can't take the dragged statistic fade while dragging.
  - A plain click on a statistic still sets the area fill. Ctrl+click still sets the boundary colour, then the water service area colour.
  - Statistics in the list show the icons of the levels they're on.
- **Blank or hidden:** a level can be blank (no statistic) or hidden with ⊘ (*+ show* restores its statistic).

  | Level | Blank | Hidden |
  |---|---|---|
  | Area fill | Neutral colour | No fill |
  | Boundary colour | Configured boundary colour | No suburb boundaries |
  | Water service area colour | No band | No band |
  | Area size | Equal | Equal |
- **Area size:**
  - In the no-map view it takes any statistic, or *Residential sections* or *Water connections* (buttons), with Linear or Log scale in the same row.
  - In the map view it is the cartogram's suburb scaling (Real area, sections, titles, pools).
- **One border per water service area (no-map view):**
  - The area's outline is the only border: the configured colour, or its overall boundary value.
  - Its suburbs fill it edge to edge, with boundaries drawn only between suburbs. If boundaries are coloured by a statistic, each suburb has its own coloured edge.
  - When the area has its own colour, it shows as a band inside the outline, with no second stroke. Without suburbs, the band surrounds the area fill.

## 69. Level pickers, colour scales, territory labels and annotations

- **Choosing a statistic in a level:** click a level's chip, or its empty slot, to open the statistics that level can take, grouped by kind of information. Click one to show it there.
- **Colour scale per statistic:** colour levels have Rank, Linear and Log. Log works with zero or negative values by shifting them to start at 1. Diverging statistics stay Linear. *Default colour scale* (formerly Colour stretch) applies to statistics that have no scale of their own.
- **Water threshold (L/day):** a water services statistic from each territory's current residential charge. Depending on the provider, the per-m³ charge applies above it, or the per-m³ rate applies up to it.
- **Territory labels** (Display panel, no-map view with territories shown):
  - *Scaled to area* or *Same size*. Same size uses the smallest label size from Export settings.
  - A prefix, default "T". The prefix also applies to tooltips and to *Regions in this study*.
- **Labels outside small areas:** a label that is too small to read, or doesn't fit in its square, goes outside at the minimum size. It sits away from the island's centre, with a leader line, and moves further out until it clears labels already placed. Set the size with *Smallest label ×* in Export settings.
- **Annotations** (Export settings → *Annotate water service areas*):
  - Tick statistics to write by each area's number.
  - Values are the area's own figure: territory figures, or the section-weighted mean over its suburbs. Suburbs are never annotated individually.
  - Annotations go inside the square when they fit, otherwise outside with the label.

## 70. Hand-placed no-map view; garden re-search

- **Display panel order:** settings first (Show, Territories, Territory labels, Default colour scale, Census year, Positions), then the levels, then the statistics.
- **Spacing:** the no-map view's spacing settings are gone. Spacing is fixed and compact: squares 0.1 × their size apart, distant squares drawn to within 0.35 × the median square, the islands within 1.2 × it, and outlines 0.2 × it from their squares.
- **Moving things by hand:**
  - Drag a territory square (with its suburbs), a label, or an island name to move it.
  - Positions are kept per study and territory scope. *Reset positions* clears them.
  - A dragged label keeps a leader line back to its square whenever it sits outside it.
- **Label placement:** an outside label takes the best of 96 places around its square. The choice weighs overlap with squares and labels already placed, leader length, leaders crossing other squares, and pointing away from the island's centre. All labels are drawn after all squares.
- **Garden area (search again; pools kept)** in *Refresh a region*:
  - The worker step `garden_rescan` resets the region's garden figures (valid, open and vegetated area per section).
  - It queues every tile for a vegetation-only re-read (`imagery_tiles.gardens_only`, migration 0088), then metrics are recomputed.
  - Pool candidates and their reviews are untouched.
  - Until the re-read finishes, sections not yet re-read show zero garden area.

## 71. Island names, label panels, radar export, description

- **Island names** move independently. Each one dragged keeps its own position (per study and scope), no longer tied to its island outline or to the other name. The shared island label offset settings are gone. *Reset positions* returns them to the top of their outlines.
- **Label panels:** labels and annotations outside their square sit on a panel in the background colour, so the leader line ends at the panel's edge rather than running under the text.
- **Radar charts export** (Export settings → *Download radar charts (SVG)*):
  - One radar per suburb, in a grid, for the radar wedges' statistics. It covers the suburbs in view on the map, or all shown in the no-map view, up to 400.
  - It includes a colour key, the wedge order, and a description generated from the wedges' sources (or the hand-written description).
- **Description** under the map:
  - Generated from the statistics shown: sources (from the source list, plus council and tender documents for meters and charging schedules for charges), and how census, territory and imagery figures are derived.
  - It also says territories are unnamed and their positions schematic, gives the data licences (CC BY 4.0), and the date.
  - Edit it to write your own. *Automatic* returns to the generated text.
  - The map export puts it at the foot. Untick *Include the description* in Export settings to leave it out.

## 72. Export layout, annotation text, radars per water service area

- **Title, subtitle and legend:**
  - Drawn as scaled text, as map labels are, so their sizes (in export pixels at the export width) apply. Browsers otherwise cap font sizes given in map units.
  - While Export settings is open they preview on the map, above and below the crop area or inside the view's edges.
- **Legend:** one colour bar per colour level in use (area fill, boundary colour, water service area colour). Centred under the map, each named by its statistic only, with its scale (rank or log) and value range.
- **Description:** stays under the map only, and is not included in exported SVGs.
- **Annotations:**
  - Each reads `category · short name: value with unit`, for example `Census · Median income: $85,200`, `Charges · Threshold: 300 L/day` or `Meters · Smart metering: yes`.
  - Water services split into Meters and Charges.
- **Territory labels:** *Show numbers* can be turned off. Annotations remain.
- **Suburb outlines** (Export settings, *width (0: none)*): the width applies in both views and can be 0. Coloured boundaries scale with it.
- **Radar charts export:**
  - One radar per water service area (the territories shown), not per suburb.
  - Each wedge is the area's own figure (territory figures, or the section-weighted mean of its suburbs), placed among the areas shown by the statistic's scale (rank, linear or log).
  - Areas are labelled with their map numbers. The file has a title, subtitle and key, and no description.

## 73. Radar chart of service areas, colour schemes per level, LaTeX table copy

- **Radar chart export:**
  - One chart. It has a spoke per statistic selected on the map: the Display levels' statistics (fill, boundary, water service area, size), then annotations. With fewer than 3, the radar wedges' statistics are used.
  - Each water service area is a line joining its values, with a point at each value and gaps where a value is missing. Areas are on the same scale per statistic (rank, linear or log as set).
  - Rings mark quarters. Spokes are named with short names and units. The key lists areas by their map numbers (8 colours, then dashes).
- **Colour schemes:** each colour level (area fill, boundary colour, water service area colour) has its own scheme in its Display row.
  - Presets: Blues, Oranges, Greens, Purples, Reds, Greys, Viridis, Magma, or Custom (from → to).
  - Defaults: Blues, Oranges and Greens.
  - Diverging statistics keep their red–blue scale.
  - The single colour ramp setting in Export settings is replaced (an existing custom ramp carries over to area fill).
- **Copy LaTeX table** (every table with *Copy table*): copies the rows shown (selected columns, if any) as a table description for a LaTeX converter:

  ```
  caption: <the table's heading>
  label: tab:<slug>
  placement: htbp | landscape: <yes when more than 6 columns> | size: small
  long: <yes when more than 25 rows>
  layout: [group=multirow | ]<Column>: wrap <width> <left|right> | … (long text: wrap fill left)
  <tab-separated header>
  <tab-separated rows>

  Notes
  Note:<tab><units>
  Note:<tab><filters, grouping>
  Note:<tab><date and source>
  ```

## 74. Missing values per level, target-style radar, map and region exports, tidier map view

- **No data, per level:** each colour level sets the colour and opacity (0–100%) of areas or boundaries with no value. The level's swatch and the map follow it. Defaults: the land colour for fill, grey for boundaries, light grey for water service areas, all opaque.
- **Radar chart export, drawn as a target** (after the target chart builder):
  - A wedge per statistic, the first centred at 12 o'clock, banded in thirds (low, mid, high), with a hollow centre.
  - Each water service area is a stepped outline: an arc across each wedge at its value, joined at the wedge edges, with a marker mid-wedge and a gap where it has no value. With up to 4 areas, a faint fill.
  - Wedge titles (short name, then unit) follow the rim, read upright.
- **Export menu** on the data map and in the region view (replacing the separate *Export SVG…* button):
  - *SVG image…* and *Radar chart (SVG)* (data map only).
  - *Copy LaTeX table:* the statistics shown, per water service area in the no-map view (unnamed, numbered) or per suburb in the map view. In the region view, per suburb of the region, or the chosen suburbs.
  - *Copy sources of the data shown* and *Copy all sources in the database* (BibTeX): the source list (LINZ, Stats NZ and Open-Meteo, with licence and access date), each provider's water charges page, and each smart meter deployment's documents (grade A).
- **Tidier map view:**
  - *Show* and *Territories* stay visible. Labels, the default colour scale, census year, symbols and positions fold under *More settings*.
  - In each level, the colour scheme and Rank / Linear / Log sit on one line, then *No data* on one line.
  - The help under the map matches the view.
  - The description box is two lines (it can be resized).

## 75. Citable BibTeX

- **Years:** the document's year, taken from its address where it shows one (the earliest year up to the current one), otherwise `n.d.`.
  - Never the access year for a dated publication, and never a hard-coded charging period.
  - Stats NZ 2023 Census tables: 2024 (release). SA2 2023: 2023. LINZ layers and imagery: the access year, with the note "Dataset updated continually".
  - The access date goes in `note`, because apalike doesn't print `urldate`.
- **Authors:** organisations under their official names with macrons (Kāpiti, Taupō, Whangārei, Ōpōtiki, Whakatāne, …).
  - Macrons are written as LaTeX accents (`{\=O}p{\=o}tiki`), so names print and sort correctly (Ō under O).
  - Smart meter entries are authored by the territory's council or water provider, not the place name.
  - News items are authored by the newspaper, with "About <council>" in note.
- **Not citable:** login pages and folders are left out, with a `% Not included: …` comment at the top of the output.
- **Archive copies:** the original address is cited, with the archive link in note.
- **Flags:** consultation documents, agendas, minutes, proposals and news are flagged in note ("Proposed or reported charges, not an adopted rates resolution").
- **Smart meter entries:** one per document, not per deployment row.
- **Titles:** from the file name when it is descriptive (three words or more). Otherwise a description naming the organisation and the schemes it covers, so no two entries share a title.
- **Keys:** short and ASCII (`rates_tdc`, `meters_christchurch`, `meters_christchurch2`).
- **Internal grading** is not printed.
- **Open-Meteo** comes with Hersbach et al. (2020), *The ERA5 global reanalysis* (`@article`, doi 10.1002/qj.3803).

## 76. Curated bibliography

- `docs/citations.bib` is the author's corrected bibliography, with keys unchanged. The build embeds it in the app, and the BibTeX copy uses its entries exactly as written, each with its `% CHECK` comments.
- **Matching:** source list entries by key (`linz_suburbs`, `cen_hou020`, …), water charges by `rates_<provider code>` or address, and smart meter documents by address. Archive copies match their original.
- ***All sources in the database:*** every curated entry in the file's order and sections.
- ***Sources of the data shown:*** the curated entries for the statistics and territories shown, in the same sections.
- **Not yet curated:** sources in the database that aren't in the file follow under "Not yet in the curated bibliography (generated: check before use)", generated as in section 75 with keys in the original scheme (`rates_<code>`, `meters_<place>_<address>`), so curating them later keeps their keys.
- **ERA5:** Hersbach et al. (2020) is added there, with a CHECK note, while the file has no entry for it.
- **Updating:** edit `docs/citations.bib`, then rebuild and deploy.

## 77. Periods in the description, annotation keys, target shading

- **Periods in the description:** the automatic description says what period each figure covers.
  - **Census:** the year (the census year chosen, or the latest).
  - **Climate:** the months the annual means average (Open-Meteo, ERA5). When the water service areas differ, it gives each area's range, e.g. `T1 Jan 2008 to Dec 2025; T2 …`.
  - **Imagery:** the capture date or dates.
  - **Water charges:** in force on today's date, with the valid-from dates of the charges used for the territories shown.
  - **Meters:** the years of the deployments.
  - Each annual climate figure records the first and last month it averages.
- **Annotation keys:** each annotation line starts with a small square in the colour its value has on the map (from the level showing that statistic: area fill, boundary or water service area colour). Statistics on no level get a dashed empty square. The lines are left-aligned behind their squares.
- **Radar chart shading** (after the target chart example):
  - A pale hollow centre (0.3 × radius) and faint thirds in each wedge, with white gaps between wedges and dashed rings at the thirds.
  - Each water service area has a slot in every wedge (side by side, in key order), filled from the centre to its value (fill opacity 0.35) with a heavier arc at the value. Faint chevrons point outward, stronger for higher values. A dashed empty slot means no value.
  - With more than 10 areas, the slots would be too thin, so stepped outlines are drawn instead.
  - Export settings → *Radar chart*: fill opacity, centre size and chevrons.

## 78. Sources point to the project bibliography

- **Sources section (Explore):** lists only the core datasets, numbered for the superscripts: LINZ, Stats NZ, Open-Meteo and the imagery collection. Then one line for residential water charges and smart meter deployments, which links to the project bibliography (`citations.bib` on the site, `docs/citations.bib` in the repository). The per-region imagery captures and per-provider charge links are no longer listed. Each table's "R" for water charges points to that line.
- **Map description:** names the core sources, says that charges and meter figures come from council and water provider documents, and gives the bibliography's address for full references.

## 79. Citing the archived bibliography

- **LaTeX tables:** every *Copy LaTeX table* note (data tables, data map and region view) ends with "Source: compiled from the sources listed in \citet{hammond2026sources}; data as displayed in NZ Suburb Water Profiles on <date>."
- **Copy sources:** the output starts with the `hammond2026sources` entry (Hammond, 2026, Dataset, Zenodo, all-versions doi 10.5281/zenodo.24856529), so that citation resolves. The bibliography's own entries follow.

## 80. Legend spacing follows its size

- **Sizing:** in the exported legend, each colour bar is at least as wide as its label and its end values at the legend size (at least 12 characters wide). Gaps between bars are about two characters wide.
- **Wrapping:** bars that don't fit across the export width wrap onto further rows, each row centred. Row height and the space under the map grow with the legend size.

## 81. Radar font sizes; island in LaTeX tables

- **Radar chart** (Export settings → *Radar chart*): *Text size* (default 14) sets the wedge titles, their units and the ring labels. *Legend size* (default 13) sets the key and the note under it. The chart's radius shrinks to leave room for larger wedge titles, and the key's spacing grows with the legend size.
- **Island in LaTeX tables:** the data map and region view tables start with an Island column (North or South Island, by the same rule as the no-map view: from the territory's or suburb's position). Rows are sorted North then South, so the table groups by island (`group=multirow`).

## 82. Target chart panel

- **Opening it:** *Export → Target chart…* opens the target (radar) chart in its own panel in the legend column, with a live preview and the download. Its settings are no longer part of Export settings.
- **Text:** its own header and subheader (when left empty, the map export's are used), with their own sizes; the wedge titles size and legend size; and toggles for units under the wedge titles, ring labels (low, mid, high) and the key.
- **Statistics:** a tick list of statistics, which follows the map's levels and annotations until changed (*Follow the map again* resets it).
- **Water service areas:** a tick list of areas (all shown by default).
- **Scale and shading:** scale (as on the map, rank, linear or log); area colours (Dark 2, Set 2, Tableau, Slate); fill opacity; centre size; band shading; chevrons.
- **File:** width (px).
- **Removed:** the explanatory note under the chart.

## 83. Mini targets; pivoted water service area table

- **Mini targets:** the target chart is now a set of mini targets, one per water service area, all on the same scale per statistic (scaled across the areas shown).
  - Each has a wedge per statistic, numbered round the rim, filled from the centre to the area's value. It also has bands for thirds, chevrons, and a dashed empty wedge where there is no value.
  - The export has the header and subheader, then a key (a small target with the wedge numbers beside the list of statistics and units), then the mini targets in a grid labelled with the areas' numbers.
  - Panel settings: colour (a colour per area from the palette, or one colour); radius in the file; and size on the map (× the median square).
- **On the map:** while the target panel is open, the no-map view shows each area's mini target beside its square and label. Drag one to move it; positions are kept per study and scope, and *Reset positions on the map* clears them. They disappear when the panel closes.
- **Header and subheader:** the panel's fields start with the map export's text. Clearing a field leaves that line out of the chart.
- **Water service area LaTeX table:** pivoted, with a column per water service area (North Island first, then by number) and rows for Island, Suburbs and each statistic.

## 84. Wedge labels and statistic ids

- **Wedge labels:** each mini target's wedges are labelled with the statistic's number (its id in the key) or its short name (Target chart → *Wedge labels*). Labels sit just outside the rim, aligned away from the centre.
  - Sizes: *Wedge label size in the file (px)* and *on the map × target*.
  - *Wedge labels on the map* turns them off on the map.
- **Annotation ids:** while the target panel is open, annotation lines for statistics in the target start with the statistic's id, e.g. `[1] Census · Owner-occupied: 68%`, matching the wedge numbers and the key.

## 85. Statistic numbers follow the annotations

- **Numbering:** the target's statistics from the map are numbered with the annotated statistics first, in the order of the annotation lines, then the levels' statistics not annotated. With fewer than 3, the radar wedges' statistics are added after them. Each annotation therefore reads [1], [2], [3] … top to bottom, matching the wedge numbers and the key.
- **Statistics chosen in the panel:** the annotation lines are sorted by their numbers instead, with lines for statistics outside the target last.

## 86. Annotation size; mini targets in the map export

- **Annotation size:** *Annotation size ×* (Display → More settings → Territory labels; default 1) scales the annotation lines, inside squares and outside them.
- **Mini targets in the map export:** opening the target panel turns on *Keep the mini targets on the map*. The mini targets then stay on the no-map view after the panel closes, so the SVG export includes them, with the annotation ids. The setting is also in the target panel and in Export settings (*Include the mini targets*).

## 87. Statistic letters; background territories in the map view

- **Statistic ids are letters:** A, B, C … (then AA, AB …) in the mini targets' wedges, the key and the annotation lines, e.g. `[A] Census · Owner-occupied: 68%`. They no longer clash with the water service areas' numbers (T1, T2 …).
- **Map view:** every territory is drawn as background land, with the study's highlighted. *Territories: This study's* limits only the territories that carry data (and the no-map view's squares). It no longer hides the rest of the map.

## 88. Wedges in legend colours

- **Legend colours (default for the mini targets):** a wedge whose statistic is on a colour level (area fill, boundary colour or water service area colour) is drawn solid in the colour its value has on the map and in the legend, outlined in ink so pale colours stay visible. This is the same rule as the annotation squares. Other wedges keep the area's colour at the fill opacity.
- **Other options:** *A colour per area* and *One colour* remain under Target chart → Mini targets → Colour.

## 89. Colour schemes for the target's other statistics

- **Picking a scheme:** with *Legend colours*, the target panel lists the target's statistics that aren't on a map colour level, each with a colour scheme (Area colour, Blues, Oranges, Greens, Purples, Reds, Greys, Viridis, Magma).
- **How it colours:** with a scheme set, that statistic's wedges are coloured by the value's position among the areas shown (the target's scale for it).
- **Key:** each statistic with a colour (a map level's ramp, or its own scheme) has a small swatch of the ramp beside its letter.

## 90. Wedges show their spectrum

- **Spectrum fill:** with *Legend colours*, a wedge whose statistic has a colour ramp (its map level's, or a scheme chosen in the target panel) is filled with that whole ramp as a radial gradient. The gradient runs from the centre (lowest) to the rim (highest). Each wedge is cut at its value, so a short wedge shows the low end and a full one the whole spectrum, which links wedges of different lengths to the same scale.
- **Setting:** *Fill wedges with their spectrum (centre to rim)* (on by default). When off, wedges are a single legend colour.

## 91. Target scales from 0; scales for statistics not on the map

- **From 0:** the target's linear and log scales start at 0 (*Scales start at 0*, on by default), so wedge length is in proportion to the value. Statistics with negative values keep their lowest value as the start. Rank is unchanged.
- **Statistics not on the map:** each of the target's statistics not on a map colour level has a scale (as set, rank, linear or log) next to its colour scheme. Statistics on map levels follow the scale set in the Display panel, unless the panel's overall *Scale* overrides it.

## 92. PROVIDER and SERVICE AREA POP in the refined provider file

- **New columns:** the refined `nz_suburb_provider` download (Configure → refined files) adds `PROVIDER` and `SERVICE AREA POP`, after your file's columns.
  - `PROVIDER`: the row's PRVDR.
  - `SERVICE AREA POP`: the population living in households in the provider's service area. It is the latest census territory figures (Stats NZ households × mean household size, `ta_census`), summed over the territories the provider serves (its rows' territories and the selected territories assigned to it). Each of the provider's rows carries the same value. It is empty where a territory lacks census figures.
- **Your file is unchanged:** the loaded file isn't modified; the columns are added to the download only.

## 93. Export format 2.0

See [EXPORT_FORMAT.md](EXPORT_FORMAT.md). In summary:

- **Population file:** `nz_provider_population.csv` has one row per provider, with SERVICE AREA POP and HH and REGION POP and HH from the latest census territory figures. The refined `nz_suburb_provider` download keeps the user's own columns again.
- **One provider convention:** `PRVDR` is the study's acronym, blank with no fallback; `PRVDR_SOURCE` records its source; `PROVIDER_CODE` is the explorer's code. This applies in every file, including the panel and charges by period. No file has a `PROVIDER` column.
- **Water rates:** `nz_water_rates.csv` has one row per territory, with `TA_CODE` and `TERRITORY`.
- **Charging class:** `CHARGING_CLASS` is a fixed vocabulary, beside the provider's own `CHARGING_TYPE`.
- **Suburb id:** `SUBURB_LINZ_ID` is added to the suburb, urban/rural, demographics and panel files.
- **Manifest:** `manifest.json` in the CSV zip gives the schema version (2.0), each file's separator, columns and rows, the vocabularies and the conventions.
- **Sample:** a sample export from the demo data is in `docs/examples/sample_export/` (replacing `simulated_export`).

## 94. More provider codes

Configure → 2.2 → *Provider codes in your files*:
- ***Add a code:*** a code that isn't in your files, and the saved provider it stands for. It becomes a match (*saved match*) and can be changed or reset like a file's code.
- ***Territories without a code in your files:*** each selected territory whose files give no code gets a field for the study's code (PRVDR) for that territory. It's kept with the study (`prvdr_acronyms`) and used by every export with `PRVDR_SOURCE` = `study`; *clear* removes it. Codes from your files take precedence and are reported as `provider file`.

## 95. About page

- **Placement:** an unnumbered *About* stage before Overview (Overview stays stage 1).
- **Contents:** the description and the vibecoded / caution note, how to cite (Zenodo, all-versions DOI) and the bibliography link, and two annotated SVG diagrams, each followed by a table of codes.
- **Spatial segmentation** (the navy / blue / gold scheme of the nested-levels slide):
  - **Euler:** S0 national ⊃ SR region (island) ⊃ S1 provider (water service area) ⊃ S2 suburb (district metered area) ⊃ S3 meter (household) ⊃ SE end use, with SU use bands (Q1–Q4) across households.
  - **Zoom chain:** on New Zealand's regional council outlines, with the island highlighted, then a randomly chosen territory (each visit; a regional council if territory outlines aren't loaded) divided into illustrative suburbs. One suburb follows, with its parcels coloured by use band and a meter at each, then one household's end uses.
- **Temporal segmentation** (a complementary warm scheme: aubergine, wine, coral, amber; teal accent):
  - **Euler:** T0 full span ⊃ T1 season ⊃ T2 day group ⊃ T3 weekday ⊃ T4 time-of-day slot, with the all/any tokens and TS.D.
  - **Calendar:** New Zealand seasons under the months, and the record (T0) across.
  - **Flow:** the record to seasons to weekday or weekend to Mon–Sun to one weekday's slots (an illustrative daily profile).

## 96. About diagrams: SVG copy, calendar levels

- **SVG copy:** each About diagram has *Copy SVG* (to the clipboard) and *Download SVG*. The SVG is standalone: namespaced, with the page's colours resolved and a white background.
- **Spatial:** the outer level is named *Fleet / National* again. The use band (SU) is removed from the diagram, the parcels and the code table.
- **Temporal, the dated calendar:** across the top are TY year, TQ quarter, TM month, the NZ season (T1, cyclic), TF fortnight, TD day (365 days, with weekends in the weekend colour) and the record (T0). A dated slot (TS.D) is a T4 slot on one day (TD). The code table lists TY, TQ, TM, TF and TD.

## 97. About map: territories

- **Outlines:** the About page's New Zealand map draws territories (district and city councils, from `ta_outlines`) once signed in, instead of regional councils. Regional councils remain the fallback before the outlines load.
- **The chosen place:** a random territory, highlighted; its island is boxed (SR), and it is the zoom chain's provider area (S1). Islands are assigned by position (the no-map view's rule).

## 98. About figures revised for print (review)

**Layout:** each figure is now two panels sized for print, (a) and (b), each 600–760 px wide. Text is Arial/Helvetica in three sizes (20, 15 and 12.5 px), with contrast-checked code badges. A check in the UI harness confirms no text runs outside its figure or box. Each panel has Copy SVG and Download SVG. Its components can be copied on their own: New Zealand, Service area, Suburb, Household, Calendar periods, Recurring categories. A compact chevron form of each level diagram is also given as its own SVG.

**Spatial:**
- **Codes:** S0–S5 run in sequence: national (database), island, city / water service area, district / suburb, household / water meter, end use / fixture. City, district, household and end use follow Di Mauro et al. (2021); national and island are stated as added levels.
- **Suburb vs DMA:** a suburb is described as a statistical area that may coincide with a DMA.
- **End uses:** shower, bath, faucet, toilet, washing machine, dishwasher, leakage, other (Mazzoni et al. 2023). There is no "CNZ event".
- **Service area:** the provider's whole service area (every territory with its code) is drawn; see section 119 for how a provider serving several councils is shown.
- **Credit:** "Stats NZ, Territorial Authority 2023 (generalised), CC BY 4.0" (or "Regional Council 2025 (clipped)" as the fallback), and suburbs, parcels and fixtures marked illustrative.
- **Code table:** gains a Matrix column with the segmentation matrix's codes (S0, SR, S1, S2, S3, SE).
- **S0 on the spatial map:** a solid S0 frame encloses the whole of New Zealand (both islands): all providers in the database. Inside it, the dashed S1 frame marks the island.

**Temporal:**
- **Panel (a):** the recurring categories are crossed factors: season × day group × time of day within the record, with only weekday nested in day group (Xenochristou et al. 2020). Notes give the season definition (meteorological, Southern Hemisphere) and say a slot can't be shorter than the logging interval.
- **Panel (b):** the calendar periods (dated: TY, TQ, TM, TF, TD) are separate from the recurring categories (flow). January's days are drawn enlarged instead of 365 stripes. Fortnights are defined as 14 days from the record's start. Slots are drawn in one colour.
- **Internal tokens:** these (allseason, anyday, TS.D) are no longer in the figures.

## 99. Show or hide annotations and headers

- **Annotations** (Display → Show; no-map view, when annotations are chosen): hides the annotation lines on the map and in the map export. The chosen statistics stay selected: LaTeX tables, the description, the target's statistics and their letters are unchanged, and the mini targets stay in place.
- **Header and subheader:** each has a *Show* checkbox in Export settings (map export) and in the target panel (target chart). The text is kept while hidden.

## 101. SVG tables

*SVG table…* (data map and region view Export menus; see §102) and *SVG table* (every data table with Copy LaTeX table) draw the same table as Copy LaTeX table: caption, header, rows and notes. Visual aids help reading it:
- **Databars:** on number columns, scaled from 0 to each column's largest value. In the pivoted water service area table they scale within each statistic's row, and a note says so.
- **Bar colours:** a statistic on a map colour level (area fill, boundary or water service area colour) has its bars in that level's legend colour for each value; others are neutral blue.
- **Scales:** a 0–max scale under each bar column.
- **Readability:** a dark header band, zebra rows, and a separator line where the first column's group changes (repeated group names blank).
- **Missing values:** shown as a dimmed "–"; text in a number column (e.g. Island) is printed as text.
- **Notes:** the LaTeX table's notes, with the source citation (Hammond 2026, all-versions DOI) for the map and region tables.

## 102. SVG table settings

*Export → SVG table…* opens a settings panel with a live preview: in the legend column on the data map, and as a floating side panel in the region view. Settings are saved in the browser and also apply to data tables' *SVG table* button.
- **Layout:**
  - Transpose: rows become columns, and bar colours follow their cells.
  - Group repeated first-column values, with separator lines.
  - Zebra rows.
- **Bars:**
  - Show databars, and their width.
  - Scale: auto (by column, or by row in the pivoted area table), column, row, or the whole table.
  - Colour: legend colours, or one neutral colour.
- **Text:**
  - Data labels: right of the bar, above the bar (the bar then fills the cell width), inside the bar, or none.
  - Font family and size.
  - Thousands separators.
- **Style:** header colour, with header text in black or white for contrast.
- **Actions:**
  - Download SVG, Copy SVG, and Reset to defaults.
  - Fonts are set on every text element, so pages that embed the SVG don't override them.

## 103. SVG table: main-view preview, map export, fonts, alignment and shape

- **Preview:** the SVG table preview fills the main view, over the map (data map) or the region map, drawn as an image of the exact file. It can fit to the view or show at full size. With the table added to the map, the preview can show the map and table together, or the table only.
- **Map SVG:** *Add the table to the map SVG export* puts the table on the same canvas as the map export (Export settings → Download SVG, or *Download map + table* in the table panel).
  - Position: below, right of, left of or above the map, aligned to the start, centre or end.
  - Scale: 0 sizes the table with the export width (width / 1000), like the title and legend.
  - Gap: the space between the map and the table.
- **Text:** body, header and caption fonts; body and header sizes; bold header.
- **Alignment:** text cells, numbers (and data labels on bars), header (automatic follows the column), and caption: left, centre, or none (no caption).
- **Shape (longer and thinner):**
  - Max column width: text wraps, up to 4 lines in cells and 6 in headers; bars beside labels shrink.
  - Row height multiplier.
  - Header text horizontal, rotated 45°, or vertical.
  - Wrap or cut long cell text.
  - Under narrow bars, the scale shows only its maximum.
- **Notes below the table:** *Source note* (the Hammond 2026 citation and date) and *Explanatory notes* (how values are made, and the bar scale note) can each be turned off, in the downloaded table and in the map + table export.

## 104. Vertical codes-only chevrons

Beside each codes-only chevron (About, spatial and temporal), a **vertical** form stacks the codes downwards with the least height. Each chevron is only as tall as its code plus a small notch.
- **Width:** set by the font size alone (the widest code plus a small margin). The font size (default 11 px) is set in the About page and saved in the browser.
- **Appearance:** no background, no words.
- **Actions:** Copy and SVG download, as for the horizontal form.

## 105. Pool and garden dots: minimum size; the Gardens menu

- **Minimum dot size:** every pool and garden dot is at least 5 px in radius (10 px across) on screen, at any zoom. This covers the data map's grouped cells and single items, its symbols beside suburb glyphs, and the region map's pools and gardens.
  - Garden dots at the minimum size are drawn more opaque, so their colour stays clear.
  - The scale (map units per screen pixel) comes from the SVG's fitted size: the tighter of width and height, so it is right when the map is height-limited.
- **Gardens ▾ (region map):** the Pools menu's equivalent.
  - *Load / Show / Hide garden area:* moved here from the button row.
  - *Show gardens at every zoom:* garden dots are otherwise shown only when zoomed in, in the garden view, or with the garden area.
  - *Validate gardens (labellers):* the review queue for the region's garden items, labelled with the arrow keys: too much garden, about right, too little garden, or unknown. *Validate pools* switches the queue back to pools.
  - *Re-search garden area (editors):* queues a refresh job (garden_rescan, imagery, publish) that measures the gardens again, keeping the pools.

## 106. Mini targets: wedge outer edge and outer ring

In the Target chart panel → Mini targets → **Edges**:
- **Wedge outer edge** (the arc at each wedge's value):
  - Automatic: ink on legend colours, else the area's colour.
  - One colour: a colour you choose.
  - None: no edge line.
  - Width × applies unless it is None.
- **Outer ring** (the target's rim):
  - Automatic: faint ink.
  - One colour: a colour you choose, with Width ×.
  - None: no ring.

These apply to the target chart file, the mini targets on the map, and the map's SVG export.

## 107. Territory size (Export settings, no-map view)

*Territory size ×* (0.1–4, default 1) scales every water service area square about its own centre by the same factor, so relative sizes are kept.
- **Stays fixed:** the framing of the view and export (from the layout before scaling), positions, the header, legend, annotations and mini targets.
- **Follows the squares:** island outlines and the labels drawn inside squares.
- **Overlaps:** above 1, squares can overlap their neighbours; below 1, gaps widen.

## 108. SVG table rows: Provider header and row order

- **First column header:** transposed, the water service area table's first column is headed *Provider* (its rows are providers); other transposed tables use *Statistic*. *First column header* in the panel's Rows section overrides it; blank goes back to automatic.
- **Row order:**
  - **Provider id:** the default where the rows are providers, in id order (T1, T2, … by number). Other tables keep their rows as listed.
  - **Custom:** shows the rows as a list to drag, or move with ▲▼. The order is saved per table and orientation; *Start again* returns to the id (or listed) order.
  - Bar colours follow their rows when reordered.

## 109. About diagrams: edit the text

Each About diagram has **Edit text** beside Copy SVG and Download SVG. This covers the spatial and temporal (a), (b) and compact chevron panels.
- **The editor:** lists every distinct piece of text in the diagram, each with a box to rewrite it. Every text with that wording changes together.
- **Where edits apply:** on the page, and in Copy SVG, Download SVG and the component crops.
- **Saving:** edits are saved in the browser per diagram, and kept when a diagram is drawn again (e.g. a new random place).
- **Undoing:** clearing a box restores that text; *Reset text* restores the whole diagram.
- **Layout:** positions are not changed, so much longer wording may need a shorter phrasing to fit.
- **Not covered:** the codes-only chevrons hold only codes and aren't edited.

## 110. Temporal chevrons without crossing marks

The temporal chevrons (compact, codes-only and vertical codes-only) no longer carry × marks or the "× crosses; nested" note. How the segments combine is stated in the surrounding text instead.

## 111. Exploded regions (map view)

Export settings → **Exploded regions**, or *Exploded* in the Display panel's Show row (map view only).

**Pieces:**
- Each regional council (its territories), or this study's area as one inset.
- A piece is a copy of the whole map, with every layer: territories, suburbs, glyphs, dots and labels. It is clipped to the region's outline, or to a rectangular panel with a background and frame.

**Placement:**
- **Out from the centre:** from New Zealand's centre or each island's. *Distance ×* is the fraction of each piece's distance from the centre that it moves.
- **In a column** to the right or left of New Zealand, north to south. *Height (× NZ)* sets each piece's height, and *Gap ×* the space from New Zealand.

**Size** (regional council pieces):
- *Size ×*: a factor for every piece.
- *Enlarge small regions* (0–1): moves each region's area toward the median.
- *Region size by:*
  - Their real area; or
  - As the suburbs are sized (the Size by setting); or
  - Sections, titles or pools totalled over the region's suburbs.

  With a characteristic, a region's drawn area is in proportion to its total, the densest region at full size. Regions without suburbs loaded keep their real size.
- *Regions that move:* all, or only this study's, with the others staying in place.

**In place:**
- With regional council pieces: a ghost of the map (opacity, 0 for none).
- With the study inset: the whole map.
- Optional leader lines from where each piece is (an inset also gets its outline in place), the pieces' names (size and colour), and an outline or frame (colour and width).

**Study inset symbols:** the data map's symbols and dots are drawn at the inset's scale, so they read normally there (and small on the national map).

**Notes:**
- While exploded, the copies don't take clicks.
- Reset zoom frames the exploded map.
- The SVG export keeps the same markup: a `<defs>` group used by each piece, with clip paths.

## 112. Interactive HTML export

*Export → Interactive HTML* (data map and region view), and *Interactive HTML* beside Download SVG in Export settings, saves one self-contained HTML file. It works offline in any browser.
- **Content:** the map as exported, with the export settings, title, legend, table, mini targets and exploded regions. In the region view, the region map as shown.
- **Navigation:** zoom (wheel, + / −, double-click), pan (drag) and Reset.
- **Hover details:** from each feature's text.
- **Footer:** the description and sources.

## 113. Suburb names and pool dots in the map view

- **Suburb names:** the font size is set in the label's style, so the page's CSS can't shrink the text to a halo. Their size is their own: *Suburb names (map view), px* in Export settings → Text (default 12 px on screen). The territory labels' *Territory label size ×* (no-map view) no longer applies to them. Names that would overlap one already placed are left out, larger suburbs first.
- **Pool and garden dots:** in views up to 15 km wide (below the 2.5 km full-zoom level), every pool and garden of the regions in view is drawn as its own dot. They come from the region's full lists, loaded once per region as in the region view, and the note says how many are in view. Until the lists load, the grid cells are shown.

## 114. Exploded regions: blow-up and readable symbols

- **Ghost:** the ghost under moved regions is the base map only (outlines and fills), so symbols no longer show faintly at their original places.
- **Symbols at region edges:** each region's symbols, dots, names and territory overlays are kept inside a widened outline (a mask stroked about 35 screen px wide), so symbols near a region's edge aren't cut. The base map stays clipped to the exact outline.
- **Blow-up** (regional council pieces): this study's area is duplicated from where it is drawn in the exploded map, scaled and offset, every object in its place.
  - Display panel → More settings → *Exploded*: Blow-up on/off, *Scale ×* (default 4, relative to its region as drawn), and *Offset →* and *↓* in New Zealand widths and heights (default 0.6 and 0).
  - The same row also has *Regions apart ×* and *size ×*.
  - The blow-up is framed on a background, at least ¾ as wide as tall. A leader line runs from the study area, which is outlined in its region.
  - The map's symbols are drawn to read at the blow-up's scale.

## 115. Exploded regions: one blow-up per region, detail when zoomed, region names

- **Blow-ups per region:** this study's suburbs are grouped by their regional council, with one blow-up per group.
  - One group: offset from where its area is (*Offset →* / *↓*).
  - Several groups: a column to the right of the exploded map, north to south. Each is scaled by *Scale ×* but fitted to its slot (at most 82% of the slot's height, 70% of New Zealand's width). *Offset →* / *↓* shift the column (0.6 → is the default gap).
  - Each blow-up is named by its region and outlined in its region, with a leader line.
- **Detail when zoomed:** the layers (fills, symbols, dots, territory overlays) are drawn for what the view shows through each piece: the view mapped back by each piece's move and scale. Symbols are sized for the most enlarged piece in view. Zooming into a blow-up or an exploded region therefore shows its colours and symbols, and pool dots break up as they do when zooming the plain map.
- **Region names:** drawn at screen size (12 px × *Name size*), largest pieces first. Each goes above its piece, else below, left, right or inside, whichever is clear of names already placed and of the blow-ups. Names are hidden once the view is under half the exploded map's width.

## 116. Exploded regions: performance

- **Plain regions:** regions without this study's data are drawn straight from their own territory outlines, styled as the base map. They are not copies of the whole map, and have no clip paths or masks.
- **Copies:** only regions with study data, the ghost (base map only), study insets and blow-ups use copies. A national exploded map therefore draws the full map content a few times rather than once per region.
- **Zoomed into one enlarged piece:** when a piece (a blow-up, mostly) fills over half the view, the layers are drawn for that piece alone, so detail and any loading of single pool dots follow it rather than everything the view touches.

## 117. Exploded regions: layout of several blow-ups, dragging, large transforms

- **Several blow-ups:**
  - Split between columns on both sides of the exploded map, each on the side its area is on (rebalanced so neither side has more than one extra).
  - The columns' widths make the whole picture match the map view's shape.
  - In a column the blow-ups stack north to south at one width, as large as the column's height allows, each kept to its own shape (scale capped at 6 × *Scale ×*).
  - *Offset →* / *↓* shift the columns.
- **Dragging (Export settings open):** each exploded region and each blow-up can be dragged on the map to move it. Moves are saved (MSTYLE.exPos, in map units, per piece), kept in the SVG export, and cleared with *Reset positions* in Exploded regions. Leader lines and names follow on release.
- **Large transforms:** each piece's move and scale is written about its own centre (translate · scale · translate back). Browsers draw SVG transforms with limited precision, and a piece whose translation in NZTM metres times its scale passed about 16.7 million wasn't drawn at all.

## 118. "In this study" statistic

A statistic in its own **Study** group of the Display panel's statistics: 1 where a suburb's or territory's territory is one of this study's, 0 elsewhere.
- **Levels:** it can go on any level: area fill, boundary colour, water service area colour, or size.
- **The population:** while it is on a level, the map shows every territory (the *Territories* scope is overridden) and the suburbs of every region loaded, not only the study's.
- **Colours:** it always uses the two ends of the level's scheme, the study's at the dark end, whatever the scale setting.
- **Population row:** the Display panel's Territories row adds a *Population* line (how many regions' suburbs are loaded). *Load all suburbs* loads the published figures of every remaining region (once), so all of New Zealand's suburbs are shown.

## 119. About spatial (b): a provider serving several councils; clearer zoom lines

- **Overlap fixed:** the New Zealand map is capped at 262 px wide and the service-area panel starts at x = 298, so the S0 frame no longer runs through the panel or its notes. The S0 caption wraps to two lines inside the map's column. Component crops: New Zealand 0–290, Service area 290–522.
- **Zoom lines:** each zoom (map → service area → suburb → household) is a translucent wedge in the target level's colour with solid edges, from a source box to the enlarged box. Dashed gold lines now mean only the S1 island frame. The map marks the service area with a box.
- **Several councils:** when signed in, a provider that serves more than one territory is preferred (one at random; currently Tiaki Wai: Wellington, Hutt, Upper Hutt, Porirua). Without one, the random territory's provider is used. In the panel, council boundaries are dark dashes on a white casing (suburbs stay thin white lines). The service area's outer edge is gold, and each council carries a number. Below the panel, a legend gives the gold service-area line ("service area: N councils"), the council-boundary line, and the numbered council names (up to 6; then "and N more"). A one-council provider gets "a provider can serve several councils" instead.
- **Heading:** "<provider name>: service area", from the `providers` table (loaded with the outlines after sign-in; the provider code if not loaded). The map fills the served territories in the S2 colour (it was S3).
- **Before sign-in** (regional councils): the heading is the region's name, and the legend reads "regional council outline" and "councils and providers show after sign-in".

## 120. About: "Data in the database"

- **Where:** a section on the About tab, between the temporal figures and How to cite (`#about-data`).
- **What:** every kind of data held, in 7 collapsible groups (Census, Climate, LINZ parcels/titles/buildings, Aerial imagery, Water charges 2026/27, Smart water meter deployments, Boundaries). Each row gives the data, its kind (mean, share, count, series, value …), what it is or how it is made, and its source (linked). Climate is open by default, so for example annual ET₀ is visible straight away.
- **Spatial level:** each group says which level its values are held at, with the level's badge: S3 suburb (census shared out from SA2; climate from the ~9 km grid cell; LINZ and imagery from S4 sections), S2 provider (water charges per territory served; meter deployments by scheme and phase), S1–S3 boundaries.
- **Kept in step with the code:** suburb columns come from the Context tab's catalogue (`CX_COLS`; census measures listed once with their years, the sharing-out method stated once for the group, each measure's meaning from the map's descriptions), meter fields from the Smart meters table (`MD_COLS`), source names and links from `SRC`. Climate time series (monthly 2008–2025; daily from July 2024), pool and garden map points, water-charge fields and boundaries are listed alongside.

## 121. T4 slot groups in the About temporal figures

- **Groups** (one constant, `SLOT_GROUPS` in `app/live_about.js`; hours on the 24 h clock): night 21:00–06:00, with the minimum night flow (MNF) period 02:00–04:00 inside it (MNF takes those hours); morning 06:00–09:00; shoulder 09:00–17:00; evening 17:00–21:00. Morning, shoulder, evening and night were not defined elsewhere in the app; these are the chosen defaults.
- **Panel (a), T4:** the 24 hourly slots are coloured by group (night dark, MNF light blue, morning yellow, shoulder pale, evening red), with each run of hours labelled by name and range beside a group bar; night's range is given once. The hour marks (00:00, 06:00 …) are replaced by the ranges.
- **Panel (b), flow:** the weekday's 24 slots are coloured and labelled the same way; the note reads "one weekday's 24 hourly slots, in slot groups". (Section 98's single slot colour is replaced.)
- **Code table and caption:** the T4 row and the temporal caption list the groups with their times. Labels are plain `<text>` elements, so Edit text can change them.

## 122. Household count: titles on built residential sections; census occupied private dwellings

- **Aim:** the household count is meant to be as close as the loaded sources allow to residential household water meter connections. A connection serves a property with a home on it, lived in or not.
- **Household count** (`suburb_metrics.hh_count`; the app's `hh_count_proxy`, `M_SUBURB_HH_COUNT`, Context's household weight and "Households" column): LINZ titles on residential sections with at least 40 m² of LINZ building outline, each section counting at least once. It leaves out vacant lots (which all titles count) and keeps empty and holiday homes (which the census leaves out); units with their own title count once each. `built_sections` counts the built sections.
- **Building area per section** (`sections.building_m2`, migration 0090): from the stored outlines while a region has them, else the roof area kept per section from imagery. `section_buildings(region)` sets it; `drop_region_buildings` now calls it before outlines are dropped, so the count survives the drop. `suburb_hh_counts(region)` sets the count. The publish step runs both; the migration fills every loaded region. Until a suburb has the count, the app falls back to all titles.
- **Census occupied private dwellings** (`suburb_census.households`, migration 0089): the CEN23_HOU_020 total (already held per SA2 in `census_metrics.households`) shared out to suburbs by titles: each residential section's weight is its titles (at least 1), it carries that share of its SA2's count, and a suburb sums its sections, so suburbs add up to the SA2. The census step does the same for new regions. Shown in Context (census, each year) and as a map statistic ("Occupied private dwellings"; Stats NZ's own figure per territory). Not the household count: it leaves out empty and holiday homes, which still have a connection.
- **About:** "Household count: titles on built residential sections": what it counts and why; totals for loaded regions (count, all titles, sections, census dwellings); a check against the connections providers state in their smart meter documents (`connections_total`, residential where separated), matched by provider name or alias, with the territories loaded; and a table comparing the count with occupied private dwellings, all titles, residential sections and LINZ addresses (not loaded in this database).
