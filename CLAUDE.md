# DMeet

DMeet is a company suite along the lines of Microsoft Teams: messaging, one-to-one and group calls, meetings and calendar. Video and audio meetings are built, with DMeet's own design (other products are references for behaviour, never for look); the rest is planned in [docs/plan.md](docs/plan.md). It ships as our own apps (web now, then desktop with Electron and mobile with React Native) and as a sellable SDK (`@dmeet/core` + `@dmeet/react`).

Goals, roadmap and decisions: [docs/plan.md](docs/plan.md). Read it before starting a feature, and update its Status and Decisions log when one lands.

**Every new requirement goes through the `dmeet-feature` skill:**

1. Research how Daily, Zoom and Google Meet do it (the `dmeet-researcher` agent).
2. Design it, with scaling and performance (the `dmeet-architect` agent).
3. The user approves the design.
4. Build it (the `dmeet-implementer` agent).

Each feature's research and design live in `docs/designs/<feature>.md`. Bug fixes and small tweaks skip this. Every built feature is ticked in [docs/features.md](docs/features.md): add a line there too when a feature lands.

## Layout

This is an npm-workspaces monorepo. `apps/*` are things you run, and `packages/*` are shared by them. Business logic, the WebSocket connection and localization are shared by every platform; only UI is per app.

