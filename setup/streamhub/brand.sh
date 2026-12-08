#!/usr/bin/env bash
# Turns the upstream open-source WebRTC server source (see README.md) into DMeet StreamHub.
#
# Renames everything that can be seen from outside the source code:
#   - browser-visible: SDP stream ids and CNAME, RTCP CNAME, DTLS certificate name, SDP session name,
#     data channel label
#   - wire protocol (DMeet server <-> StreamHub): message type key, WebSocket subprotocols, plugin/transport ids
#   - files: config file names, install folders, plugin library names, product name, banner and log text
# Leaves alone what only the source code sees (C file names, function names) and the copyright and
# license notices, which the GPLv3 requires us to keep.
#
# Usage: bash brand.sh <source dir>     Safe to run again: it does nothing on a tree that's already done.
set -euo pipefail

D=${1:?Usage: brand.sh <source dir>}
cd "$D"
MARK=.streamhub-branded
if [ -f "$MARK" ]; then echo "StreamHub: source already branded."; exit 0; fi
echo "StreamHub: branding $D"

# ---------------------------------------------------------------- C sources
find src -type f \( -name '*.c' -o -name '*.h' \) -print0 | xargs -0 perl -pi -e '
  # Browser-visible (specific rules first)
  s/"janus", 5\)/"dmeet", 5)/g;                                       # RTCP SDES CNAME (same length)
  s/"janus janus%s"/"dmeet dmeet%s"/g;                                # SDP a=msid stream and track ids
  s/cname:janus/cname:dmeet/g;                                         # SDP a=ssrc cname
  s/\(const unsigned char\*\)"Janus"/(const unsigned char*)"DMeet"/g; # DTLS certificate O and CN
  s/"JanusDataChannel"/"DMeetDataChannel"/g;                           # default data channel label
  s/"VideoRoom %s"/"DMeet %s"/g;                                       # SDP s= session name
  # Product name and banner
  s/"Janus WebRTC Server"/"DMeet StreamHub"/g;
  s/"MyJanusInstance"/"DMeetStreamHub"/g;
  s/Starting Meetecho Janus \(WebRTC Server\)/Starting DMeet StreamHub/g;
  s/"JANUS ([^"]*)"/"StreamHub $1"/g;                                  # plugin display names (logs, info API)
  s/"janus\.(j?cfg)"/"streamhub.$1"/g;
  s/"janus([ -])/"streamhub$1/g;                                       # thread names, recording file names
  # Config file of the core
  s{/janus\.jcfg}{/streamhub.jcfg}g;
  s{/janus\.cfg}{/streamhub.cfg}g;
  # Wire protocol
  s/"janus"/"streamhub"/g;                                             # message type key, token realm
  s/"(\w*)janus(\w*)"/"$1streamhub$2"/g;                               # config keys such as to_janus (kept in step with conf/)
  s/"janus-(admin-)?protocol"/"streamhub-$1protocol"/g;                # WebSocket subprotocols
  s/"janus\.(plugin|transport|eventhandler|logger)\./"streamhub.$1./g; # package ids (also name the config files)
  s{"/janus"}{"/streamhub"}g;                                          # REST base path
  # Remaining product name inside string literals (log and help text)
  1 while s/("[^"\n]*?)\bJanus\b/$1StreamHub/;
'

# ---------------------------------------------------------------- build files
perl -pi -e '
  s/^AC_INIT\(\[Janus WebRTC Server\],\[([^\]]*)\].*$/AC_INIT([DMeet StreamHub],[$1],[],[dmeet-streamhub],[])/;
  s/janus-gateway\.pc/dmeet-streamhub.pc/g;
  s{conf/janus\.}{conf/streamhub.}g;
' configure.ac
find . -name Makefile.am -not -path './node_modules/*' -print0 | xargs -0 perl -pi -e '
  s{\$\((sysconfdir|libdir|datadir|includedir)\)/janus\b}{\$($1)/streamhub}g;   # install folders
  s/libjanus_/libstreamhub_/g;                                                  # plugin library names
  s{conf/janus\.}{conf/streamhub.}g;                                            # config samples
  s/janus-gateway\.pc/dmeet-streamhub.pc/g;
'
[ -f janus-gateway.pc.in ] && mv janus-gateway.pc.in dmeet-streamhub.pc.in

# ---------------------------------------------------------------- config samples
for f in conf/janus.*; do
  [ -e "$f" ] || continue
  mv "$f" "conf/streamhub.${f#conf/janus.}"
done
perl -pi -e '
  s{https?://\S*janus\S*}{(upstream docs)}g;                           # links to the upstream docs
  s/libjanus_/libstreamhub_/g;
  s{"/janus"}{"/streamhub"}g;
  s/MyJanusInstance/DMeetStreamHub/g;
  s/janus/streamhub/g;                                                 # janus.log, [janus], default secrets, to_janus keys...
  s/\bJanus\b/StreamHub/g;
' conf/streamhub.*

# ---------------------------------------------------------------- verify
fail=0
check_gone() { if grep -rqE "$1" $2 2>/dev/null; then echo "StreamHub: still found /$1/ in $2:"; grep -rnE "$1" $2 | head -5; fail=1; fi; }
check_there() { if ! grep -rqE "$1" $2 2>/dev/null; then echo "StreamHub: expected /$1/ in $2, not found"; fail=1; fi; }
check_gone '"janus"' "src --include=*.c"
check_gone 'cname:janus|"janus janus|"janus-(admin-)?protocol"|"janus\.(plugin|transport|eventhandler|logger)\.' "src --include=*.c --include=*.h"
check_gone '"Janus"|JanusDataChannel|"VideoRoom %s"|"JANUS |"janus[ -]|"\w*janus\w*"' "src --include=*.c"
check_gone '[Jj]anus' "conf/streamhub.*"
check_gone 'libjanus_|\)/janus\b|conf/janus\.' "Makefile.am src/Makefile.am configure.ac"
check_gone 'Janus WebRTC Server' "configure.ac"
check_there '"streamhub-protocol"' "src/transports"
check_there '"streamhub\.plugin\.videoroom"' "src/plugins"
check_there '/streamhub\.jcfg' "src/janus.c"
check_there 'cname:dmeet' "src/sdp.c"
[ -e conf/streamhub.jcfg.sample.in ] || { echo "StreamHub: conf/streamhub.jcfg.sample.in missing"; fail=1; }
[ "$fail" = 0 ] || { echo "StreamHub: branding check FAILED (the upstream source changed?). Nothing was built."; exit 1; }

touch "$MARK"
echo "StreamHub: branding done."
