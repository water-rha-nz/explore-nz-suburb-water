# explore-nz-suburb-water

Explore NZ Suburb Water prepares suburb-level metadata for residential water-demand analysis anywhere in New Zealand. It assembles the explanatory variables of Ghavidelfar et al. (2018), except water consumption:
- sections, roofs, gardens and pools from LINZ data and aerial imagery;
- household size, income, bedrooms, tenure and dwelling type from the Stats NZ census;
- daily climate from Open-Meteo;
- water charges.

Results export in the formats of the original `suburb_lookup.html` reference builder, plus a panel for modelling.

**The app does not store or process water consumption.** Join your own consumption data to the exports using `M_SUBURB`, `PRVDR` or SA2 code.

## Status
- **Specification:** [`docs/SPEC.md`](docs/SPEC.md), covering architecture, data model, workflows, exports, Supabase project and Google sign-in setup, and milestones.
- **Database:** a draft migration is in [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql). No Supabase project exists yet (SPEC section 12).
- **Source index:** [`index/`](index/) has, for all 67 TAs served by the 64 water providers, every API request needed to prepare that region (1,002 templates; nothing executed). Regenerate with `tools/build_source_index.py`.
- **Back-end:** a Python worker ([`backend/`](backend/), SPEC section 17). Hosted on GitHub Actions ([`docs/examples/worker.yml`](docs/examples/worker.yml)), one region per run.
- **Usage limits:** the app runs on the free keys of every service, one region at a time. There are no national runs. Budgets, pacing and throttling (Retry-After, backoff, circuit breaker) are enforced by [`backend/nzsw/limits.py`](backend/nzsw/limits.py) (SPEC section 20).
- **Validation pack:** labellers export flagged imagery tiles plus an outcome template and schema, and import completed outcome files (SPEC section 19).
- **Live app:** https://water-rha-nz.github.io/explore-nz-suburb-water/
  - Google sign-in. Signed-out visitors see only a landing page; new accounts wait for an admin's approval.
  - The data is served from Supabase under row-level security. Anonymous database access is revoked entirely (migration 0007).
  - The source is `app/live.js` plus the stage UI from `demo/index.html`, built by `tools/build_app.py`.
  - The static demo (`demo/`) stays in the repo for offline review. It is no longer published.

## Pilot results (Taupō 2023 and Tauranga 2025 imagery)
- **Pools:** 97–100% precision on validated chips. Estimated recall is 77% (Taupō) and 80% (Tauranga), so pool counts are a lower bound. Tauranga's deep-blue pools need the colour rule recalibrated.
- **Gardens:** the labeller rated all 90 sampled sections "about right".
- **Section area:** LINZ parcel polygons match legal survey areas within 1% for 98–99.5% of sections.

## Authors
- The maintainers of [water-rha-nz/explore-nz-suburb-water](https://github.com/water-rha-nz/explore-nz-suburb-water).
- **Co-author: Claude Opus 5.5** (Anthropic, model `claude-opus-5-5`), via Claude Code: design, code, data research and documentation, written with and reviewed by the maintainers. Commits it contributed carry the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Sources and citations

[`docs/citations.bib`](docs/citations.bib) is the curated BibTeX bibliography of every source the app uses. It covers LINZ and Stats NZ data, Open-Meteo and ERA5 climate data, each council's or water provider's residential water charges, and smart water meter deployment documents. Lines starting `% CHECK` flag entries still to verify; BibTeX ignores them. The app's *Export → Copy sources* uses this file as written. The file is also published with the app, as `citations.bib` next to its page.

## How to cite
Cite the archived release on Zenodo, not the live app: the live app and `docs/citations.bib` change, the release does not. GitHub's *Cite this repository* button reads [`CITATION.cff`](CITATION.cff); Zenodo reads [`.zenodo.json`](.zenodo.json).

**Making a release (maintainers):**
1. Sign in to Zenodo with GitHub and switch this repository on under *GitHub* in Zenodo's settings.
2. Clear or resolve the `% CHECK` lines in `docs/citations.bib`: the archive is permanent and public.
3. Publish a GitHub release (e.g. tag `v1.0.0`). Zenodo archives it and mints a version DOI plus a concept DOI that always points to the latest version.
4. Add the DOI badge and the version DOI to this section.

## Licences
- Code: **Apache-2.0** ([`LICENSE`](LICENSE)).
- Data, exports and labels: **CC BY 4.0** ([`LICENSE-DATA`](LICENSE-DATA)).
- Source credits are in [`ATTRIBUTION.md`](ATTRIBUTION.md): LINZ, Stats NZ, Open-Meteo / Copernicus.
