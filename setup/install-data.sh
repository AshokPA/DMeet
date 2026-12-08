#!/usr/bin/env bash
# Installs the DMeet data services in WSL (Ubuntu 24.04): PostgreSQL 18 and a Valkey/Redis-compatible store.
# Run as root:  wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/install-data.sh
# Safe to run again. Creates the database "dmeet" owned by the role "dmeet".
# Password: DB_PASSWORD if set (the cloud install passes a generated one), else "dmeet" (local development only).
set -euo pipefail
DB_PASSWORD=${DB_PASSWORD:-dmeet}
export DEBIAN_FRONTEND=noninteractive

if ! command -v /usr/lib/postgresql/18/bin/postgres >/dev/null 2>&1; then
  echo "==> PostgreSQL 18"
  apt-get update -y
  apt-get install -y --no-install-recommends curl ca-certificates gnupg lsb-release
  install -d /usr/share/postgresql-common/pgdg
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
    > /etc/apt/sources.list.d/pgdg.list
  apt-get update -y
  apt-get install -y postgresql-18
fi

if ! command -v redis-server >/dev/null 2>&1 && ! command -v valkey-server >/dev/null 2>&1; then
  echo "==> Valkey-compatible store"
  apt-get install -y valkey-server 2>/dev/null || apt-get install -y redis-server
fi

bash "$(dirname "$0")/start-data.sh"

echo "==> Database"
su postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='dmeet'\"" | grep -q 1 \
  || su postgres -c "psql -c \"CREATE ROLE dmeet LOGIN\""
su postgres -c "psql -c \"ALTER ROLE dmeet PASSWORD '$DB_PASSWORD'\"" >/dev/null
su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='dmeet'\"" | grep -q 1 \
  || su postgres -c "psql -c \"CREATE DATABASE dmeet OWNER dmeet\""
su postgres -c "psql -d dmeet -c 'CREATE EXTENSION IF NOT EXISTS citext'"
echo "==> Ready: postgres://dmeet:***@localhost:5432/dmeet and redis://localhost:6379"
