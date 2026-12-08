#!/usr/bin/env python3
"""Sets ?v=<hash> on every asset reference in site/*.html.

nginx caches CSS/JS for 30 days as immutable, so each changed file needs
a new URL. Run after every change to styles.css, app.js or memcard.js:
    python3 scripts/version-assets.py
codeberg.js is versioned by scripts/codeberg-heatmap.py.
"""
import hashlib
import pathlib
import re

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
ASSETS = ("styles.css", "app.js", "memcard.js")


def main() -> int:
    for name in ASSETS:
        digest = hashlib.sha256((SITE / name).read_bytes()).hexdigest()[:8]
        pattern = re.compile(re.escape(name) + r"\?v=[0-9a-f]{8}")
        changed = []
        for html in sorted(SITE.glob("*.html")):
            text = html.read_text(encoding="utf-8")
            new = pattern.sub(f"{name}?v={digest}", text)
            if new != text:
                html.write_text(new, encoding="utf-8")
                changed.append(html.name)
        print(f"{name} v={digest} -> {', '.join(changed) or 'unverändert'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
