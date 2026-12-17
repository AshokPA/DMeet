# How to start StreamHub, the DMeet server and the DMeet web app locally

You run these, each in its own terminal:

1. **PostgreSQL and Valkey**, inside WSL Ubuntu (`setup/start-data.sh`).
2. **DMeet StreamHub**, the media server, inside WSL Ubuntu.
3. **The DMeet server**, in `middleware/`.
4. **The DMeet API and worker** (`npm run dev:api`, `npm run dev:worker`): accounts, the portal, every meeting and Insights.
5. **The DMeet web app**, in `apps/web/` (Vite dev server).

Start them in that order, then open http://localhost:5173/. Every meeting is made in the DMeet API, so meetings need steps 1 and 4 too: the DMeet server refuses a code the API doesn't know ("No such meeting"), and joins it can't check while Valkey is down.

## 0. One-time setup: install and build

From the repo root:

```powershell
cd C:\Users\Ashok\Docs\DMeet
npm install
npm run build
```

The React web app uses the package sources directly, so SDK changes reload by themselves. The reference app (`frontend/`) serves the built SDK, so it needs `npm run build -w @dmeet/core` after SDK changes.

**First time on a new machine:** build StreamHub, which takes 5 to 15 minutes:

```powershell
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/build-streamhub.sh
```

**First time: the data services** (PostgreSQL 18 and Valkey in WSL), then the database tables:

```powershell
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/install-data.sh
npm run db:migrate
```

After a reboot, start them again with `wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-data.sh`.

Accounts are made only from invitation links, so on a fresh database make the first DMeet staff account from the command line: `$env:DMEET_ACCOUNT_PASSWORD='<password>'; npm run create-account -w @dmeet/api -- you@example.com --name "Your Name" --staff` (without the variable it reads the password from the input). Sign in with it, open **Platform** and create a company with its Super admin's email; open the link it shows to accept. To make an existing account staff: `npm run grant-admin -w @dmeet/api -- you@example.com` (sign out and in again).

`REGISTRATION_MODE` on the API: `invite` (default) or `open`, which also lets anyone make an account with just a personal workspace (companies are still made by staff).

If a company has lost its Super admin (its Company page shows a "no Super admin" banner), put a member back in the seat: `npm run set-company-owner -w @dmeet/api -- <company-slug> person@example.com --reason "why"`. The person must already be in the company; they become an active Admin with the seat, and the audit log records it with the reason.

### Email on a laptop

Without any setup, emails aren't sent: the worker prints each one's address and link in its terminal, so you can open a reset or invitation link from there. This happens only on a developer machine.

To see the real emails, run `npm run dev:mail` (a mail server on localhost:1025 that prints what it gets and delivers nothing), put this in `services/worker/.env.local`, and start the worker again:

```
SMTP_HOST=localhost
SMTP_PORT=1025
MAIL_FROM=dmeet@example.test
```

