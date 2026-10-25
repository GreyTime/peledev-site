#!/usr/bin/env bash
# Egress-Lock für peledev-site: blockt ausgehende NEUE Verbindungen der Container.
# Inbound (published port 127.0.0.1:3016) bleibt unberührt.
#
# Ausnahme: nginx (10.99.250.2) darf das interne Backend (10.99.250.3) erreichen,
# damit /api/* proxied werden kann. Backend hat keinen Egress.
#
# Idempotent.
set -euo pipefail

CHAIN="DOCKER-USER"
BACKEND_IP="10.99.250.3"

iptables -n -L "$CHAIN" >/dev/null 2>&1 || { echo "chain $CHAIN fehlt (docker nicht gestartet?)"; exit 0; }

lock_ip() {
  local IP="$1"
  local allow_backend="${2:-0}"

  # remove previous rules for this source
  while iptables -C "$CHAIN" -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT
  done
  while iptables -C "$CHAIN" -s "$IP" -m conntrack --ctstate NEW -j DROP 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -m conntrack --ctstate NEW -j DROP
  done

  if [ "$allow_backend" = "1" ]; then
    iptables -I "$CHAIN" 1 -s "$IP" -m conntrack --ctstate NEW -j DROP
    iptables -I "$CHAIN" 1 -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT
  else
    iptables -I "$CHAIN" 1 -s "$IP" -m conntrack --ctstate NEW -j DROP
  fi
}

lock_ip "10.99.250.2" 1
lock_ip "10.99.250.3" 0

iptables -S "$CHAIN" | grep -E "10\.99\.250\.(2|3)" || true
