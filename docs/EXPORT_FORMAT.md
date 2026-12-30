# Export format (schema version 2.0)

The integration format is the **CSV zip** from *Export → Export .zip of CSVs*. The `.xlsx` export holds the same tables as sheets, without `manifest.json`. A sample export from the bundled demo data is in [`examples/sample_export/`](examples/sample_export/) and as [`examples/sample_export.zip`](examples/sample_export.zip).

## manifest.json

Every zip carries `manifest.json`:

```json
{
  "schema": "nz-suburb-water-export",
  "schema_version": "2.0",
  "generated_at": "…",
  "study": "…",
  "files": [{ "name": "nz_suburb_ref.csv", "separator": "comma", "encoding": "UTF-8", "columns": ["…"], "rows": 9 }, …],
  "vocabularies": { … },
  "conventions": { … },
  "sources": "https://water-rha-nz.github.io/explore-nz-suburb-water/citations.bib"
}
```

A consumer should refuse a `schema_version` it doesn't know. The major version changes when columns are renamed or removed; the minor version changes when columns are added. `MANIFEST.txt` is the human-readable summary (regions, periods, sources).

## Conventions

| Column | Meaning |
|---|---|
| `PRVDR` | The study's acronym for the territory (its data key). **Blank where the study has none**: there is no fallback. |
| `PRVDR_SOURCE` | Where `PRVDR` came from: `study` (set in the study), `provider file` (`nz_suburb_provider.csv`), `provider match` (a code matched to a saved provider), or blank. |
| `PROVIDER_CODE` | The explorer's own provider code for the territory (always filled where known). |
| `SUBURB_LINZ_ID` | The LINZ suburb id: stable, unlike `M_SUBURB`, which can carry a ` (Type)` suffix where LINZ lists two features under one name in a territory. |
| `TA_CODE`, `TERRITORY` | Stats NZ territorial authority code and name. |

No file has a column named `PROVIDER`. Files from before version 2.0 used `PROVIDER` for either the acronym or the explorer's code.

## Files and separators

All files are UTF-8. Every file is comma-separated except `nz_urban_rural.csv`, which is **tab-separated** (kept for the original suburb lookup tool). `manifest.json` states each file's separator.

| File | Rows | Key columns |
|---|---|---|
| `nz_suburb_ref.csv` | one per suburb | `M_SUBURB, SUBURB_LINZ_ID, TYPE` (LINZ feature type), `M_TERRITORY, M_SUBURB_HH_COUNT` (household count: LINZ titles on residential sections with at least 40 m² of building, the closest loaded measure to household meter connections; all residential titles for a region not yet published again) |
| `nz_urban_rural.csv` (tab) | one per suburb | `SUBURB, SUBURB_LINZ_ID, TYPE` (urban/rural), `PRVDR, PRVDR_SOURCE, PROVIDER_CODE, NOTE` |
| `nz_suburb_demographics.csv` | one per residential suburb | `M_SUBURB, SUBURB_LINZ_ID, M_TERRITORY, PRVDR, PRVDR_SOURCE, PROVIDER_CODE`, then the chosen statistics |
| `nz_household_ref.csv` | one per household | `M_SUBURB, …, SUBURB_LINZ_ID, SA2_CODE, …` |
| `nz_suburb_hh_area_stats.csv` | one per suburb and measure | `M_SUBURB, M_TERRITORY, SUBURB_LINZ_ID, MEASURE, …` |
| `suburb_metadata_panel.csv` | suburb × year × season | `REGION, M_SUBURB, SUBURB_LINZ_ID, PRVDR, PRVDR_SOURCE, PROVIDER_CODE, YEAR, SEASON, …` |
| `nz_provider_population.csv` | **one per provider** | `PRVDR, PRVDR_SOURCE, PROVIDER_CODE, TA_CODES, TERRITORIES, REGION, SERVICE AREA POP, SERVICE AREA HH, REGION POP, REGION HH, CENSUS_YEAR` |
| `nz_water_rates.csv` | **one per territory** | `PRVDR, PRVDR_SOURCE, PROVIDER_CODE, TA_CODE, TERRITORY, CHARGING_CLASS, CHARGING_TYPE, FIXED_NZD_PA, VOLUMETRIC_NZD_PER_M3, THRESHOLD_L_PER_DAY, …` |
| `water_charges_by_period.csv` | territory × charge component × period | `REGION, TA_CODE, TERRITORY, PERIOD_NOTE, PRVDR, PRVDR_SOURCE, PROVIDER_CODE, NAME, STUDY_LINKED_PROVIDER, COMPONENT, VALUE, UNIT, START, END, CHARGING_CLASS, CHARGING_TYPE, …` |
| `climate_timeseries.csv` | climate cell (or suburb) × period | `CLIMATE_CELL, SUBURBS, REGIONS, PERIOD, DAYS, COMPLETE, RAIN_MM, ET0_MM, TMEAN_C, TMAX_C` |
| `sa2_census_wide.csv`, `DATA_DICTIONARY.csv` | as named | — |

### nz_provider_population.csv

There is one row per provider: its `PRVDR`, or, where the study has no acronym, one row per territory under the explorer's code with `PRVDR` blank.

- **Service area:** the territories in scope that the provider serves.
- **`REGION`:** their regional council(s), separated by `;` if more than one.
- **Population:** from Stats NZ's latest census territory figures (`CENSUS_YEAR`).
  - `… HH`: households.
  - `… POP`: people in households (households × mean household size). This is not the published usual-resident population, which also counts people in non-private dwellings.
- **Region figures:** `REGION POP` and `REGION HH` cover every territory of those regional councils.
- **Missing figures:** cells are blank where any territory lacks census figures.

This file replaces the earlier practice of adding provider population to `nz_suburb_provider.csv`, which has one row per suburb and keeps the pipeline's own name.

## Fixed vocabularies

| Column | Values |
|---|---|
| `nz_urban_rural.csv` `TYPE` | `Urban`, `Rural`, `Non-residential` (a LINZ feature with no residential sections), blank (not classified). A LINZ *Suburb* is Urban unless sparse and large; other LINZ features are Urban where they have at least 300 titles per km² and a median section of at most 4,000 m². |
| `CHARGING_CLASS` | `fixed`, `volumetric`, `value-based`, `fixed + volumetric`, `fixed + value-based`, `volumetric + value-based`, `fixed + volumetric + value-based`, `unknown`. Derived from the charge components recorded (a fixed charge > 0, a per-m³ charge > 0, a rate on property value > 0). `CHARGING_TYPE` keeps the provider's own wording, which is free text. |
| `COMPONENT` (charges by period) | `FIXED`, `VOLUMETRIC`, `THRESHOLD`, `VALUE_BASED`, `NONE` |
| `PRVDR_SOURCE` | `study`, `provider file`, `provider match`, blank |

## Units

- `FIXED_NZD_PA`: NZD per year.
- `VOLUMETRIC_NZD_PER_M3`: NZD per m³.
- `THRESHOLD_L_PER_DAY`: litres per day.

The export builder's *original tool headers* option restores `FIXED_PA`, `VOLUMETRIC_PA` and `THRESHOLD_Lpd` for the original suburb lookup tool.