To send through a real mailbox instead, use the settings from [deploy/README.md](../deploy/README.md#email) in the same file, then `npm run mail-test -w @dmeet/worker -- <your address>`. Git ignores `.env.local`, and the deploy leaves it out. Never put the password anywhere else.

If someone can't get a reset email, make a link by hand: `npm run reset-link -w @dmeet/api -- person@example.com` (works once, for an hour, and is recorded in the audit log).

## Overview

| Part | Runs in | Port | Location |
|---|---|---|---|
| DMeet StreamHub (C) | WSL Ubuntu 24.04 | 8188 (WebSocket, used by the DMeet server), 8088 (REST at `/streamhub`, for backend and admin use) | Installed in `/opt/dmeet-streamhub`; source in `/home/ashok/src/dmeet-streamhub`; build scripts in `setup/streamhub` |
| DMeet server (Node.js + TypeScript) | Windows | 4000 (WebSocket, protocol `dmeet.v1`) | `middleware` |
| DMeet web app (React) | Windows (Vite) | 5173 | `apps/web` (server URL from `apps/web/.env.development`) |
| Reference app (plain JavaScript) | Windows (Node.js) | 3000 | `frontend` |
| DMeet API (Fastify) | Windows | 4100 (REST under `/api/v1`; the web app reaches it through Vite's `/api` proxy) | `services/api` |
| DMeet worker | Windows | — | `services/worker` |
| PostgreSQL 18, Valkey | WSL Ubuntu | 5432, 6379 | `setup/install-data.sh` |

```
Web app + @dmeet/core ──WebSocket :4000 (dmeet.v1)──► DMeet server ──WebSocket :8188──► StreamHub
          ▲                                                                                  │
          └──────────────────────── video/audio (WebRTC, UDP) ───────────────────────────────┘
```

The app never talks to StreamHub directly. It uses DMeet's own protocol: join, publish, mute, chat, kick and so on. The DMeet server owns the meetings, roles and the waiting room, and drives StreamHub on the app's behalf. Video and audio still flow directly between the browser and StreamHub.

## 1. Start StreamHub

Open a PowerShell terminal and run:

```powershell
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh
```

Leave this terminal open: StreamHub runs in the foreground and prints its log here. It's ready when the log lists the loaded plugins, including `StreamHub VideoRoom plugin`, and the HTTP and WebSocket transports.

To check it, run this in a second PowerShell terminal:

```powershell
Invoke-RestMethod http://localhost:8088/streamhub/info | Select-Object name, version_string
```

The reply should show `DMeet StreamHub` and the version.

## 2. Start the DMeet server

In a new PowerShell terminal, run:

```powershell
cd C:\Users\Ashok\Docs\DMeet
npm run dev:middleware
```

It logs that it's listening on port 4000 and connected to the media server. It restarts by itself when you edit files in `middleware/src`, and any open meeting then reconnects. Leave this terminal open: it logs joins, leaves and host actions.

If StreamHub isn't up yet, the server keeps retrying. If StreamHub restarts, the server ends all meetings and the apps rejoin.

To check it, run `Invoke-RestMethod http://localhost:4000/health`. It returns `status: ok`, whether the media server is connected (`mediaServer`), and the number of clients and meetings.

**Options:** set these as environment variables before starting it, for example `$env:LOG_LEVEL="debug"`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4000` | Port the server listens on |
| `MEDIA_SERVER_URL` | `ws://localhost:8188` | StreamHub WebSocket address |
| `MEDIA_ADMIN_KEY` | none | Set this if you set `admin_key` in `streamhub.plugin.videoroom.jcfg` |
| `ICE_SERVERS` | Google STUN | A JSON array of STUN/TURN servers to hand to apps |
| `RESUME_GRACE_MS` | `30000` | How long a dropped participant's seat is kept |
| `EMPTY_MEETING_TTL_MS` | `60000` | How long an empty meeting is kept before it's closed |
| `PUBLISHER_BITRATE` | `1024000` | Maximum video bitrate per sender, in bits per second |
| `LOG_LEVEL` | `info` | `debug` also logs protocol traffic |

**Production run:** `npm run build`, then `npm start -w dmeet-middleware` (set `NODE_ENV=production` for JSON logs).

## 3. Start the web app

In another PowerShell terminal, run:

```powershell
cd C:\Users\Ashok\Docs\DMeet
npm run dev:web
```

It prints `Local: http://localhost:5173/`. Leave this terminal open too.

The reference app is optional: `node C:\Users\Ashok\Docs\DMeet\frontend\serve.js` serves it on http://localhost:3000/. It joins `?m=<code>`, with an optional join ticket in `&t=<ticket>`; make the meeting in the web app first (or with `tests/e2e/lib/api.mjs`).

## 4. Test a call

1. Open http://localhost:5173/, sign in (or create an account), and choose **New meeting**, then **Start an instant meeting**.
2. Allow camera and microphone access, and join. You are the host.
3. Open the same meeting link in a private window and join as a guest with a different name.
4. Each window should show both people.
5. Try the controls: mute, camera, screen share, raise hand, reactions and chat.
6. As the host, open **People** to mute, remove or promote someone, lock the meeting, turn on the waiting room, or **End for all**.

Add `?debug=true` to a meeting link to log SDK activity in the browser console and expose `window.meeting`.

Use `localhost`, not `127.0.0.1` or an IP address. Browsers only allow the camera and microphone on `localhost` or over https.

## Stop and restart

- **To stop:** press `Ctrl+C` in each terminal.
- **To restart:** run steps 1 to 3 again.
- **If StreamHub doesn't stop cleanly:** run `wsl -d Ubuntu -u root -- pkill -f dmeet-streamhub`.

## Rebuild after changing StreamHub's C code

The source is at `\\wsl$\Ubuntu\home\ashok\src\dmeet-streamhub`, which you can open in VS Code. The VideoRoom logic is the `*_videoroom.c` file in `src/plugins/`. StreamHub's internal C file names are kept from its upstream source, so upstream fixes can still be taken. See `setup/streamhub/README.md`.

After you edit it, stop StreamHub, rebuild, and start it again:

```powershell
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/build-streamhub.sh
```

The build keeps your config files in `/opt/dmeet-streamhub/etc/streamhub/`. It only writes configs that are missing.

## Troubleshooting

| Problem | Fix |
|---|---|
| The page says it can't connect to the server | The DMeet server isn't running: start step 2 and check `http://localhost:4000/health`. |
| `/health` returns 503 (`status: degraded`, `mediaServer: false`) | StreamHub isn't running. Start step 1 and check it with the `Invoke-RestMethod` command above. |
| The page connects but no video appears | UDP between Windows and WSL is blocked. Create `C:\Users\Ashok\.wslconfig` containing `[wsl2]` and `networkingMode=mirrored` on separate lines, run `wsl --shutdown`, then start StreamHub again. |
| Camera or microphone is blocked | Open the page via `localhost`, and allow access in the browser's site settings. |
| `EADDRINUSE` when starting the reference app | Another app is using port 3000. Run `$env:PORT=3001; node C:\Users\Ashok\Docs\DMeet\frontend\serve.js` and open the page on port 3001. |
| You need more detail from StreamHub | Start it with a higher log level: `wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh -d 5` |
