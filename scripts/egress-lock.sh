#!/usr/bin/env bash
# Blocks every new outbound connection from the public nginx container.
# Run by peledev-egress-lock.service at boot; safe to run repeatedly.
set -euo pipefail

CHAIN="DOCKER-USER"
NGINX_IP="10.99.250.2"
# Former counter backend; its rules are only removed.
OLD_IPS="10.99.250.3"

iptables -n -L "$CHAIN" >/dev/null 2>&1 || { echo "chain $CHAIN fehlt (docker nicht gestartet?)"; exit 0; }

# Remove every rule for these sources so repeated runs do not stack up.
for ip in "$NGINX_IP" $OLD_IPS; do
  iptables -S "$CHAIN" | grep -E -- "-s $ip/32" | sed 's/^-A /-D /' | while read -r rule; do
    # shellcheck disable=SC2086
    iptables $rule
  done
done

iptables -I "$CHAIN" 1 -s "$NGINX_IP" -m conntrack --ctstate NEW -j DROP

iptables -S "$CHAIN" | grep -E "10\.99\.250\." || true
