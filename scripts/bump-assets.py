#!/usr/bin/env python3
"""Setzt die Cache-Buster-Hashes in site/index.html auf den Dateiinhalt.

styles.css und easter.js werden von nginx 30 Tage immutable gecacht.
Nach jeder Aenderung hier einmal laufen lassen, sonst sehen Besucher die
alte Datei. codeberg.js wird von scripts/codeberg-heatmap.py gesetzt.
"""
import hashlib
import pathlib
import re

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
INDEX = SITE / "index.html"
TARGETS = {"styles.css": "styles.css", "easter.js": "easter.js"}


def main() -> int:
    html = INDEX.read_text(encoding="utf-8")
    out = html
    for name in TARGETS:
        digest = hashlib.sha256((SITE / name).read_bytes()).hexdigest()[:8]
        out = re.sub(
            rf"{re.escape(name)}\?v=[0-9a-f]{{8}}", f"{name}?v={digest}", out
        )
        print(f"{name}: {digest}")
    if out != html:
        INDEX.write_text(out, encoding="utf-8")
        print("index.html aktualisiert")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
