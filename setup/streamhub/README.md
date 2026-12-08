# DMeet StreamHub: the media server

StreamHub carries the audio and video of every DMeet meeting. It runs as a media router (SFU) in front of the browsers, and only the DMeet server talks to it.

| | |
|---|---|
| Binary | `/opt/dmeet-streamhub/bin/dmeet-streamhub` |
| Config | `/opt/dmeet-streamhub/etc/streamhub/*.jcfg` (`streamhub.jcfg`, `streamhub.plugin.videoroom.jcfg`, `streamhub.transport.websockets.jcfg`…) |
| Plugins | `/opt/dmeet-streamhub/lib/streamhub/{plugins,transports,events}/libstreamhub_*.so` |
| Ports | WebSocket `8188` (protocol `streamhub-protocol`, used by the DMeet server); REST `8088` at `/streamhub`; media over UDP |
| Source | `streamhub/` in this repo: the only copy. Change StreamHub there, then rebuild. |
| Build folder (WSL) | `/home/ashok/src/dmeet-streamhub`: a copy that keeps build output between builds |
| Build folder (cloud VM) | `/opt/src/dmeet-streamhub` |

## Where it comes from

StreamHub is built from an open-source WebRTC server licensed under the **GNU GPL v3**. The renamed source lives in `streamhub/` at the root of this repo, and `build.sh` builds that copy on every machine (WSL and the cloud VM), so all of them run the same code.

The upstream repository and the commit `streamhub/` was taken from are set in `build.sh` (`UPSTREAM_REPO` and `UPSTREAM_REF`). To take a newer upstream version, set `UPSTREAM_REF` and run `STREAMHUB_SOURCE=upstream SRC_DIR=/tmp/streamhub-new bash setup/streamhub/build.sh --source-only`. It downloads that version and applies `brand.sh`. Review the result, copy it over `streamhub/`, then re-apply any DMeet changes and commit. The upstream authors' copyright notices, credits and license stay in the source tree, in the file headers and `COPYING`.

Only `build.sh` and `brand.sh` name the upstream project. `build.sh` needs the name to download the source, and `brand.sh` has to name what it renames.

## What `brand.sh` renames

| Seen by | Before → after |
|---|---|
| **Browsers** (SDP, RTCP, DTLS) | SDP stream ids and `cname` → `dmeet`; RTCP CNAME → `dmeet`; DTLS certificate O/CN → `DMeet`; SDP session name → `DMeet <room>`; data channel label → `DMeetDataChannel` |
| **The DMeet server** (wire protocol) | Message type key → `streamhub`; WebSocket subprotocols → `streamhub-protocol` and `streamhub-admin-protocol`; plugin ids → `streamhub.plugin.*` (the DMeet server uses `streamhub.plugin.videoroom`); REST path → `/streamhub` |
| **Us** (server files and logs) | Product name → `DMeet StreamHub`; binaries → `dmeet-streamhub*`; folders → `etc/streamhub`, `lib/streamhub`…; plugin files → `libstreamhub_*.so`; config files → `streamhub.*.jcfg`; plugin display names, thread names, banner and log text |

The matching strings on the DMeet side are in `middleware/src/media/wire.ts`.

## What stays, and why

- **C source file names and identifiers** (the core and plugin `.c` files, functions and constants keep their upstream prefix). They're only visible in the source code, and in compiled-in file paths in some debug logs. Renaming thousands of them would make it impossible to take upstream security fixes.
- **Copyright headers, author credits, `COPYING` and the license.** The GPLv3 requires us to keep them. The author credits are only visible through StreamHub's local info API.
- **Docs, demo pages and the JavaScript client library in the source tree.** They're never installed or served. The build deletes the demo pages and JS library from the install folder.

## License obligations (GPLv3)

- **Running StreamHub on our own servers** (the hosted DMeet product) is fine, with no obligation to publish our changes. GPLv3 isn't AGPL, so network use isn't distribution.
- **Giving StreamHub to anyone else** (an on-premise package for a customer, or shipping the binary) means we must also offer them its complete source, including `brand.sh`'s changes, under GPLv3.
- **Keep the copyright and license notices.** Don't present StreamHub as written from scratch in contracts or due-diligence answers. For a closed-source license, the upstream authors sell commercial licensing.
- The DMeet SDK, server and apps don't contain StreamHub code. They talk to it over a network protocol, so their own licenses are unaffected.

## Build, start, update

```powershell
# Build (WSL). Existing configs in /opt/dmeet-streamhub/etc/streamhub are kept.
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/build-streamhub.sh
# Start
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh
```

The cloud VM builds it through `deploy/install.sh`, which runs the same `build.sh`. Rebuild it there with `FORCE_STREAMHUB_BUILD=1`.

**Taking a newer upstream version:**
1. Change `UPSTREAM_REF` in `build.sh` to the new commit.
2. Run the build. `build.sh` checks out that commit, `brand.sh` renames it, and its checks fail loudly if upstream changed something it renames.
3. Run `npm run test:web` and `npm run test:e2e`.

**Changing StreamHub's C code:** edit it in `/home/ashok/src/dmeet-streamhub`, then rebuild. The VideoRoom logic is the `*_videoroom.c` file in `src/plugins/`. Changes that should reach the cloud VM must go into a script here, because the VM builds from upstream plus `brand.sh`.