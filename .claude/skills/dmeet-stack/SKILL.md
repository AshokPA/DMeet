---
name: dmeet-stack
description: Start, check, rebuild and test the local DMeet stack (media server in WSL, DMeet server on :4000, React web app on :5173, reference app on :3000, e2e browser tests). Use when asked to run, start, restart, or test DMeet, to check that a change works end to end, or when a meeting in the web app doesn't connect or shows no video.
---

# DMeet stack: start, check, test

The stack is a few long-running processes. Start each one in the background, in this order, and only if it isn't already up.

## 1. Check what's already running

```bash
curl -s localhost:4000/health   # {"status":"ok","mediaServer":true,...} → DMeet server and media server are both up
curl -s -o /dev/null -w "%{http_code}\n" localhost:5173/   # 200 → React web app (apps/web) is up
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/   # 200 → reference app (frontend/) is up
wsl -d Ubuntu -u root -- pgrep -f dmeet-streamhub   # prints a pid → StreamHub (media server) is up
curl -s localhost:4100/api/v1/health   # {"status":"ok","database":true,"valkey":true} → DMeet API, PostgreSQL and Valkey are up
```

If `/health` returns 503 with `mediaServer:false`, the DMeet server is up but the media server isn't.

## 2. Start what's missing (each as a background task)

| Process | Command | Ready when |
|---|---|---|
| StreamHub (media server) | `wsl -d Ubuntu -u root -- bash -c "sed -i 's/\r$//' /mnt/c/Users/Ashok/Docs/DMeet/setup/*.sh"; wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh` | The log shows `Starting DMeet StreamHub`, `StreamHub VideoRoom plugin initialized!` and the WebSocket transport |
| DMeet server | `cd C:\Users\Ashok\Docs\DMeet\middleware; npm run dev` | The log shows `connected to media server at ws://localhost:8188` |
| React web app | `cd C:\Users\Ashok\Docs\DMeet; npm run dev:web` | `Local: http://localhost:5173/` |
| PostgreSQL + Valkey (WSL) | `wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-data.sh` | `Data services running` |
| DMeet API | `cd C:\Users\Ashok\Docs\DMeet; npm run dev:api` | `/api/v1/health` answers ok |
| DMeet worker | `cd C:\Users\Ashok\Docs\DMeet; npm run dev:worker` | `DMeet worker running` |
| Reference app (only for `test:e2e`) | `node C:\Users\Ashok\Docs\DMeet\frontend\serve.js` | `Frontend: http://localhost:3000/` |

Before starting or restarting anything, check `/health`: if `clients` is more than 0, the user may be in a meeting. Don't restart the DMeet server or the media server under them without asking.

- **SDK changes** (`packages/core/src`): the React app uses the package sources through Vite aliases, so it hot-reloads. The reference app needs `npm run build -w @dmeet/core`, because it serves `packages/core/dist`.
- **Server changes:** `tsx watch` reloads the server itself. Stop it before deleting or moving files under `middleware/src`.
- **C changes to StreamHub:** edit `/home/ashok/src/dmeet-streamhub`, stop StreamHub, run `wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/build-streamhub.sh`, then start it again. Existing configs in `/opt/dmeet-streamhub/etc/streamhub` are kept. New browser-visible or wire-visible names go in `setup/streamhub/brand.sh` (see its README).

## 3. Verify

Every browser test makes its meetings through the DMeet API (`tests/e2e/lib/api.mjs`: it signs in the dev account `e2e@dmeet.test`, making it with the `create-account` script on a fresh database (accounts otherwise need an invitation), and turns its waiting room off). So `test:pair`, `test:web` and `test:e2e` need the API, PostgreSQL and Valkey as well as the DMeet server and the media server. The reference app joins with `?m=<code>&t=<ticket>`. A made-up code is refused as "No such meeting".

Run the checks in this order from the repo root (`C:\Users\Ashok\Docs\DMeet`):

1. `npm run typecheck`: all workspaces must be clean.
2. `npm run test:pair`: a quick media check with two users. Healthy output looks like `A {"local":1280,"remote":[320],...} | B {"local":1280,"remote":[480],...}`.
3. `npm run test:web`: the React app suite, 74 checks, including "Media details carry DMeet names". That check confirms the SDP cname and session name and the DTLS certificate come from StreamHub's branding.
   - It covers the "New meeting" menu (signed out and in, instant with options), the "No such meeting" and "This meeting has ended" pages, joining, the pre-join preview, the host role, video both ways, the mic button, chat and the unread badge, raised hands and reactions, muting from the People panel, the waiting room and admit, screen share, end for all, and no console errors.
   - Screenshots are saved to `tests/e2e/shots/web-*.png` (light and dark, English and Arabic).
4. `npm run test:unit` (SDK signaling, React store, shared helpers, the DMeet server's meeting rules, API and worker; no services needed), `npm run test:prod` (builds the web app and checks it in a browser with the production CSP, in English and Arabic; no services needed) and `npm run test:portal` (about 66 checks: sign-up, roles and pages, invitation, passcode, instant meeting with join tickets, the personal room (start, a guest knocks, a new code), a meeting for later, workspace scoping, an abrupt drop explained in Insights, Arabic). The portal test needs the API and worker too. A "Camera or microphone problem" incident in its screenshot is the headless fake camera, recorded correctly.
5. `npm run test:e2e`: the reference-app suite, about 37 checks. It covers join, roles, mute, chat, hand, reactions, mute all, the waiting room, co-host, screen share, remove, reconnect after a server restart, and end for all. Screenshots are saved to `tests/e2e/shots/`. Look at them for UI changes.

### Reading failures

- **The fake camera stalled.** In the pair test, a `local` value of `2` means headless Chrome's fake camera stalled. The remote side then gets nothing: `0`, or the check fails. In the full suite, a failed video check right after `(fake camera stalled for X …)` has the same cause. This is the test environment, not DMeet: re-run first. To confirm, run `npm run probe -w dmeet-e2e`: it captures in three browsers with no server involved. Any `vw=2` confirms the stall.
- **Real bugs** show up as failures without a stall line, page errors in the `no page errors` checks, or the same failure on every re-run.
- **The reconnect check** touches `middleware/src/config.ts` to make `tsx watch` restart the server. It needs the server running with `npm run dev`, not `npm start`.

## 4. Report

Tell the user what you started, the test score (for example `37/37`), and any failures with their cause. Separate real bugs from fake-camera stalls. Leave the processes running unless the user asks you to stop them.
