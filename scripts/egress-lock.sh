#!/usr/bin/env bash
set -euo pipefail

CHAIN="DOCKER-USER"
BACKEND_IP="10.99.250.3"
NGINX_IP="10.99.250.2"

iptables -n -L "$CHAIN" >/dev/null 2>&1 || { echo "chain $CHAIN fehlt (docker nicht gestartet?)"; exit 0; }

NTFY_IP="$(getent ahostsv4 ntfy.sh 2>/dev/null | awk '{print $1; exit}')"
[ -z "$NTFY_IP" ] && NTFY_IP="159.203.148.75"

reset_ip() {
  local IP="$1"
  while iptables -C "$CHAIN" -s "$IP" -m conntrack --ctstate NEW -j DROP 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -m conntrack --ctstate NEW -j DROP
  done
  while iptables -C "$CHAIN" -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT
  done
  while iptables -C "$CHAIN" -s "$IP" -d "$NTFY_IP" -p tcp --dport 443 -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -d "$NTFY_IP" -p tcp --dport 443 -m conntrack --ctstate NEW -j ACCEPT
  done
  # Remove DNS allow rules (any dest) for this source.
  while iptables -C "$CHAIN" -s "$IP" -p udp --dport 53 -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -p udp --dport 53 -m conntrack --ctstate NEW -j ACCEPT
  done
  while iptables -C "$CHAIN" -s "$IP" -p tcp --dport 53 -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; do
    iptables -D "$CHAIN" -s "$IP" -p tcp --dport 53 -m conntrack --ctstate NEW -j ACCEPT
  done
}

allow_ip() {
  local IP="$1"
  local allow_backend="$2"
  local allow_ntfy="$3"

  reset_ip "$IP"

  # Insert DROP first (bottom of this IP's group).
  iptables -I "$CHAIN" 1 -s "$IP" -m conntrack --ctstate NEW -j DROP

  # Then insert allows above it.
  if [ "$allow_backend" = "1" ]; then
    iptables -I "$CHAIN" 1 -s "$IP" -d "$BACKEND_IP" -m conntrack --ctstate NEW -j ACCEPT
  fi

  if [ "$allow_ntfy" = "1" ]; then
    iptables -I "$CHAIN" 1 -s "$IP" -d "$NTFY_IP" -p tcp --dport 443 -m conntrack --ctstate NEW -j ACCEPT
    # DNS to any destination (Docker embedded DNS + external)
    iptables -I "$CHAIN" 1 -s "$IP" -p udp --dport 53 -m conntrack --ctstate NEW -j ACCEPT
    iptables -I "$CHAIN" 1 -s "$IP" -p tcp --dport 53 -m conntrack --ctstate NEW -j ACCEPT
  fi
}

allow_ip "$NGINX_IP" 1 0
allow_ip "$BACKEND_IP" 0 1

echo "ntfy IP: $NTFY_IP"
iptables -S "$CHAIN" | grep -E "10\.99\.250\.(2|3)" || true
