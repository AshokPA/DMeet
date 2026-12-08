#!/usr/bin/env bash
# Builds and installs DMeet StreamHub, the DMeet media server. Used by WSL (setup/build-streamhub.sh)
# and by the cloud install (deploy/install.sh), so both run the same code.
#
# Run as root. Settings (environment):
#   SRC_DIR          source folder        (default /opt/src/dmeet-streamhub)
#   PREFIX           install folder       (default /opt/dmeet-streamhub)
#   EXTRA_CONFIGURE  extra ./configure flags
#
# Result: $PREFIX/bin/dmeet-streamhub, configs in $PREFIX/etc/streamhub (written only if missing).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
SRC_DIR=${SRC_DIR:-/opt/src/dmeet-streamhub}
PREFIX=${PREFIX:-/opt/dmeet-streamhub}
EXTRA_CONFIGURE=${EXTRA_CONFIGURE:-}

# The open-source WebRTC server StreamHub is built from (GPLv3, see README.md), pinned to a tested commit.
UPSTREAM_REPO=https://github.com/meetecho/janus-gateway.git
UPSTREAM_REF=a9d0b9ecd1aeccd6c2c5dbbfba551155b1093030

echo "==> StreamHub: source"
mkdir -p "$(dirname "$SRC_DIR")"
git config --global --get-all safe.directory | grep -qx "$SRC_DIR" || git config --global --add safe.directory "$SRC_DIR"
if [ -d "$SRC_DIR/.git" ]; then
  cd "$SRC_DIR"
  if [ "$(git rev-parse HEAD)" != "$UPSTREAM_REF" ]; then
    echo "Switching source to the pinned commit"
    git fetch -q --depth 1 origin "$UPSTREAM_REF"
    git checkout -q -f FETCH_HEAD
    git clean -fdqx
  fi
else
  rm -rf "$SRC_DIR"
  mkdir -p "$SRC_DIR" && cd "$SRC_DIR"
  git init -q
  git remote add origin "$UPSTREAM_REPO"
  git fetch -q --depth 1 origin "$UPSTREAM_REF"
  git checkout -q FETCH_HEAD
fi

# A tree being branded for the first time may hold build output with the old names: clean it.
[ -f .streamhub-branded ] || git clean -fdqX
bash "$HERE/brand.sh" "$SRC_DIR"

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
