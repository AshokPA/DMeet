#!/usr/bin/env bash
# DMeet one-server install for Ubuntu 24.04 (x86_64 or arm64).
# Made for a Google Cloud Ubuntu 24.04 VM (any Ubuntu 24.04 VM with a public IP works).
# Installs and starts: DMeet StreamHub (media server), DMeet server, TURN (coturn), Caddy (HTTPS + web app).
#
# Usage (as root, from the unpacked repo):
#   sudo bash /opt/dmeet/deploy/install.sh
# The domain comes from apps/web/.env.production (VITE_DMEET_SERVER_URL=wss://<domain>/ws).
# Optional: PUBLIC_IP=1.2.3.4 (auto-detected otherwise). Safe to run again: it keeps the generated secrets.
set -euo pipefail

APP=/opt/dmeet
# shellcheck disable=SC1091
. "$APP/deploy/lib.sh"
read_domain "$APP"
STREAMHUB=/opt/dmeet-streamhub
CONF=$STREAMHUB/etc/streamhub
ETC=/etc/dmeet
RTP_PORTS="20000-40000"
TURN_MIN=40001
TURN_MAX=41000

[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }
[ -f "$APP/package.json" ] || { echo "Repo not found in $APP. Unpack it there first (see deploy/README.md)."; exit 1; }

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

# ------------------------------------------------------------------ packages
step "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  git make cmake pkg-config libtool automake gengetopt curl ca-certificates gnupg openssl \
  libmicrohttpd-dev libjansson-dev libssl-dev libsofia-sip-ua-dev libglib2.0-dev libopus-dev \
  libogg-dev libcurl4-openssl-dev liblua5.3-dev libconfig-dev libnice-dev libsrtp2-dev libwebsockets-dev \
  coturn iptables-persistent debian-keyring debian-archive-keyring apt-transport-https

# Node version: the same major as .nvmrc and package.json "engines" (22).
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" != 22 ]; then
  step "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null; then
  step "Installing Caddy"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

# ------------------------------------------------------------------ addresses and secrets
PUBLIC_IP=${PUBLIC_IP:-$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me)}
PRIVATE_IP=$(ip -4 route get 1.1.1.1 | awk '{for (i=1;i<=NF;i++) if ($i=="src") print $(i+1)}')
echo "Public IP: $PUBLIC_IP   Private IP: $PRIVATE_IP   Domain: $DOMAIN"

mkdir -p "$ETC"
chmod 700 "$ETC"
if [ ! -f "$ETC/secrets" ]; then
  cat > "$ETC/secrets" <<EOF
MEDIA_ADMIN_KEY=$(openssl rand -hex 24)
TURN_USER=dmeet
TURN_PASSWORD=$(openssl rand -hex 16)
EOF
  chmod 600 "$ETC/secrets"
fi
# Secrets added later (accounts, join tickets, encrypted data): add any that are missing, keep the rest.
add_secret() { grep -q "^$1=" "$ETC/secrets" || echo "$1=$2" >> "$ETC/secrets"; }
add_secret DB_PASSWORD "$(openssl rand -hex 16)"
add_secret AUTH_JWT_SECRET "$(openssl rand -hex 32)"
add_secret JOIN_TICKET_SECRET "$(openssl rand -hex 32)"
add_secret DATA_ENCRYPTION_KEY "$(openssl rand -hex 32)"
# TURN uses short-lived credentials made from this secret (coturn use-auth-secret); see middleware/src/signaling/turn.ts.
add_secret TURN_SECRET "$(openssl rand -hex 32)"
# shellcheck disable=SC1091
. "$ETC/secrets"

# ------------------------------------------------------------------ media server
# Built from setup/streamhub (same script as local WSL). FORCE_STREAMHUB_BUILD=1 rebuilds it.
if [ ! -x "$STREAMHUB/bin/dmeet-streamhub" ] || [ -n "${FORCE_STREAMHUB_BUILD:-}" ]; then
  step "Building DMeet StreamHub, the media server (takes 5-15 minutes)"
  find "$APP/setup" -name '*.sh' -exec sed -i 's/$//' {} +
  SRC_DIR=/opt/src/dmeet-streamhub PREFIX="$STREAMHUB" bash "$APP/setup/streamhub/build.sh"
