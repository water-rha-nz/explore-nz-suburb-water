# UI review harness

Renders the built app (`app/index.html`) with a fake Supabase client and the demo data, and screenshots every tab.

```sh
python3 tools/build_app.py
python tests/ui/harness.py /tmp/ui --study            # study of both demo regions
python tests/ui/harness.py /tmp/ui --study --study-ta 021   # one-territory study: Context "Add regions" is exercised
```

Output: one PNG per tab (`01_region.png` …), plus `errors.txt` (page errors and console errors/warnings). Requires Python
Playwright with Chromium (`playwright install chromium`) and Chromium's system libraries (on Debian: `playwright install-deps`).
Without root, the libraries can be downloaded with `apt-get download` and unpacked with `dpkg -x`, then passed via
`LD_LIBRARY_PATH`; Chromium also needs a font (e.g. `fonts-dejavu-core`) and `FONTCONFIG_FILE` pointing at a config listing it.
