# peledev-site

Öffentliche Visitenkarte unter https://peledev.de. Statisches HTML, CSS, JS ohne Build-Schritt, ausgeliefert von nginx (read-only, ohne Egress) über den Cloudflare Tunnel.

- Stil: Konsolenmenü im Look der Konsolenwerbung um 2000. Keine fremden Marken, Logos, Sounds oder Schriften.
- Inhalt: private Apps nirgends erwähnen, keine Mailadresse, keine erfundenen Zahlen oder Statistiken.
- `site/app.js`: Hintergrund-Szene (Canvas), Boot-Intro, Menü, Ton (Web Audio, standardmäßig aus), Uhr. `site/memcard.js`: Easter Egg (Konami-Code oder 5× auf „peledev.de“ im Footer), lädt `codeberg.js` erst beim Öffnen.
- Nach Änderungen an CSS/JS: `python3 scripts/version-assets.py` (nginx cached 30 Tage immutable). `site/codeberg.js` erzeugt `scripts/codeberg-heatmap.py` täglich per `~/homelab/ops/crontab` (nicht im Repo).
- CSP erlaubt nur `'self'`: keine Inline-Skripte oder -Styles, keine externen Ressourcen.
- Neue Speicherung im Browser oder neue Datenverarbeitung muss in `site/datenschutz.html` stehen.
- Vor Push: `scripts/check-public.sh` (läuft auch als pre-push-Hook). Repo ist öffentlich.
- Deploy: `docker compose up -d`. Änderungen in `site/` sind sofort live.
