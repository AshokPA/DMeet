# DMeet

DMeet is becoming a company suite: messaging, calls, meetings and calendar (see [docs/plan.md](docs/plan.md)). Video meetings work today. They have three parts:

- The **`@dmeet/core` SDK**, for building any web or React Native meeting UI.
- The **DMeet server**, which handles meetings, roles and host controls.
- **DMeet StreamHub**, the media server, which carries the audio and video.

Step-by-step start guide: [docs/start-locally.md](docs/start-locally.md)
SDK integration guide and API: [packages/core/README.md](packages/core/README.md)
Goals, roadmap and decisions: [docs/plan.md](docs/plan.md)
Tests: `npm run test:e2e` (full browser suite) and `npm run test:pair` (quick media check). The whole stack must be running.

| Part | Where | Runs on |
|---|---|---|
| SDK `@dmeet/core` (TypeScript, zero dependencies; ESM, CJS and script-tag builds) | `packages/core/` | Browsers, React Native |
| DMeet server (Node.js + TypeScript, `ws`, protocol `dmeet.v1`) | `middleware/` | Windows (Node) |
| **Web app**: React 19, TanStack Router/Query, Zustand, Tailwind 4 (light/dark, English/Arabic) | `apps/web/` | Browser; desktop (Electron) later |
| Shared for every platform: React bindings, app logic, localization | `packages/react`, `packages/shared`, `packages/i18n` | Web, desktop, React Native |
| Reference app with no framework | `frontend/` | Windows (Node) |
| Media server: DMeet StreamHub (C), using its video-room plugin. Build scripts and notes: [setup/streamhub](setup/streamhub/README.md) | Source: `\\wsl$\Ubuntu\home\ashok\src\dmeet-streamhub`, installed to `/opt/dmeet-streamhub` | WSL Ubuntu 24.04 |

Ports:

| Port | What uses it |
|---|---|
| `4000` | DMeet server WebSocket: apps connect here |
| `8188` | StreamHub WebSocket: only the DMeet server connects here |
| `8088` | StreamHub REST (`/streamhub`): backend and admin use |
| `5173` | React web app (dev) |
| `3000` | Reference app |

## Run

```powershell
# 0. First time, and after SDK changes
cd C:\Users\Ashok\Docs\DMeet; npm install; npm run build

# 1. Media server
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh

# 2. DMeet server
cd C:\Users\Ashok\Docs\DMeet\middleware; npm run dev

# 3. Web app
cd C:\Users\Ashok\Docs\DMeet; npm run dev:web
```

Open http://localhost:5173/, click **New meeting**, and open the same link in a second tab. The first person to join is the host.

Use `localhost`, not an IP address: browsers only allow camera and mic access on `localhost` or over https.

## Features

- **Media:** audio and video, screen share (with audio), switching devices, flipping the camera, automatic reconnect.
- **Interaction:** active speaker detection, chat (public and private), raise hand, reactions.
- **Roles:** host, co-host and participant. The host can be handed over, and someone is promoted automatically if the host leaves.
- **Host controls:** mute one person, mute all, ask to unmute, stop someone's video, lower a hand, remove someone, lock the meeting, waiting room (admit, deny, admit all), end for all.

## Change and rebuild the media server

```powershell
wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/build-streamhub.sh
```

The build keeps existing configs in `/opt/dmeet-streamhub/etc/streamhub` and writes only the missing ones. How StreamHub is built, and what it's built from: [setup/streamhub/README.md](setup/streamhub/README.md).

## Deploy

See [deploy/README.md](deploy/README.md). The domain comes from `apps/web/.env.production`.

- `npm run deploy` uploads and installs.
- `npm run server:start`, `npm run server:stop` and `npm run server:status` control the cloud VM.

## Troubleshooting

See [docs/start-locally.md](docs/start-locally.md#troubleshooting).
