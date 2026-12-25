#!/usr/bin/env python3
"""Regenerate the self-hosted Vazirmatn subsets in public/fonts/.

Source: @fontsource-variable/vazirmatn (OFL-1.1, see public/fonts/LICENSE).
Two cuts, both measured 2026-12-25:
  1. Variable axis narrowed 100-900 -> 400-900 (the site never uses <400;
     grep font-weight in src/styles). Arabic 46K -> 35K, Latin 34K -> 26K.
  2. Glyph subset to the ranges the Persian UI can emit. Arabic -> 33K,
     Latin -> 20K. Anything outside falls back to system-ui per glyph.
Total font transfer 80K -> 53K on Slow-4G. Run after bumping the package:
  python3 scripts/subset-fonts.py   (needs fonttools: pip install fonttools brotli)
"""
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "node_modules/@fontsource-variable/vazirmatn/files"
OUT = ROOT / "public/fonts"
OUT.mkdir(parents=True, exist_ok=True)

JOBS = [
    (
        "vazirmatn-arabic-wght-normal.woff2",
        "vazirmatn-arabic-v1.woff2",
        "U+0600-06FF,U+200C-200F,U+2010-2011,U+FB50-FDFF,U+FE70-FEFF",
    ),
    (
        "vazirmatn-latin-wght-normal.woff2",
        "vazirmatn-latin-v1.woff2",
        "U+0020-007E,U+00A0-00FF,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2605,U+2713",
    ),
]

for src_name, out_name, unicodes in JOBS:
    with tempfile.NamedTemporaryFile(suffix=".woff2") as tmp:
        subprocess.run(
            [
                sys.executable, "-m", "fontTools.varLib.instancer",
                str(SRC / src_name), "wght=400:900", "-o", tmp.name,
            ],
            check=True, capture_output=True,
        )
        subprocess.run(
            [
                sys.executable, "-m", "fontTools.subset", tmp.name,
                f"--output-file={OUT / out_name}", "--flavor=woff2",
                "--layout-features=*", f"--unicodes={unicodes}",
            ],
            check=True, capture_output=True,
        )
    print(out_name, (OUT / out_name).stat().st_size, "bytes")