fi

step "Configuring the media server"
# The service user, needed now: the media server runs as it and reads its configs through its group.
id dmeet >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin dmeet
# Shared systemd hardening for every DMeet service (each unit adds ProtectSystem).
HARDENING="NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes"
sed -i -E "s|^\s*#?\s*rtp_port_range = .*|\trtp_port_range = \"$RTP_PORTS\"|" "$CONF/streamhub.jcfg"
sed -i -E "s|^\s*#?\s*nat_1_1_mapping = .*|\tnat_1_1_mapping = \"$PUBLIC_IP\"|" "$CONF/streamhub.jcfg"
# Keep the private address too: TURN on this same machine relays to it.
sed -i -E "s|^\s*#?\s*keep_private_host = .*|\tkeep_private_host = true|" "$CONF/streamhub.jcfg"
# Only the DMeet server (same machine) may talk to the media server.
sed -i -E "s|^\s*#?\s*ws_ip = .*|\tws_ip = \"127.0.0.1\"|" "$CONF/streamhub.transport.websockets.jcfg"
sed -i -E "s|^\s*#?\s*ip = .*|\tip = \"127.0.0.1\"|" "$CONF/streamhub.transport.http.jcfg"
sed -i -E "s|^\s*#?\s*admin_key = .*|\tadmin_key = \"$MEDIA_ADMIN_KEY\"|" "$CONF/streamhub.plugin.videoroom.jcfg"

