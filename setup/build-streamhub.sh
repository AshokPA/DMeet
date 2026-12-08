#!/usr/bin/env bash
# Builds DMeet StreamHub (the media server) inside WSL Ubuntu.
# Run as root:  wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/build-streamhub.sh
# Source: /home/ashok/src/dmeet-streamhub. Installed to: /opt/dmeet-streamhub.
# Existing configs in /opt/dmeet-streamhub/etc/streamhub are kept.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
find "$HERE" -name '*.sh' -exec sed -i 's/\r$//' {} +

export SRC_DIR=/home/ashok/src/dmeet-streamhub
export PREFIX=/opt/dmeet-streamhub
export EXTRA_CONFIGURE="--enable-post-processing"
bash "$HERE/streamhub/build.sh"
chown -R ashok:ashok "$SRC_DIR"
