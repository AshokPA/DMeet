#!/usr/bin/env bash
# Starts DMeet StreamHub (the media server) in the foreground (Ctrl+C to stop).
# From Windows:  wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh
# Endpoints:  WebSocket ws://localhost:8188 (used by the DMeet server)   REST http://localhost:8088/streamhub
exec /opt/dmeet-streamhub/bin/dmeet-streamhub --configs-folder=/opt/dmeet-streamhub/etc/streamhub "$@"
