#!/usr/bin/env python3
"""Holt die Codeberg-Heatmap und schreibt sie als site/codeberg.js.

Warum statisch: nginx laeuft read-only ohne Netzzugriff, und die CSP
erlaubt kein fetch() (default-src 'none'). Also erzeugt dieses Skript
auf dem Host ein winziges JS-Datenfile; die Seite laedt es erst, wenn
das Easter Egg geoeffnet wird. Die Datei ist nicht im Repo;
nginx liefert sie ohne Langzeit-Cache aus. Laeuft taeglich per
~/homelab/ops/crontab.

Aufruf:  python3 scripts/codeberg-heatmap.py
Exit 1 bei Netz-/API-Fehler, dann bleibt das alte Datenfile stehen.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

USER = "pele"
API = f"https://codeberg.org/api/v1/users/{USER}/heatmap"
TZ = ZoneInfo("Europe/Berlin")
WEEKS = 53

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
DATA_JS = SITE / "codeberg.js"


def fetch() -> list[dict]:
    req = urllib.request.Request(
        API,
        headers={
            "User-Agent": "peledev.de heatmap generator (+https://peledev.de)",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if not isinstance(payload, list):
        raise ValueError(f"unerwartete Antwort: {type(payload).__name__}")
    return payload


def day_counts(entries: list[dict]) -> dict[date, int]:
    counts: dict[date, int] = {}
    for e in entries:
        try:
            ts = int(e["timestamp"])
            n = int(e["contributions"])
        except (KeyError, TypeError, ValueError):
            continue
        # Gitea liefert einen Eintrag pro Commit-Zeitstempel, nicht pro Tag.
        d = datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(TZ).date()
        counts[d] = counts.get(d, 0) + n
    return counts


def window(today: date) -> tuple[date, date]:
    """Rasteranfang (Sonntag) und heute.

    Das Grid endet am Samstag der laufenden Woche, also genau
    WEEKS*7 Tage ab `start`. Alles nach `today` bleibt leer.
    """
    sunday = today - timedelta(days=(today.weekday() + 1) % 7)  # Montag=0
    return sunday - timedelta(days=7 * (WEEKS - 1)), today


def main() -> int:
    try:
        entries = fetch()
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError) as exc:
        print(f"Codeberg-API nicht erreichbar: {exc}", file=sys.stderr)
        return 1

    counts = day_counts(entries)
    today = datetime.now(TZ).date()
    start, end = window(today)

    days = {
        d.isoformat(): n
        for d, n in sorted(counts.items())
        if start <= d <= end and n > 0
    }
    total = sum(days.values())
    active = len(days)

    data = {
        "user": USER,
        "from": start.isoformat(),
        "to": end.isoformat(),
        "weeks": WEEKS,
        "total": total,
        "active_days": active,
        "updated": today.isoformat(),
        "days": days,
    }
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))

    DATA_JS.write_text(
        "/* Erzeugt von scripts/codeberg-heatmap.py - nicht von Hand bearbeiten. */\n"
        f"window.PELEDEV_CB={body};\n",
        encoding="utf-8",
    )

    print(
        f"codeberg.js: {total} Beitraege an {active} Tagen "
        f"({start}..{end})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
