# Shared by install.sh and update.sh (sourced, not run).

# Bump this whenever install.sh changes how the server is configured (systemd units, TURN, Caddy,
# dmeet.env, backups). update.sh then runs the full install.sh again instead of only restarting.
# 2: short-lived TURN credentials, security headers, hardened services, daily backups.
# 3: the CSP allows WebAssembly ('wasm-unsafe-eval') and same-origin workers, for background effects.
# 4: /etc/dmeet/mail.env for the worker (the mailbox to send email from), and dmeet-mail-test.
INSTALL_VERSION=4

# Sets DOMAIN from apps/web/.env.production (VITE_DMEET_SERVER_URL=wss://<domain>/ws),
# so the web app, HTTPS and TURN always use the same domain. A DOMAIN passed in must match.
read_domain() {
  local file="$1/apps/web/.env.production" host
  [ -f "$file" ] || { echo "Missing $file. Create it with: VITE_DMEET_SERVER_URL=wss://<your-domain>/ws"; exit 1; }
  host=$(tr -d '\r' < "$file" | sed -n 's|^[[:space:]]*VITE_DMEET_SERVER_URL[[:space:]]*=[[:space:]]*wss://\([^/:[:space:]]*\).*|\1|p' | head -1)
  [ -n "$host" ] || { echo "VITE_DMEET_SERVER_URL in $file must look like wss://<your-domain>/ws"; exit 1; }
  if [ -n "${DOMAIN:-}" ] && [ "$DOMAIN" != "$host" ]; then
    echo "DOMAIN=$DOMAIN doesn't match $host in apps/web/.env.production. Change the file, not the command."
    exit 1
  fi
  DOMAIN=$host
}

# Builds everything. The web app is built in production mode, so it reads apps/web/.env.production.
build_all() {
  cd "$1"
  npm ci --no-audit --no-fund
  npm run build -w @dmeet/core
  npm run build -w @dmeet/react
  npm run build -w dmeet-middleware
  npm run build -w @dmeet/api
  npm run build -w @dmeet/worker
  env -u VITE_DMEET_SERVER_URL npm run build -w @dmeet/web
}

# Apply database migrations (DATABASE_URL from /etc/dmeet/dmeet.env).
migrate_db() {
  local app=$1 url
  url=$(grep '^DATABASE_URL=' /etc/dmeet/dmeet.env | cut -d= -f2-)
  (cd "$app" && DATABASE_URL="$url" npm run migrate -w @dmeet/db)
}
