#!/usr/bin/env bash
# Starts PostgreSQL and the Valkey/Redis-compatible store in WSL (both bind to localhost, reachable from Windows).
# Run as root:  wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-data.sh
set -uo pipefail

service postgresql start >/dev/null
if command -v valkey-server >/dev/null 2>&1; then service valkey-server start >/dev/null; else service redis-server start >/dev/null; fi

for i in $(seq 1 20); do
  su postgres -c "pg_isready -q" && break
  sleep 1
done
su postgres -c "pg_isready" || { echo "PostgreSQL did not start"; exit 1; }
(valkey-cli ping 2>/dev/null || redis-cli ping) | grep -q PONG || { echo "Valkey/Redis did not start"; exit 1; }
echo "Data services running"
