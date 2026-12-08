#!/usr/bin/env bash
# Redeploy DMeet after uploading a new dmeet.tgz to your home folder (or /tmp). Keeps secrets and server config.
# Usage: sudo bash /opt/dmeet/deploy/update.sh
# The domain comes from apps/web/.env.production. If it changed, this runs install.sh to redo HTTPS and TURN.
set -euo pipefail
APP=/opt/dmeet
if [ -z "${ARCHIVE:-}" ]; then
  for f in "/home/${SUDO_USER:-}/dmeet.tgz" /tmp/dmeet.tgz; do [ -f "$f" ] && { ARCHIVE=$f; break; }; done
fi
[ -n "${ARCHIVE:-}" ] || { echo "No dmeet.tgz found in your home folder or /tmp. Upload it first."; exit 1; }
echo "Updating from $ARCHIVE"
tar -xzf "$ARCHIVE" -C "$APP"
find "$APP/deploy" "$APP/setup" -name '*.sh' -exec sed -i 's/\r$//' {} +

# shellcheck disable=SC1091
. "$APP/deploy/lib.sh"
read_domain "$APP"

if [ ! -x /opt/dmeet-streamhub/bin/dmeet-streamhub ]; then
  echo "StreamHub (media server) not installed yet: running the full install."
  exec bash "$APP/deploy/install.sh"
fi

current=$(head -1 /etc/caddy/Caddyfile 2>/dev/null | tr -d '{ ')
if [ "$current" != "$DOMAIN" ]; then
  echo "Domain changed ($current -> $DOMAIN): running the full install to update HTTPS and TURN."
  exec bash "$APP/deploy/install.sh"
fi

if ! grep -q '^DATABASE_URL=' /etc/dmeet/dmeet.env 2>/dev/null; then
  echo "This server has no database yet: running the full install to add the API, worker, PostgreSQL and Valkey."
  exec bash "$APP/deploy/install.sh"
fi

if [ "$(cat /etc/dmeet/install-version 2>/dev/null || echo 1)" != "$INSTALL_VERSION" ]; then
  echo "Server configuration changed (install version $INSTALL_VERSION): running the full install."
  exec bash "$APP/deploy/install.sh"
fi

build_all "$APP"
migrate_db "$APP"
chown -R dmeet:dmeet "$APP"
systemctl restart dmeet-api dmeet-worker dmeet-server
echo "Updated https://$DOMAIN. Meetings in progress were restarted; clients reconnect on their own."
curl -fsS http://127.0.0.1:4000/health && echo
