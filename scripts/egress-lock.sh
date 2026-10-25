#!/usr/bin/env bash
# Egress-Lock für peledev-site: blockt ausgehende NEUE Verbindungen des Containers.
# Inbound (published port 127.0.0.1:3016) bleibt unberührt, weil die Regel auf
# die Quell-IP des Containers matcht.
#
# Ausnahme: das interne "here-api" Backend (10.99.250.3) darf erreicht werden,
# damit nginx /api/* proxyen kann. Alles andere (LAN/Internet) bleibt blockiert.
#
# Idempotent: Regel wird vorher entfernt und neu eingefügt.
set -euo pipefail

IP="${1:-10.99.250.2}"
BACKEND_IP="${2:-10.99.250.3}"
CHAIN="DOCKER-USER"

iptables -n -L "$CHAIN" >/dev/null 2>&1 || { echo "chain $CHAIN fehlt (docker nicht gestartet?)"; exit 0; }

# Remove any previous rules for this source.
while iptables -C "$CHAIN" -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT
done
while iptables -C "$CHAIN" -s "$IP" -m conntrack --ctstate NEW -j DROP 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -m conntrack --ctstate NEW -j DROP
done

# Allow backend first, then drop everything else.
iptables -I "$CHAIN" 1 -s "$IP" -m conntrack --ctstate NEW -j DROP
iptables -I "$CHAIN" 1 -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT

iptables -S "$CHAIN" | grep -F -- "$IP" || true
