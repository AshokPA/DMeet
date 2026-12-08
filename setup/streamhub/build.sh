#!/usr/bin/env bash
# Builds and installs DMeet StreamHub, the DMeet media server. Used by WSL (setup/build-streamhub.sh)
# and by the cloud install (deploy/install.sh), so both run the same code.
#
# The source is the repo's streamhub/ folder: the one place StreamHub's code lives. It is copied to
# SRC_DIR (a Linux folder, so the build is fast and keeps its output between builds) and built there.
#
# Run as root. Settings (environment):
#   SRC_DIR          build folder         (default /opt/src/dmeet-streamhub)
#   PREFIX           install folder       (default /opt/dmeet-streamhub)
#   EXTRA_CONFIGURE  extra ./configure flags
#
# Taking a newer upstream version (rare): set UPSTREAM_REF below, then
#   STREAMHUB_SOURCE=upstream SRC_DIR=/tmp/streamhub-new bash setup/streamhub/build.sh --source-only
# downloads it and applies brand.sh; review the result, copy it over streamhub/ and commit.
#
# Result: $PREFIX/bin/dmeet-streamhub, configs in $PREFIX/etc/streamhub (written only if missing).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO_ROOT=$(cd "$HERE/../.." && pwd)
SRC_DIR=${SRC_DIR:-/opt/src/dmeet-streamhub}
PREFIX=${PREFIX:-/opt/dmeet-streamhub}
EXTRA_CONFIGURE=${EXTRA_CONFIGURE:-}
SOURCE=${STREAMHUB_SOURCE:-repo}

# The open-source WebRTC server StreamHub is built from (GPLv3, see README.md). Used only with
# STREAMHUB_SOURCE=upstream, to take a newer version into streamhub/.
UPSTREAM_REPO=https://github.com/meetecho/janus-gateway.git
UPSTREAM_REF=a9d0b9ecd1aeccd6c2c5dbbfba551155b1093030

echo "==> StreamHub: source ($SOURCE)"
mkdir -p "$SRC_DIR"
if [ "$SOURCE" = upstream ]; then
  git config --global --get-all safe.directory | grep -qx "$SRC_DIR" || git config --global --add safe.directory "$SRC_DIR"
  cd "$SRC_DIR"
  [ -d .git ] || { git init -q; git remote add origin "$UPSTREAM_REPO"; }
  git fetch -q --depth 1 origin "$UPSTREAM_REF"
  git checkout -q -f FETCH_HEAD
  git clean -fdqx
  bash "$HERE/brand.sh" "$SRC_DIR"
  rm -rf .git
  if [ "${1:-}" = --source-only ]; then echo "==> Branded source in $SRC_DIR: copy it over streamhub/ and commit."; exit 0; fi
else
  [ -f "$REPO_ROOT/streamhub/configure.ac" ] || { echo "StreamHub source not found in $REPO_ROOT/streamhub"; exit 1; }
  # Copy without --delete: build output already in SRC_DIR stays, so rebuilds are quick.
  # (cp -a, not rsync: rsync is not installed everywhere.)
  cp -a "$REPO_ROOT/streamhub/." "$SRC_DIR/"
  # Scripts must have Unix line endings even when the repo was checked out on Windows.
  find "$SRC_DIR" -maxdepth 1 -name '*.sh' -exec sed -i 's/\r$//' {} +
  cd "$SRC_DIR"
fi

echo "==> StreamHub: usrsctp (data channels)"
if [ ! -f /usr/lib/libusrsctp.so ] && [ ! -f /usr/local/lib/libusrsctp.so ]; then
  cd "$(dirname "$SRC_DIR")"
  [ -d usrsctp ] || git clone --depth 1 https://github.com/sctplab/usrsctp
  cd usrsctp
  ./bootstrap
  ./configure --prefix=/usr --disable-programs --disable-inet --disable-inet6
  make -j"$(nproc)"
  make install
  ldconfig
fi

echo "==> StreamHub: build (5-15 minutes the first time)"
cd "$SRC_DIR"
sh autogen.sh
# shellcheck disable=SC2086
./configure --prefix="$PREFIX" --program-transform-name='s/^janus/dmeet-streamhub/' --disable-docs $EXTRA_CONFIGURE
make -j"$(nproc)"
make install
[ -f "$PREFIX/etc/streamhub/streamhub.jcfg" ] || make configs
# Browser demo pages and their JavaScript library: never served by DMeet.
rm -rf "$PREFIX/share/streamhub/html" "$PREFIX/share/streamhub/javascript"

"$PREFIX/bin/dmeet-streamhub" --version | head -1
echo "==> StreamHub installed in $PREFIX"