chgrp -R dmeet "$CONF"
chmod 640 "$CONF"/*.jcfg

cat > /etc/systemd/system/dmeet-media.service <<EOF
[Unit]
Description=DMeet StreamHub (media server)
After=network-online.target
Wants=network-online.target

[Service]
# Not root: a bug in the media server can't take over the machine.
User=dmeet
Group=dmeet
ExecStart=$STREAMHUB/bin/dmeet-streamhub --configs-folder=$CONF
Restart=always
RestartSec=2
LimitNOFILE=65536
$HARDENING
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF

# ------------------------------------------------------------------ TURN
step "Configuring TURN"
cat > /etc/turnserver.conf <<EOF
listening-port=3478
listening-ip=$PRIVATE_IP
relay-ip=$PRIVATE_IP
external-ip=$PUBLIC_IP/$PRIVATE_IP
min-port=$TURN_MIN
max-port=$TURN_MAX
realm=$DOMAIN
fingerprint
# Short-lived credentials: the DMeet server gives each participant a username "<expiry>:<id>" and an
# HMAC of it made with this secret. They stop working after TURN_TTL_SEC; there is no fixed password.
use-auth-secret
static-auth-secret=$TURN_SECRET
no-cli
no-tlsv1
no-tlsv1_1
no-multicast-peers
# Relay only to the public internet and to this machine's media server.
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
allowed-peer-ip=$PRIVATE_IP
log-file=syslog
EOF
[ -f /etc/default/coturn ] && sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn

# ------------------------------------------------------------------ data services
step "Installing PostgreSQL and Valkey"
find "$APP/setup" -name '*.sh' -exec sed -i 's/$//' {} +
DB_PASSWORD="$DB_PASSWORD" bash "$APP/setup/install-data.sh"
systemctl enable postgresql >/dev/null 2>&1 || true
systemctl enable valkey-server >/dev/null 2>&1 || systemctl enable redis-server >/dev/null 2>&1 || true

# ------------------------------------------------------------------ app build
step "Building DMeet"
id dmeet >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin dmeet
build_all "$APP"
chown -R dmeet:dmeet "$APP"

# STUN for everyone; TURN credentials are made per participant by the DMeet server (TURN_SECRET).
ICE_SERVERS="[{\"urls\":\"stun:$PUBLIC_IP:3478\"}]"
TURN_URLS="[\"turn:$PUBLIC_IP:3478?transport=udp\",\"turn:$PUBLIC_IP:3478?transport=tcp\"]"
cat > "$ETC/dmeet.env" <<EOF
NODE_ENV=production
PORT=4000
MEDIA_SERVER_URL=ws://127.0.0.1:8188
MEDIA_ADMIN_KEY=$MEDIA_ADMIN_KEY
ICE_SERVERS=$ICE_SERVERS
TURN_URLS=$TURN_URLS
TURN_SECRET=$TURN_SECRET
LOG_LEVEL=info
DATABASE_URL=postgres://dmeet:$DB_PASSWORD@127.0.0.1:5432/dmeet
VALKEY_URL=redis://127.0.0.1:6379
AUTH_JWT_SECRET=$AUTH_JWT_SECRET
JOIN_TICKET_SECRET=$JOIN_TICKET_SECRET
DATA_ENCRYPTION_KEY=$DATA_ENCRYPTION_KEY
PUBLIC_WEB_URL=https://$DOMAIN
API_PORT=4100
REGISTRATION_MODE=invite
EOF
chmod 640 "$ETC/dmeet.env"
chgrp dmeet "$ETC/dmeet.env"
chmod 750 "$ETC"
chgrp dmeet "$ETC"

# The mailbox DMeet sends email from. Made once, then yours to edit: it is never overwritten. Only root
# can read it, and only the worker gets it (systemd loads it as root). Email is off while SMTP_USER and
# SMTP_PASSWORD are empty. See deploy/README.md, "Email".
if [ ! -f "$ETC/mail.env" ]; then
  (umask 077 && cat > "$ETC/mail.env" <<'EOF'
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=
MAIL_FROM_NAME=DMeet
MAIL_REPLY_TO=
MAIL_DAILY_LIMIT=400
EOF
  )
fi
chown root:root "$ETC/mail.env"
chmod 600 "$ETC/mail.env"

# Sends one test email with those settings: sudo dmeet-mail-test you@example.com [ar]
cat > /usr/local/sbin/dmeet-mail-test <<EOF
#!/usr/bin/env bash
set -euo pipefail
[ "\$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
exec systemd-run --quiet --pipe --wait --collect --uid=dmeet \\
  -p EnvironmentFile=$ETC/dmeet.env -p EnvironmentFile=-$ETC/mail.env \\
  -p WorkingDirectory=$APP/services/worker /usr/bin/node dist/mail-test.js "\$@"
EOF
chmod 755 /usr/local/sbin/dmeet-mail-test

cat > /etc/systemd/system/dmeet-server.service <<EOF
[Unit]
Description=DMeet server
After=dmeet-media.service
Requires=dmeet-media.service

[Service]
User=dmeet
WorkingDirectory=$APP/middleware
EnvironmentFile=$ETC/dmeet.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=2
$HARDENING
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
EOF

step "Database migrations"
migrate_db "$APP"

for unit in api worker; do
MAIL_ENV=
[ "$unit" = worker ] && MAIL_ENV="EnvironmentFile=-$ETC/mail.env"
cat > /etc/systemd/system/dmeet-$unit.service <<EOF
[Unit]
Description=DMeet $unit
After=network.target postgresql.service
Wants=postgresql.service

[Service]
User=dmeet
WorkingDirectory=$APP/services/$unit
EnvironmentFile=$ETC/dmeet.env
$MAIL_ENV
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=2
$HARDENING
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
EOF
done

# ------------------------------------------------------------------ backups
step "Daily database backups"
install -d -m 700 /var/backups/dmeet
cat > /usr/local/sbin/dmeet-backup <<'EOF'
#!/usr/bin/env bash
# Daily PostgreSQL backup (custom format; restore with pg_restore). Keeps 7 days in /var/backups/dmeet.
# Off-machine copy: put BACKUP_BUCKET=gs://<bucket>/<folder> in /etc/dmeet/backup.env (needs gcloud and
# a VM service account that can write to the bucket). See deploy/README.md, "Backups".
set -euo pipefail
DIR=/var/backups/dmeet
FILE="$DIR/dmeet-$(date -u +%Y%m%d-%H%M).dump"
runuser -u postgres -- pg_dump -Fc dmeet > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"
find "$DIR" -name 'dmeet-*.dump' -mtime +7 -delete
# shellcheck disable=SC1091
[ -f /etc/dmeet/backup.env ] && . /etc/dmeet/backup.env
if [ -n "${BACKUP_BUCKET:-}" ]; then
  gcloud storage cp --quiet "$FILE" "$BACKUP_BUCKET/"
fi
echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"
EOF
chmod 700 /usr/local/sbin/dmeet-backup
cat > /etc/systemd/system/dmeet-backup.service <<EOF
[Unit]
Description=DMeet database backup
After=postgresql.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/dmeet-backup
EOF
cat > /etc/systemd/system/dmeet-backup.timer <<EOF
[Unit]
Description=Daily DMeet database backup

[Timer]
OnCalendar=*-*-* 02:30:00
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
EOF

# ------------------------------------------------------------------ HTTPS + web app
step "Configuring Caddy (HTTPS)"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	# Caddy's default encode types include application/wasm (since Caddy 2.8; apt installs the current
	# stable release), so background effects' WebAssembly (14.7 MB)
	# goes out compressed (about 4.2 MB with gzip).
	encode zstd gzip

	# Security headers. The web app loads nothing from other sites: scripts, styles and fonts are
	# served from here (the theme script is a file, not inline), and the only other connection is the
	# DMeet server's WebSocket on this same domain. Background effects need two narrow additions:
	# 'wasm-unsafe-eval' lets the page compile WebAssembly (it doesn't allow JS eval), and worker-src 'self'
	# keeps their worker to files from this site (no blob: workers).
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		Permissions-Policy "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()"
		Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' wss://$DOMAIN; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
		-Server
	}

	# DMeet server: WebSocket + health check
	handle /ws* {
		reverse_proxy 127.0.0.1:4000
	}
	handle /health {
		reverse_proxy 127.0.0.1:4000
	}

	# DMeet API (accounts, companies, meetings, insights)
	handle /api/* {
		reverse_proxy 127.0.0.1:4100
	}

	# Web app (single-page app: unknown paths like /abc-defg-hij serve index.html)
	handle {
		root * $APP/apps/web/dist
		@assets path /assets/*
		header @assets Cache-Control "public, max-age=31536000, immutable"
		try_files {path} /index.html
		file_server
	}
}
EOF

# ------------------------------------------------------------------ firewall (this machine)
step "Opening firewall ports on this machine"
open() { iptables -C INPUT "$@" -j ACCEPT 2>/dev/null || iptables -I INPUT "$@" -j ACCEPT; }
open -p tcp --dport 80
open -p tcp --dport 443
open -p udp --dport 443
open -p udp --dport "${RTP_PORTS/-/:}"
open -p tcp --dport 3478
open -p udp --dport 3478
open -p udp --dport "$TURN_MIN:$TURN_MAX"
netfilter-persistent save

# ------------------------------------------------------------------ start
step "Starting services"
systemctl daemon-reload
systemctl enable --now dmeet-media
systemctl restart dmeet-media
systemctl enable --now coturn && systemctl restart coturn
systemctl enable --now dmeet-server && systemctl restart dmeet-server
systemctl enable --now dmeet-api dmeet-worker && systemctl restart dmeet-api dmeet-worker
systemctl reload caddy || systemctl restart caddy
systemctl enable --now dmeet-backup.timer
# Remember which version of this script configured the server: update.sh runs it again when it changes.
echo "$INSTALL_VERSION" > "$ETC/install-version"

healthy=
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:4000/health; then healthy=1; echo; break; fi
  sleep 2
done
[ -n "$healthy" ] || echo "DMeet is not healthy yet: journalctl -u dmeet-server -n 50   |   journalctl -u dmeet-media -n 50"
cat <<EOF

============================================================
 DMeet is installed:  https://$DOMAIN
 (HTTPS certificate is fetched on first visit; DNS must point to $PUBLIC_IP)

 The cloud firewall must allow these (Google Cloud: VPC network > Firewall, see deploy/README.md step 3):
   TCP 80, 443        web app
   UDP $RTP_PORTS     media
   TCP+UDP 3478       TURN
   UDP $TURN_MIN-$TURN_MAX   TURN relay

 Logs:   journalctl -u dmeet-server -f   |   journalctl -u dmeet-api -f   |   journalctl -u dmeet-worker -f   |   journalctl -u dmeet-media -f
 Update from your laptop:  npm run deploy   (domain: apps/web/.env.production)
============================================================
EOF