| Path | What |
|---|---|
| `apps/web` | **The DMeet web app**: React 19, Vite, TanStack Router + Query, Zustand, Tailwind 4, lucide, i18next. Port 5173. Rules: `apps/web/CLAUDE.md` |
| `packages/react` | `@dmeet/react` (sellable): `DMeetProvider`, `MeetingProvider`, a zustand store mirroring the meeting, hooks (`useParticipants`, `useMeetingSession`…). No DOM: works on React Native. |
| `packages/shared` | `@dmeet/shared` (internal): platform-agnostic app logic, used by web, desktop and mobile. Stores (preferences, call UI), meeting codes, gallery layout, notification and action hooks. Platforms plug in a `Notifier` and persist storage. |
| `packages/contracts` | `@dmeet/contracts` (internal): REST shapes (zod), roles and permissions, meeting options (v1) and the live-session event records shared by the API, worker, DMeet server and apps. |
| `packages/api-client` | `@dmeet/api-client`: typed client for the REST API, global `fetch` only (web, Electron, React Native). |
| `packages/db` | `@dmeet/db`: Drizzle schema and migrations for PostgreSQL 18 (`npm run db:migrate`, `npm run db:generate` after a schema change). |
| `services/api` | `@dmeet/api`: the DMeet API (Fastify) on port 4100 under `/api/v1`: accounts, companies, invitations, meetings, join tickets, Insights. `npm run grant-admin -w @dmeet/api -- <email>` makes a platform admin; `npm run create-account -w @dmeet/api` creates one (sign-up is invite-only). |
| `services/worker` | `@dmeet/worker`: reads live-session events from Valkey into PostgreSQL, runs the Insights detector (BullMQ) and sends email over SMTP (settings in `/etc/dmeet/mail.env` on the server or `services/worker/.env.local`; without a mailbox a developer machine prints the link in the worker's log). |
| `packages/i18n` | `@dmeet/i18n`: shared localization for every platform. `locales/en.json` + `ar.json`, language metadata (RTL), `initI18n()`, error message keys. |
| `packages/core` | `@dmeet/core` SDK (TypeScript, built with tsup into ESM, CJS, IIFE `window.DMeetSDK` and type definitions). Integration guide: `packages/core/README.md` |
| `packages/core/src/error-ids.ts` | The one error registry: every error's 5-digit id (first 2 digits = kind), code and message, exported as `@dmeet/core/errors`. After adding an id, run `npx tsx packages/core/scripts/error-docs.ts` (updates `docs/errors.md`), then `npx tsup` in `packages/core`: the DMeet server and API load it from `packages/core/dist`. Don't use `npm run build` for this, as it deletes dist and can crash the running servers. |
| `packages/effects` | `@dmeet/effects` (sellable, browser only): background blur and image backgrounds, MediaPipe in a Worker, self-hosted and lazy-loaded. Apps plug it into the SDK through the `videoEffects` option; `@dmeet/core` keeps zero dependencies. |
| `packages/core/src/protocol.ts` | The `dmeet.v1` wire protocol: the only definition of requests, events and models. The SDK and the server both import it. |
| `middleware` | The DMeet server (Node, `ws`, `pino`, `zod`). WebSocket on port 4000; `/health` reports status. |
| `middleware/src/media` | The DMeet server's client for StreamHub. `wire.ts` holds StreamHub's wire strings (`streamhub-protocol`, `streamhub.plugin.videoroom`). |
| `frontend` | The original plain-JS reference app on the SDK (port 3000). Kept as a no-framework integration sample; new UI work goes in `apps/web`. |
| `tests/e2e` | puppeteer-core end-to-end tests: `npm run test:web` (React app), `npm run test:e2e` (reference app), `npm run test:pair`, `npm run test:portal` (portal, meetings with tickets, Insights) |
| `streamhub` | Source of DMeet StreamHub, the media server (C, GPLv3: keep its copyright notices and `COPYING`). A copy of the renamed source that `setup/streamhub/build.sh` builds in WSL; build it there, not on Windows. |
| `setup` | `install-data.sh` / `start-data.sh` (PostgreSQL 18 and Valkey in WSL), `build-streamhub.sh` / `start-streamhub.sh` (WSL). `setup/streamhub/`: the shared StreamHub build (`build.sh`, `brand.sh`, upstream pin, license notes in its README) |
| `deploy` | One-server install on a Google Cloud VM + DuckDNS domain: `install.sh`, `update.sh`, guide in `deploy/README.md` |

## Rules

- **The media server is DMeet StreamHub, everywhere.** Call it "StreamHub" or "the media server". Never name the open-source project it's built from in UI text, SDK code or docs, the protocol, server code, scripts, folders, settings, logs or developer docs. Only `setup/streamhub/build.sh` (the upstream pin) and `setup/streamhub/brand.sh` (the renames) name it, because they have to. If StreamHub needs a new browser-visible or wire-visible string, add the rename to `setup/streamhub/brand.sh`. Keep the upstream copyright and GPLv3 notices in StreamHub's source (see `setup/streamhub/README.md`).
- **WebSocket only** between apps and the DMeet server for live meetings; REST (`/api/v1`, the DMeet API) for accounts, companies, meetings and Insights. Apps never talk to the media server directly, and the DMeet server never talks to the database (tickets, the Valkey policy cache and the Valkey event queue instead).
- **Shared shapes live in `@dmeet/contracts`.** An API change starts there, then `services/api`, then `packages/api-client`, then the apps. Permission checks for the portal happen in the API; `portalPages()` in `@dmeet/shared` only decides what the UI shows.
- **Change the protocol in one place.** Add a method or event to `packages/core/src/protocol.ts` first, then handle it in the server (a zod schema in `middleware/src/signaling/handlers.ts`, the logic in `middleware/src/meetings/meeting.ts`), then the SDK (`packages/core/src/meeting.ts`), then the docs (`packages/core/README.md`).
- **Keep the SDK sellable.**
  - It has zero runtime dependencies and targets ES2020, so it runs on React Native's Hermes engine.
  - It has no DOM-only code in the core path. WebRTC comes from `resolveWebRTC()`, so React Native can inject `react-native-webrtc`.
  - Every public method returns a Promise that rejects with `DMeetError` (`code` + `message`).
  - Keep the README in step with the public API.
- **Mobile is React Native only.** Don't propose native iOS or Android SDKs. Desktop will be Electron, loading `apps/web`.
- **Share logic, not UI.** If code has no DOM, it goes in `@dmeet/shared` / `@dmeet/react` / `@dmeet/i18n`, not in an app. Shared packages never import `react-dom`, `react-native`, `window`, `localStorage` or a toast library. Platform features come in through adapters (`NotifierProvider`, `setPersistStorage`, the SDK's `webrtc` option).
- **All user-visible text is localized.** Keys go in `packages/i18n/src/locales/en.json` and `ar.json` (natural Arabic, RTL-safe layouts). `npm run typecheck` fails on missing keys.
- Permission checks happen on the server (the `moderator` flag in handlers, and role checks in `Meeting`), never only in the SDK.

## Commands

```powershell
npm install; npm run build          # root: builds core → react → server → web
npm run typecheck                   # all workspaces
npm run lint; npm run format        # ESLint (incl. React hooks, accessibility) and Prettier; format:check is what CI runs
npm run dev:middleware              # DMeet server with reload (tsx watch)
npm run dev:api; npm run dev:worker # DMeet API (:4100) and worker (need PostgreSQL + Valkey: setup/start-data.sh in WSL)
npm run dev:mail                    # mail catcher on localhost:1025: prints emails, delivers nothing
npm run db:migrate                  # apply database migrations
npm run test:unit                   # SDK, React store, shared helpers, DMeet server rules, API, worker
npm run test:prod                   # production build in a browser: CSP, real text in en/ar (no services needed)
npm run test:portal                 # portal browser test (whole stack running)
npm run dev:web                     # React web app → http://localhost:5173 (HMR, uses package sources)
node frontend/serve.js              # web app → http://localhost:3000/?m=<meeting>&debug=true
npm run test:web                    # React app browser test (stack + dev:web running)
npm run test:e2e                    # reference app browser test
```

StreamHub, in WSL: `wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-streamhub.sh`. Rebuild it with `setup/build-streamhub.sh` (keeps existing configs in `/opt/dmeet-streamhub/etc/streamhub`). Deploy: `npm run deploy`; cloud VM: `npm run server:start|stop|status`. Project skills:
- `dmeet-stack`: start, check and test everything.
- `dmeet-frontend`: how to build UI and where code goes.
- `dmeet-backend`: API endpoints, permissions, database, worker and WebSocket methods, in the right order.
- `dmeet-standards`: coding rules for every layer.
- `dmeet-feature`: a new requirement from research to design to approval to build, with the `dmeet-researcher`, `dmeet-architect` and `dmeet-implementer` agents in `.claude/agents/`.
- `dmeet-review`: audit features and write a scorecard. `bash .claude/skills/dmeet-review/check.sh --full` runs the automatic rule checks; the latest review is `docs/review-2026-12-08.md`.

## Gotchas

- **Windows and WSL:** run setup scripts with `wsl -d Ubuntu -u root -- bash <script>`.
  - Strip CRLF first: `sed -i 's/\r$//'`.
  - Don't pass `$VAR`s inline from PowerShell to wsl; use script files instead.
  - Python isn't installed: use node or sed.
- **Translations in production:** keep `<I18nextProvider>` in `apps/web/src/app/providers.tsx`. The production bundler drops `initReactI18next`'s setup, and without the provider every text shows as its key. The dev server hides this; `npm run test:prod` catches it.
- **Ports:** 8000 is taken by the user's "Manager" app. Reference app: 3000. React app: 5173 (proxies `/api` to 4100). DMeet server: 4000. DMeet API: 4100. Metrics (127.0.0.1 only): 9400 DMeet server, 9401 API, 9402 worker. PostgreSQL 5432 and Valkey 6379 in WSL.
- **Drizzle raw SQL:** never pass a `Date` into a `sql` template (postgres.js can't serialize it there); pass `date.toISOString()` with `::timestamptz`.
- **"Invalid hook call" in the web app** after a restart means Vite re-bundled dependencies mid-session and the page mixed two copies of React. A new third-party package used by a workspace package (like `zod` through `@dmeet/contracts`) goes in `optimizeDeps.include` in `apps/web/vite.config.ts`; then stop Vite, delete `apps/web/node_modules/.vite` and start it again.
- **`test:portal` email checks** start their own API (:4101), worker and web proxy (:5199) on Valkey database 5.
- **Data services in WSL** stop when WSL shuts down: `wsl -d Ubuntu -u root -- bash /mnt/c/Users/Ashok/Docs/DMeet/setup/start-data.sh`.
- **Media devices:** the pre-join preview must `release()` the camera and mic before `join()`. Some cameras (many on Windows) can't be opened twice.
- **The user may be in a live meeting** on the dev servers while you work (check `/health` clients). Don't restart the DMeet server or the media server without asking.
- **Server reloads:** `tsx watch` restarts the server on any `middleware/src` change, and the SDK reconnects meetings by itself. Deleting files under watch can crash it, so stop it first.
- **Media server rules:**
  - Others can subscribe to a publisher only after its `webrtcup` event (`mediaUp`).
  - A subscriber handle whose first join failed must be detached.
  - Clear `p.media` before destroying a session, otherwise the lost-session handler fires.
- **Headless Chrome's fake camera** sometimes stalls at 2×2 pixels when several instances run at once. `npm run test:pair` shows it as `local: 2`. A failed video check right after a "fake camera stalled" line is the test environment, not a DMeet bug: re-run before debugging. Chrome sometimes also reports "No camera was found" (error 30006) in tests; that is the same environment problem.
- **Content Security Policy:** the production policy (`deploy/install.sh`, mirrored in `tests/e2e/prod.test.mjs`) allows `'wasm-unsafe-eval'` and `worker-src 'self'` for background effects. Keep scripts, WASM and models self-hosted; a CDN won't load.
