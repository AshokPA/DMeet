# DMeet: goals, plan and decisions

Last updated: 2026-12-13

## Vision

DMeet is becoming a **company suite** with three parts: **video and audio conferencing** (meetings and calls), **chat** in the spirit of Slack or Teams, and a **portal** for the company (people, roles, meetings, Insights, settings). It brings them together in one place for a company's people, with DMeet's own design: other products are references for behaviour, never for look. Conferencing is the first part, and it works today.

The suite will have:

| Area | What it covers |
|---|---|
| **Chat** | One-to-one chats, group chats and channels, with history, unread counts and presence (as in Slack or Teams) |
| **Calls** | One-to-one and group audio and video calls, started from a chat or a contact |
| **Meetings** | Scheduled and instant video meetings with host controls (built) |
| **Portal** | The company's home: people, roles and permissions, meetings, Insights and settings (partly built) |
| **Calendar** | A calendar for scheduling meetings, with integration of external calendars |

More areas may be added. The owner will update this list.

It is sold two ways:

1. **As apps:** DMeet's own web app, then desktop and mobile apps.
2. **As an SDK:** `@dmeet/core` and `@dmeet/react`, which other companies use to build their own meeting UI. They must be easy for any front-end developer to integrate.

## Goals

| Goal | What it means |
|---|---|
| **Web first** | A working web app comes first. Desktop and mobile come later. |
| **Mobile is React Native only** | No native iOS or Android SDKs. React Native uses the same `@dmeet/core` with `react-native-webrtc`. |
| **Sellable SDK** | Typed, documented, with zero runtime dependencies, and independent of any framework. Ships as ESM, CJS and a script-tag build. |
| **Our own brand everywhere** | The media server is **DMeet StreamHub**. Customers and users never see what it's built from: not in the UI, the SDK, the protocol, the server code, browser-visible media details, or names and settings. |
| **WebSocket only** | Apps talk to the DMeet server over WebSocket only, with no HTTP long-polling. StreamHub's REST API stays enabled, but only on the server itself, for admin use. |
| **Every request goes through the DMeet server** | Apps never talk to the media server directly. The DMeet server owns the meetings, roles and permissions. |
| **One codebase for every platform** | Business logic, the connection and the translations are shared by web, desktop and mobile. Only the UI differs. |

## Architecture

```
Your UI ──► @dmeet/core ──WebSocket (dmeet.v1)──► DMeet server ──WebSocket──► DMeet StreamHub (media server)
                 ▲                                                                   │
                 └──────────────────────── audio/video (WebRTC) ─────────────────────┘
```

| Part | Folder | Tech |
|---|---|---|
| SDK `@dmeet/core` | `packages/core` | TypeScript, ES2020 (runs on Hermes), built with tsup |
| DMeet server | `middleware` | Node 20+, TypeScript, `ws`, `pino`, `zod` |
| **Web app** | `apps/web` | React 19, Vite 8, TanStack Router + Query, Zustand, Tailwind CSS 4, lucide-react, i18next, sonner. IBM Plex Sans + IBM Plex Sans Arabic |
| React bindings `@dmeet/react` (sellable) | `packages/react` | Provider, a zustand store mirroring the meeting, hooks. No DOM, so it also runs on React Native |
| Shared app logic `@dmeet/shared` | `packages/shared` | Stores, meeting helpers, notification and action hooks. Platform features plug in through adapters |
| Shared localization `@dmeet/i18n` | `packages/i18n` | `en.json` + `ar.json`, RTL metadata, i18next setup, error message keys |
| Reference app (no framework) | `frontend` | Plain JavaScript on the SDK, port 3000. Kept as an integration sample |
| **Media server: DMeet StreamHub** | Build scripts: `setup/streamhub`. WSL: source `/home/ashok/src/dmeet-streamhub`, installed to `/opt/dmeet-streamhub` | C, built from an open-source GPLv3 WebRTC server pinned to a tested commit, renamed by `setup/streamhub/brand.sh`. Its video-room plugin is the media router (SFU), with multistream |
| Deployment | `deploy` | One Google Cloud VM: StreamHub, DMeet server, TURN (coturn), Caddy (https). `npm run deploy`, `npm run server:start/stop/status` |
| End-to-end tests | `tests/e2e` | puppeteer-core with headless Chrome |

The protocol (`dmeet.v1`) is defined once, in `packages/core/src/protocol.ts`. The server imports the same types.

### One codebase, three platforms

Every platform shares the business logic, the WebSocket and WebRTC connection, and the translations. Only the UI layer differs.

```
                 ┌──────────── apps/web (React DOM + Tailwind) ──── Electron desktop app (loads apps/web)
@dmeet/core ──► @dmeet/react ──► @dmeet/shared ─┤
(WebSocket,      (meeting store,   (stores, notify, └──────────── apps/mobile (React Native + react-native-webrtc, NativeWind)
 WebRTC,          hooks)            meeting helpers)
 reconnect)                 @dmeet/i18n (en/ar, RTL) ─── used by every app
```

| Concern | Web | Desktop (planned) | Mobile (planned) |
|---|---|---|---|
| Connection, signaling, media | `@dmeet/core` | same | same, plus the `webrtc` option (react-native-webrtc) |
| Meeting state | `@dmeet/react` | same | same |
| App logic (preferences, call UI, notifications) | `@dmeet/shared` | same | same, plus `setPersistStorage(AsyncStorage)` and a toast Notifier |
| Translations, RTL | `@dmeet/i18n` | same | same, plus `I18nManager.forceRTL` for Arabic |
| UI | `apps/web` components | reuses `apps/web` | React Native components (NativeWind can reuse the design tokens) |

**Desktop: Electron, not Tauri.** Electron ships its own Chromium, so WebRTC and screen capture behave exactly as in Chrome on every OS (`desktopCapturer` for picking a screen or window). Tauri uses the system web view: WebKitGTK on Linux and WKWebView on macOS, where WebRTC and `getDisplayMedia` support is patchy. That's the deciding factor for a meeting app.

**Mobile: Expo (development build) + react-native-webrtc** through its config plugin, plus NativeWind for Tailwind-style classes.

### What the suite needs that meetings don't

Meetings live in memory and anyone with a link can join. Messaging, calls and calendars need more:

- **Accounts and organizations:** sign-in, users, teams and a company directory. Every suite feature depends on this.
- **A database:** chats, messages and events must be stored. Postgres is planned.
- **Always-on connection and push:** a user must be reachable when not in a meeting, for new messages and incoming calls. This means a signed-in WebSocket per user, plus push notifications on mobile and desktop.
- **External calendar access:** OAuth with Google Calendar and Microsoft 365 (Outlook).

The backend and database design for all of this (accounts, companies, participant IDs, chat, calls, meeting options and the Meeting Insights page) is in [backend/plan.md](backend/plan.md).

## Status

### Done

- **DMeet StreamHub**, the media server: built from source in WSL and on the cloud VM by the same script, with no outside trace of the open-source project it's built from. Only the DMeet server talks to it.
- **DMeet server:**
  - Meetings, roles (host, co-host, participant) and automatic host hand-over.
  - Waiting room, lock, and a resumable seat for 30 seconds after a drop.
  - Chat (public and private), raise hand, reactions, active speaker.
  - Host controls: mute one, mute all, ask to unmute, stop video, lower a hand, remove, end for all.
  - More host controls (2026-12-11, [design](designs/host-controls-2.md)): hard mute ("Mute all" without self-unmute, enforced by StreamHub), stop someone's screen share, lower all hands, removed signed-in people can't rejoin this session (with a "Removed" list), and chat, reactions, screen sharing and self-unmute switched during the call. SDK 0.3.0 (unreleased).
  - Host controls 3 (2026-12-14, [design](designs/host-controls-3.md)): ask someone to turn on their camera (a prompt they answer; the server never turns a camera on), turn off chat for one person (enforced on the server for public and private messages; they can still read), and co-hosts can no longer turn off the host's camera (21303). "Ask to unmute" and "Ask to turn on camera" show a person at most one prompt every 10 seconds. SDK 0.3.0 (unreleased): `requestVideo`, `setParticipantChatBlocked`, `supports()`, `Participant.chatBlocked`.
- **SDK:** all of the above, plus capturing media, switching devices, flipping the camera, screen share and automatic reconnect. The React Native hook-in exists but hasn't been tested.
- **Reference web app** with DMeet branding.
- **React web app (`apps/web`):** every feature of the reference app, plus:
  - home page, pre-join with camera preview, mic level and device choice;
  - presentation layout while screen sharing, an "alone" invite card, floating reactions;
  - gallery, speaker and auto layouts (gallery by default, remembered per device), pin for yourself, and spotlight for everyone by hosts and co-hosts (2026-12-09, [design](designs/pin-spotlight-speaker-view.md));
  - People panel with search, host menus and waiting room; chat with private messages;
  - a "New meeting" menu (instant in one click, instant with options, for later, personal room), a personal room per person in their personal workspace, and "no such meeting" / "ended" pages; the DMeet server only admits meetings the API knows (2026-12-09, [design](designs/personal-room-and-meeting-creation.md));
  - settings (devices, theme, language); light and dark themes; English and Arabic with full RTL; phone layout.
- **Employee accounts and roles** (2026-12-09, [design](designs/employee-accounts-and-roles.md)): one role per person (built-in Admin and Employee, up to 50 custom roles, a Roles page), one Super admin seat per company with a password-checked transfer to an Admin and a support command to restore it, meeting invitees (colleagues see the meeting, skip the passcode and can skip the waiting room), and "My meetings" across every company. DMeet staff are now `platform_admin`. Migration 0003 moved existing companies over; **next release:** apply `packages/db/next/0006_drop_legacy_roles.sql` (move it into `packages/db/drizzle` and run `npm run db:generate`), which drops the old `role` columns and the retired "Ask to join" tables, once no deployed API still reads them.
- **Invite-only registration** (2026-12-09, [design](designs/invite-only-registration.md)): accounts are made only from an invitation link, and every link works for 48 hours. DMeet staff create a company in the Platform page (its name and its Super admin's email); it has nobody in it until that invitation is accepted, and the Super admin confirms or edits the name. Admins resend invitations for a fresh 48 hours; expired, replaced and used links say why. The first staff account comes from `create-account --staff`. "Ask to join" by work email domain was removed (its tables stay until migration 0006). Migration 0004 cut existing pending invitations to at most 48 hours.
- **Error ids** (2026-12-10, [design](designs/error-ids.md)): every error the SDK, the DMeet server and the API can give has a five-digit id (first two digits the category; [docs/errors.md](errors.md)) with its own English and Arabic text. Server errors carry a 10-character ref that is also in the server log line (the API's `x-request-id`), and every error surface in the web app shows "Error 20107 · Ref …" with a copy button. SDK 0.2.0. **Next SDK minor version:** remove the legacy `errors.<code>` texts (and `KNOWN` in `packages/i18n/src/errors.ts`).
- **Background effects** (2026-12-13, [design](designs/background-effects.md)): blur (slight or full) or one of six DMeet pictures behind you, or your own images (kept in the browser on that device only), from the pre-join screen, the control bar, your own tile menu or a side panel. Processing runs on the device in a worker (MediaPipe selfie segmentation on the GPU, with a CPU "lite" fallback, and WebGL2 compositing), so the DMeet server and StreamHub are untouched and only the processed video is sent. The engine warms up on the pre-join screen behind "Getting your background ready". It fails closed: if an effect can't start or stops, the camera turns off rather than sending the raw video. New package `@dmeet/effects`; SDK 0.3.0 adds `setVideoEffect` and the 304xx errors. The site's CSP gains `'wasm-unsafe-eval'` and `worker-src 'self'` (install version 3). Desktop browsers only for now.
- **Passwords and email** (2026-12-17, [design](designs/passwords-and-email.md)): change your password on the Profile page, reset a forgotten one with an emailed link (once, 60 minutes), and real invitation emails. New passwords need 12 characters and can't be common. The worker sends email over SMTP from a mailbox set in `/etc/dmeet/mail.env`; until one is set, email is off, the forgot-password page says so and invitation links are copied by hand. Migration 0005 adds `verification_tokens`. Not deployed yet; the next deploy runs the full installer (install version 4).
- **Design system** in `apps/web/src/components/ui`: Typography, Button and IconButton, form controls, Popover and Menu, Dialog, Tooltip, Avatar and more.
- **Shared packages** so desktop and mobile reuse all non-UI code: `@dmeet/react`, `@dmeet/shared` and `@dmeet/i18n`.
- **Deployment:** a demo server on Google Cloud (`https://dmeet.duckdns.org`). It has TURN, https, a media server reachable only from the machine itself, and an admin key.
- **Environments:** `apps/web/.env.development` (local) and `.env.production` (deploy, and the single source of the domain).
- **Tests:**
  - `npm run test:web`: the React app, across three browsers, with screenshots in both themes and both languages.
  - `npm run test:e2e`: the reference app, 37 checks (meetings made through the API). Since 2026-12-17 all browser tests use a video file as Chrome's camera (`tests/e2e/lib/chrome.mjs`), because Chrome's built-in one broke when several browsers ran at once. A failed video check is now a real failure.
- **Backend, delivery phases 0, 2 and 3 of [backend/plan.md §14](backend/plan.md#14-delivery-plan)** (phase 1 in part), 2026-12-05:
  - **Phase 0:** PostgreSQL 18 + Drizzle (`packages/db`, 15 tables, migrations), Valkey + BullMQ, `services/api` (Fastify, port 4100, `/api/v1`), `services/worker`, `packages/contracts` (zod shapes, roles, meeting options, event records), `packages/api-client`. Deploy installs PostgreSQL and Valkey, runs migrations, and adds `dmeet-api` and `dmeet-worker`; Caddy routes `/api/*`.
  - **Accounts and companies (part of phase 1):** register, sign in, refresh-token rotation, a personal workspace or a company, invitations by link, roles (owner, admin, member, guest; replaced by the role model of 2026-12-09) and platform admin, deactivation, a devices list, the audit log.
  - **Portal (`/app` in `apps/web`):** the sidebar shows only the pages the role allows: Meetings, Insights, People, Company (name and meeting defaults), Audit log, Platform (platform admins), Profile. Auth state and page access live in `@dmeet/shared`.
  - **Phase 2:** instant and scheduled meetings with the v1 options, passcode and co-hosts; join tickets (JWT) checked by the DMeet server; the meeting policy published in Valkey for joins without a ticket; every live session recorded (sessions, participants, connections, events) through a Valkey queue; SDK `telemetry` (quality every 10 s, device and ICE errors).
  - **Phase 3:** the detector (drops, mass disconnects, server restarts, device errors, ICE/TURN, poor quality, load after someone joins or shares) runs live and at the end; health score; session list and session page with incidents, attendance, quality chart, devices and timeline; attendance CSV.
  - **Tests:** `npm run test:unit` (detector, roles, options) and `npm run test:portal` (sign-up, roles, invitation, passcode, instant meeting with tickets, an abrupt drop explained in Insights, Arabic).
- **Hardening from the [2026-12-08 review](review-2026-12-08.md)** (findings F1–F28, status in that file):
  - **Security:** short-lived TURN credentials; a rate limit on the meeting WebSocket; security headers and a Content-Security-Policy; the media server runs as the `dmeet` user and every service is sandboxed by systemd; settings checked at startup; constant-time passcode checks.
  - **Data:** the worker no longer loses events if it stops mid-batch; nightly database backups; old data is deleted (retention below).
  - **API:** paged lists (`Page<T>` with `nextCursor`); a meeting edit that would overwrite someone else's fails with `conflict`; creating a meeting accepts an `Idempotency-Key`.
  - **Apps:** every API query and mutation is a hook in `@dmeet/shared` (one `queryKeys` list), ready for React Native; a localized crash page; Arabic and the SDK load only when needed.
  - **Operations:** `/metrics` on the DMeet server (:9400), API (:9401) and worker (:9402), reachable only from the machine.
  - **Safety nets:** shared TypeScript settings; Node 22 pinned; ESLint and Prettier; unit tests for the SDK, the React store, shared helpers and the DMeet server's meeting rules; accessibility checks (axe-core) in the browser tests; a production-build test; GitHub Actions CI, Dependabot, a pre-commit hook and a PR template.
- **Docs:** `README.md`, `docs/start-locally.md`, `deploy/README.md`, `setup/streamhub/README.md` and `packages/core/README.md` (the SDK guide).

### Roadmap

**Phase 1: product-ready meetings**
- [x] Logins: the DMeet server checks a join ticket signed by the DMeet API in `join.token`.
- [x] Database (PostgreSQL) for meetings, scheduled meetings and users; Valkey for the policy cache and event queue. Running several DMeet servers is still to do.
- [x] TURN server (coturn) so users behind strict networks can connect. Done on the cloud VM.
- [x] Lock down the media server: `admin_key` set, ports 8188 and 8088 reachable only from the server itself, https/wss in production.
- [x] Network quality and stats events in the SDK (`telemetry`).
- [x] Adaptive video quality (simulcast) for larger meetings: the SDK option `simulcast`, off by default.
- [ ] Redundant audio (RED), so voice survives bursts of packet loss. Needs StreamHub's room plugin to accept it from senders and offer it to viewers (stripping it for apps that can't take it), a rebuild in WSL and a StreamHub restart; then the SDK prefers it. Postponed on 2026-12-08.
- [x] Recover from network changes (Wi-Fi to mobile data) in place: media kept, ICE restarted, others see "reconnecting".
- [ ] Test on Firefox and Safari.
- [x] Pin, spotlight for everyone, and gallery / speaker / auto layouts (2026-12-09).
- [ ] Last-N subscriptions: receive video only for the tiles on screen (a wanted set per subscriber in `syncSubscriptions`, one renegotiation per change). Needed before 500-person meetings with video; today everyone subscribes to every camera.
- [ ] Gallery pages for large meetings (today the gallery shows 49 cells and a "+N" cell that opens the People panel; the filmstrip 25 on desktop, 9 on phones).
- [x] More host controls (2026-12-11): stop someone's screen share; removed people can't rejoin; change chat, reactions and screen-share permission during the call; stop people unmuting themselves after "Mute all"; lower all raised hands at once.
- [ ] Decide whether simulcast is on by default in the web app before 50-person meetings are promoted: without it, speaker view saves no bandwidth.

**Phase 2: the company suite** (detailed, with delivery phases 0–7, in [backend/plan.md §14](backend/plan.md#14-delivery-plan))
- [x] Accounts, organizations and a people directory (still to do: email verification, Google and Microsoft sign-in, two-factor, file uploads).
- [ ] Turn on email on the live server (postponed on 2026-12-17; the code is deployed, email is off). Make a Gmail mailbox only for DMeet, fill in `/etc/dmeet/mail.env` and send a test: [deploy/README.md, "Email"](../deploy/README.md#email). Until then invitation links are copied by hand, and a forgotten password needs a link made by support.
- [ ] Move email to an own domain (settings only) before inviting a company of more than about 100 people. Meeting invitation emails wait for this.
- [ ] Messaging: one-to-one and group chats, with history stored in the database, unread counts and presence (online, busy, in a call).
- [ ] Calls: one-to-one and group calls with ringing, accept and decline, started from a chat or a contact. A call can grow into a meeting.
- [ ] Calendar: schedule meetings with a join link and invitations, and sync with Google Calendar and Microsoft 365.
- [ ] Notifications: in-app, desktop and mobile push for messages and incoming calls.

**Phase 3: SDK for customers**
- [x] `@dmeet/react`: provider, store and hooks. Ready-made UI components are still to do.
- [ ] A React Native example app, tested on Android and iOS, including the native setup for screen share.
- [ ] Publish to npm: pick a licence, version and changelog. The SDK is currently `UNLICENSED`.
- [ ] API keys, a customer dashboard and usage metering.

**Phase 4: more features and apps**
- [ ] Recording, in the cloud and locally (StreamHub can record, and its post-processing tool is already built in WSL).
- [x] Virtual backgrounds (a custom image or background blur), on desktop browsers (2026-12-13). Still to do: video filters, noise suppression (client-side), effects on mobile browsers and React Native, company backgrounds and admin controls, uploads synced across devices.
- [ ] Breakout rooms, polls, captions.
- [ ] AI transcription of meetings.
- [ ] Whiteboard.
- [ ] Companion mode: join from a second device (for example a laptop in a meeting room) without its camera and microphone, to chat, react, raise a hand or present.
- [ ] Custom theme per company: the company's own colours and logo in the apps.
- [ ] Desktop app: Electron loading `apps/web`, with `desktopCapturer` for screen picking.
- [ ] Mobile app: `apps/mobile`, Expo + react-native-webrtc + NativeWind, on `@dmeet/react`, `@dmeet/shared` and `@dmeet/i18n`.

## Data retention

The worker deletes old data every night at 03:17 (server time), in batches. Change the periods with `RETENTION_RAW_DAYS` and `RETENTION_SESSION_DAYS` on the worker.

| Data | Kept for |
|---|---|
| Raw meeting events and quality samples | 30 days |
| Session summaries (sessions, participants, connections, incidents) | 1 year |
| Sign-in sessions | 30 days after they expire or are signed out |
| Invitations | 90 days after they expire |
| Password reset links (only a hash is stored) | 1 day after they expire |
| Queued emails (addresses and links) | Until they are sent or dropped; nothing is kept after that |
| Join requests ("Ask to join", retired 2026-12-09; the table goes with migration 0006) | 90 days after they're approved, declined or cancelled; pending ones stay |
| Meeting invitees with no DMeet account (outside emails) | 365 days after the meeting's scheduled end, or after it is cancelled |
| Audit log | As long as the company exists |
| Database backups (on the VM) | 7 days; copies in a Cloud Storage bucket follow that bucket's own rules |

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-04 | Build the media server on an open-source C WebRTC server, not LiveKit | The user wants the full C backend to study and change. |
| 2026-12-04 | WebSocket only between apps and servers; keep the media server's REST API for admin | One transport is simpler, and long-polling isn't needed. |
| 2026-12-04 | The DMeet server speaks its own `dmeet.v1` protocol instead of proxying media server messages | It hides the media server, keeps permissions on the server, and keeps the SDK simple. |
| 2026-12-04 | Plain `ws` server, not NestJS or Socket.IO | The user wants WebSocket only, and Socket.IO adds its own protocol and fallbacks. |
| 2026-12-04 | Our own media server client in the DMeet server, not a third-party Node library | That library's native add-on fails to build on Windows. |
| 2026-12-04 | SDK targets ES2020 and lets the app supply its WebRTC implementation | One SDK for both the web and React Native (Hermes). |
| 2026-12-04 | Web app on React 19 + Vite + TanStack Router/Query + Zustand + Tailwind 4 + lucide | The stack the user asked for. File-based typed routes, Query for async device data, Zustand instead of Redux. |
| 2026-12-04 | Shared logic in `@dmeet/react`, `@dmeet/shared` and `@dmeet/i18n`; apps hold only UI | The user wants business logic, the WebSocket connection and localization shared by web, desktop and mobile. |
| 2026-12-04 | Desktop with Electron (not Tauri) | Its bundled Chromium gives the same WebRTC and screen capture on every OS. |
| 2026-12-04 | IBM Plex Sans + IBM Plex Sans Arabic, self-hosted via Fontsource | One type family for Latin and Arabic, and no request to Google's servers. |
| 2026-12-05 | Demo hosting on one Google Cloud VM (free-trial credit) with DuckDNS | Oracle signup failed; the trial stops instead of billing when it ends. |
| 2026-12-05 | The domain lives only in `apps/web/.env.production` | One place to change it: the web build, https and TURN all read it. |
| 2026-12-05 | The media server becomes **DMeet StreamHub**: renamed by a script applied to a pinned upstream commit, not a hand-edited fork | Our own brand everywhere, including the wire protocol and browser-visible media details. A script on a pinned commit is repeatable on every machine and can be re-applied to upstream security fixes. Internal C names and the GPLv3 copyright and license notices stay, as the license requires. |
| 2026-12-05 | DMeet grows into a company suite (Teams-like messaging, one-to-one and group calls, calendar integration) | The owner's product direction. Meetings are the first part. |
| 2026-12-05 | Proposed backend stack: PostgreSQL 18 + Drizzle, Valkey + BullMQ, Fastify REST API, the existing `ws` realtime server, Better Auth | Stays in TypeScript like the rest of DMeet. Details and alternatives in [backend/plan.md §5](backend/plan.md#5-tech-stack). Proposal: open decisions D1–D10 in §15. |
| 2026-12-05 | File uploads go over the REST API straight to object storage with signed URLs; chat messages carry a `file_id`, never a URL | The API never carries file bytes. Access is checked on every open, links expire in minutes, and virus scanning, deletion and retention work. See [backend/plan.md §8.4.1](backend/plan.md#841-file-uploads). |
| 2026-12-05 | At most two sockets per app: an always-on user socket (chat, presence, ringing, notifications) and the meeting socket while in a meeting. No MQTT. | A meeting lives on one node; chat can be served from any node. Guests only need the meeting socket. MQTT adds a broker without solving history, ordering or push. See [backend/plan.md §11.1](backend/plan.md#111-two-sockets-per-app-at-most). |
| 2026-12-05 | Backend D1 accepted: REST (`/api/v1`) for accounts, companies, meetings and Insights; WebSocket stays for live meetings | REST is cacheable and easy for customers; the live part needs a socket. |
| 2026-12-05 | Own auth in `services/api` (argon2id, 15-minute HS256 access JWT, rotating httpOnly refresh cookie) instead of Better Auth for now | Few moving parts and full control over sessions, deactivation and the devices list. Better Auth can come back with social sign-in and two-factor. |
| 2026-12-05 | Joining a company meeting uses a 12-hour HS256 join ticket from the API (`JOIN_TICKET_SECRET`), checked by the DMeet server; joins without a ticket are checked against the meeting policy in Valkey | The DMeet server never touches the database. (The "open meetings keep working with no account" part is replaced by the 2026-12-09 decision below.) |
| 2026-12-05 | The DMeet server sends live-session events to the worker through a Valkey list (`dmeet:rtc-events`), batched every second | A slow database can never slow a meeting down. |
| 2026-12-05 | Deferred: OpenAPI generation, row-level security, table partitioning, email sending (emails are logged), StreamHub's own event handler (media events come from the DMeet server's handles) | Not needed to prove phases 0–3 end to end; each is listed in backend/plan.md. |
| 2026-12-05 | New brand: a speech-bubble "D" logo with a coral live dot; Lagoon green primary and Coral accent on warm neutrals; gentle entrance, hover and live animations (off under reduced motion) | The owner wanted a unique identity instead of the default blue look. |
| 2026-12-05 | Proposed: a stored `participant_id` per person per live session, separate from `user_id` and from connections | Guests and SDK end-users have no DMeet account, one person can reconnect or use two devices, and Insights needs facts as they were at the time. |
| 2026-12-08 | TURN uses short-lived credentials (coturn `use-auth-secret`): each join gets its own, valid 12 hours | A leaked credential stops working by itself, and there's no shared password to hand out. |
| 2026-12-08 | Lists page with an opaque cursor (`{ items, nextCursor }`, `limit` 1–100); keyset on (time, id) where the time is always set | Lists no longer stop silently at 200 or 500 rows, and pages stay correct while new rows arrive. |
| 2026-12-08 | Meeting edits send the `updatedAt` they started from; a stale one fails with `conflict`. Creates accept an `Idempotency-Key` (kept 24 hours in Valkey) | Two organizers can't overwrite each other, and a double click or a lost answer can't make two meetings. |
| 2026-12-08 | Server data in every app goes through TanStack Query hooks in `@dmeet/shared`; pages never call `api.*` with their own keys | The React Native and desktop apps get the same caching and refresh rules, and one key list decides what a change refreshes. |
| 2026-12-08 | Only English is in the web app's main bundle; other languages load when chosen, before the first render. The i18next instance is also passed by `I18nextProvider` | A smaller first download. The production bundler drops `initReactI18next`'s setup call, which showed translation keys instead of text. |
| 2026-12-08 | ESLint 9 (typescript-eslint, react-hooks, jsx-a11y) and Prettier (180 columns); GitHub Actions runs typecheck, lint, format, unit tests, build, a production-build browser test and `npm audit` | The coding standards check themselves. Browser tests that need StreamHub stay local. |
| 2026-12-08 | Open, to decide before messaging (review F16): how events reach people on different DMeet servers. Proposal: Valkey pub/sub between servers, each meeting assigned to one server by its code | Live meetings live in one process's memory today; chat and presence will need more than one server. |
| 2026-12-08 | Voice before video: the SDK sends audio at high WebRTC priority (`priority` and `networkPriority`), video at low | On a weak connection the browser slows video first, so speech keeps flowing. The first of the network items; simulcast and redundant audio (RED) are next to consider. |
| 2026-12-08 | Simulcast is an SDK option, `new DMeet({ simulcast: true })`, off by default (web app: `VITE_DMEET_SIMULCAST=true`). Cameras then send three sizes (rids h/m/l, 650/250/100 kbps); each tile asks for the size it's shown at (`useVideoQualityHint` in `@dmeet/shared`), and the SDK steps down on receive loss above 8%. The DMeet server sees simulcast in the sender's offer and ignores size requests for one-size senders | The app that integrates DMeet decides, not the server. Small tiles and weak networks get small streams, and one viewer's bad connection no longer lowers everyone's video. Off by default because the sender uploads more. Redundant audio (RED) needs a change in StreamHub's room plugin, which doesn't accept it yet. |
| 2026-12-08 | Network changes recover in place. When a socket drops, the DMeet server keeps the person and their media for the 30-second grace period (`reconnecting: true` for others); the SDK keeps its connections, rejoins with `keepMedia`, and restarts ICE on both (`publish` with an ICE-restart offer, `restart-ice` for receiving). An offer sent while they were away goes out again. A broken media path with a live socket gets an ICE restart too | Moving from Wi-Fi to mobile data no longer looks like leaving and joining, and media continues without new connections. Insights still records the drop (`participant.left`, then `participant.resumed` with `mediaKept`). When media can't be kept (server restart, grace over, media session lost) the SDK rebuilds its connections as before. |
| 2026-12-09 | Spotlight is meeting state on the DMeet server: `MeetingInfo.spotlight` (participant ids, oldest first), changed by `set-spotlight { participantId, on }` and `clear-spotlight` (hosts and co-hosts, `moderator: true`, counted in the broadcast rate limit) and sent as `meeting-updated`. One at a time (`MAX_SPOTLIGHT = 1`): a new one replaces the current one. Kept while the person reconnects (30 s), dropped and broadcast when they leave for good | The join result, the reconnect snapshot and late joiners get it with no new event. Per-id on/off merges two hosts acting at once. Dropping on a final leave stops a signed-in user who comes back with the same id from being spotlighted again. The list shape lets the cap go up later. |
| 2026-12-09 | Pin and the layout choice stay in the app (`useRoomUi` pins, `usePreferences.layout`, default `gallery`). One pure function, `stageLayout()` in `@dmeet/shared`, decides the big tile: your pin, then a shared screen (the spotlighted person's if they share), then the spotlight (never yourself on your own screen), then speaker view. Speaker view holds the speaker (`nextStageSpeaker()`: 500 ms of speech to switch, at least 2 s on screen, never you) | Zoom and Meet keep pins and layout per person; a local pin beats the host's spotlight on your screen only. One tested function keeps web, desktop and React Native the same. The owner chose gallery as the default (2026-12-09). |
| 2026-12-09 | `set-video-quality` accepts `participantId: '*'`, a default layer for everyone without a wish, applied in one StreamHub `configure`; the web app sets `'*' low` on join, and each tile still asks for its own size | StreamHub starts every new simulcast subscription at the top layer, so cameras without a tile arrived large, and one request per camera would hit the rate limit at 500 people. With a default set, a network cap change sends one request instead of one per person. |
| 2026-12-09 | Every meeting is made in the DMeet API. The DMeet server admits a code only with a join ticket, a policy the API published in Valkey, or a resume token of the live meeting; an unknown code is `meeting-not-found`, and when Valkey can't be asked it is `service-unavailable` (fails closed). Ended, cancelled and replaced codes get a tombstone in Valkey (30 days), and the worker re-publishes every joinable policy when the policy cache was wiped | Anyone could open a meeting by typing a code, which made the server a free relay and let a made-up code become a meeting. Tests and the reference app make meetings through the API (`tests/e2e/lib/api.mjs`, `?t=<ticket>`). There is no developer switch for open meetings. |
| 2026-12-09 | Each person has one personal room (`type = personal_room`, unique per owner), always in their personal workspace; every account gets a personal workspace (migration backfill). It is created on first open, starts with the waiting room on and no joining before the host, never allows "company only", and can't be deleted; a new code turns the old link off at once | A fixed link people can reuse, owned by the person rather than any company, so it survives leaving a company and never shows in a company's meetings, audit log or Insights. |
| 2026-12-09 | An instant meeting's link ends when the meeting ends (the host ends it, or everyone leaves), or 24 hours after creation if nobody used it. Meetings for later have no time and last until deleted | Matches Google Meet and Zoom: a one-off link doesn't live on, and a planned one does. |
| 2026-12-09 | When account deletion is built, it must tombstone the person's personal room code in Valkey first (`gone: revoked`), then delete or anonymize the rows | Otherwise the published policy keeps the room joinable until the policy cache expires. |
| 2026-12-09 | One role per company member (`org_members.role_id` → `org_roles`): built-in Admin (every company permission, computed, so new permissions reach it; locked) and Employee (stored list, editable, can't be renamed or deleted), plus custom roles (at most 50 a company). One Super admin seat per company, `organizations.owner_user_id`, separate from roles: it holds every company permission, nobody can change or remove it, and only its holder hands it to an active Admin, with their password (the old one becomes an Admin; audited `org.owner_transferred`). DMeet staff restore it with `set-company-owner --reason` (audited `org.owner_recovered`) | One role per person keeps escalation rules and the UI simple; a seat that isn't a role can't be granted by accident. You can only give roles and permissions you hold (`canGrantRole`, `canEditRole`), so Admins and the Super admin can both make and remove Admins (the user's choice), but nobody can change themselves or the Super admin. The old `role` column is still written for one release so a rollback works; migration 0006 drops it. |
| 2026-12-09 | DMeet staff's platform role is `platform_admin` (it was `superadmin`); migration 0003 renamed existing rows and `grant-admin` sets the new value | "Super admin" is now the company's top seat in the UI; two different "super admins" would confuse people and code. |
| 2026-12-09 | Company permissions are one flat list grouped into areas (`PERMISSION_AREAS`: meetings, insights, people, company). Chat's company-wide permissions will join the same list under a "Chat" area, go to Admin automatically, and each says whether Employee gets it by default (`NEW_PERMISSION_DEFAULTS`); per-channel roles stay inside the chat feature | One editor and one check (`can()`) for every feature, and a unit test makes sure each permission sits in exactly one area. |
| 2026-12-09 | Meeting invitees (`meeting_invitees`, at most 500 a meeting) are linked to an account only when they're a colleague in the meeting's company at the time they're added; linked invitees see the meeting in "My meetings", skip the passcode, may join "company only" meetings, and skip the waiting room with the new `lobbyBypass: 'invited'` (organizers < invited < company < everyone). Outside emails are recorded only, with no email and no privileges, until email verification and sending exist | Without verified email, linking any matching account would let anyone who registers that address skip a passcode. The join rules are one pure function, `joinDecision()`, used by the preview and the join ticket. |
| 2026-12-09 | "Ask to join" before email verification: a company may list only its admin's own email domain (never a public mail domain, at most 10; DMeet staff may add others). People who sign up with that domain see the company and can ask (5 pending at most, 7 days after a decline); an admin approves, choosing the role, and sees "Email not verified". Joining automatically by domain, and pending invitations at sign-up, wait for email verification | An admin's approval stands in for the missing verification, so a made-up address can't get in alone; the invitation link stays the only automatic way in. |
| 2026-12-09 | Invite-only registration: `POST /auth/register` needs a pending, unexpired invitation token for that email (`invitation-required` otherwise), every invitation lasts exactly 48 hours, resending makes a new token and revokes the old, and `POST /orgs` is gone. DMeet staff (`platform.manage`) create companies with no owner plus one Super admin invitation (`org_invitations.grants_owner`, one pending per company by a partial unique index); accepting takes `owner_user_id` with a conditional update. Staff may resend, change the email or withdraw it only while the company has no members; after that only `set-company-owner` changes the seat. `REGISTRATION_MODE=open` (self-hosted) allows accounts with just a personal workspace. The first staff account comes from the `create-account --staff` CLI, not a first-run page. Rate limits are counted in Valkey | Nobody should get an account or a company without someone vouching for them. Reusing invitations kept one token, preview and accept path; the members-only rule means a stolen staff session can't take over a real company; a first-run web page would go to whoever reached a new server first. |
| 2026-12-09 | "Ask to join" by work email domain is retired (routes, UI, hooks and texts removed); `org_domains` and `org_join_requests` stay in the database until migration 0006 drops them with the legacy role columns | With invite-only sign-up there are no self-registered people to ask; invitations are the only way into a company (the user's choice over keeping it for existing accounts). |
| 2026-12-10 | Every error has a five-digit id from one registry in `@dmeet/core` (`packages/core/src/error-ids.ts`, subpath `@dmeet/core/errors`), used by the SDK, the DMeet server and the API. The first two digits are the category (10–14 accounts and portal, 20–21 meetings, 30–31 devices and media, 40–41 connection and limits, 50 server, 90–91 developer errors); 60–69 chat, 70–79 calendar and 80–89 calls are reserved. An id never changes meaning and is never reused (a snapshot test). One id per exact cause, except four merged on purpose (10005, 12001, 13002, 20102) so nobody can learn which accounts, meetings or sessions exist | One place for every id keeps the SDK, server and API in step with no runtime cost; numbered categories leave room for the rest of the suite. |
| 2026-12-10 | Server errors carry a ref: 10 Crockford base32 characters, made per failed request by the DMeet server and equal to the API's request id (`x-request-id`, which changed from a UUID). The ref and id are in the server log line; params never are. Rate-limit refusals (41001) get no ref and no log line. Device errors show the id only | Support finds the exact log line from what the person reads out; a flood must not grow the logs. |
| 2026-12-10 | The legacy string `code` stays on every error, and the `errors.<code>` texts stay as the fallback for servers without ids until one SDK minor version after 0.2.0. Released as SDK 0.2.0 | Apps that check `code` keep working; the change is additive. |
| 2026-12-11 | Chat, reactions, screen sharing and self-unmute can change during a call; the change is live session state on the DMeet server (`features` in `meeting-updated`), seeded from the meeting options and not saved to the meeting. Chat and reactions off limit participants only: hosts and co-hosts still send (this also changes the `chat: false` option) | Like Zoom and Daily, an in-call change affects this session; the DMeet server never writes to the database. Saving for recurring meetings can come later through the API's meeting `PATCH`. |
| 2026-12-11 | Hard mute is enforced by the media server: the DMeet server sets the flag and refuses unmuting (21103) first, then asks StreamHub to mute the audio stream, so audio can't get through even from a modified app. "Ask to unmute" grants one person `unmuteAllowed` | An app-only lock is bypassable. Flags before the media request closes the race where an unmute lands between the two. |
| 2026-12-11 | "Remove" blocks by default, keyed on the signed-in user id, for this session only (lost on a DMeet server restart; at most 1,000 entries). The meeting organizer (ticket role host) can never be blocked; guests can't be blocked (no stable identity), so the host is offered Lock. Removal also ends the person's other devices, resumable seat and waiting entry | Daily keys bans on user id for the same reason; an IP-based guest block would catch a whole office. A Valkey mirror (option C, about 2 days) can make blocks survive restarts once F16 (several DMeet servers) is decided. |
| 2026-12-11 | Bulk host actions (mute all, stop shares, lower all hands) send one batched `participants-changed` event instead of one `participant-updated` per person, run media requests with at most 16 at a time, and serialize each broadcast once | O(n) messages instead of O(n²) in a 500-person meeting; the React store batches updates in a microtask too. |
| 2026-12-13 | Background effects run on the device with MediaPipe's selfie segmenter (self-hosted WebAssembly, GPU delegate with a CPU "lite" fallback) in a new `@dmeet/effects` package plugged into the SDK through a `videoEffects` engine option; the SDK stays dependency-free | The spike measured the CPU path at 30/41 ms p50/p95 per frame, too slow for 720p30; the GPU path is 17/21 ms but takes 5 to 6 s to warm up, so the app warms it on the pre-join screen. An engine interface lets a no-WASM engine replace it later. |
| 2026-12-13 | The Content-Security-Policy adds `'wasm-unsafe-eval'` (WebAssembly only, not JS eval) and `worker-src 'self'` | MediaPipe needs to compile WebAssembly; the spike confirmed it needs nothing more (no `unsafe-eval`, no `blob:` workers). The CSP is per page, so it applies to the whole single-page app. |
| 2026-12-13 | Effects fail closed: if one can't start or stops while running, the camera turns off and the reason shows (30401–30407) | Someone who chose to hide their background must never have it sent by surprise (Daily does the same). |
| 2026-12-13 | Uploaded backgrounds stay on the device (IndexedDB), re-encoded to drop EXIF and location; no admin controls or plan limits in v1 | Private by default and no storage service needed; any admin policy would be enforced on the client only anyway. |
| 2026-12-14 | A per-person chat block is live session state on the DMeet server: a `chatBlocked` flag on the participant, plus an in-memory map by user id (at most 1,000 entries, like the removal blocklist) so a signed-in user stays blocked when they rejoin this session or join on another device. Guests stay blocked only while their 30-second seat is held. Hosts and co-hosts can't be blocked (21105), a promotion lifts the block for good, and the block covers private messages too (21104); the person can still read | None of Daily, Zoom or Meet has a per-person chat block; the user asked for one. Keeping it with the blocklist gives one lifetime rule people already know; both can move to a Valkey mirror together when F16 is decided. |
| 2026-12-14 | "Ask to turn on camera" is a prompt only, and a person gets at most one "turn on camera" or "unmute" prompt every 10 seconds, whichever host asks (repeat asks are dropped quietly; "Ask to unmute" still grants `unmuteAllowed` each time). New servers list `capabilities` in the join result so apps hide actions an older server doesn't have | Turning a camera on remotely is a privacy risk (Daily warns, Meet and Zoom don't allow it). None of the three documents a repeat limit, so this is DMeet's own: one prompt can't be stacked into spam. A flag that is absent when false can't tell new servers from old, hence `capabilities`. |
| 2026-12-14 | Co-hosts can't turn off the host's camera (21303), the same rule as stopping the host's share and removing the host; co-hosts can still mute the host. "Turn off camera" stays soft: the person can turn it back on. A meeting-wide camera lock (like hard mute) is a later option | Consistent host and co-host rules. A soft off matches Daily's `setVideo: false`; removal covers someone who keeps turning it back on. |
| 2026-12-14 | The effects worker shrinks each frame for the segmenter with WebGL and `readPixels`, never by drawing the `VideoFrame` into a 2D canvas | Measured: the 2D-canvas downscale alone held about 900 MB in Chrome's GPU process (1.1 GB with an effect on); the WebGL shrink brings it to about 200 MB, for about 3 ms more per frame. Frame times, hidden-tab rate, 4-core runs and memory are in the design's Built note. |
| 2026-12-17 | New passwords need 12 characters (no composition rules) and can't be on a list of about 2,000 common ones kept in the API, nor be mostly the person's email, "dmeet" or "password". Older passwords work until changed. A change signs out every other device, a reset signs out all; live meetings aren't cut off | NIST and OWASP advice: length and a blocklist beat composition rules. Join tickets don't depend on the sign-in session, and a host can remove anyone. |
| 2026-12-17 | Email goes over plain SMTP with Nodemailer from the worker, with settings only in `/etc/dmeet/mail.env` (root only, loaded by the worker alone). First an ordinary mailbox, later an own domain by changing that file. The queue pauses when the mailbox refuses or its limit is reached, and 25% of the daily limit is kept for password emails | Works today without a domain and ties us to no provider. A mailbox covers roughly 200 resets a day: move to an own domain before inviting a company of more than about 100 people. |
| 2026-12-17 | The worker, not the API, looks up the account and makes the reset link; the API queues one job for every email | The answer and its timing reveal nothing about who has an account, and no reset link is ever stored in Valkey. |
| 2026-12-17 | A wrong mail setting turns email off and is named in the worker's log, but doesn't stop the worker (an exception to "a bad setting stops the service") | The same worker stores the Insights data. |
| 2026-12-17 | Links, addresses and query values are never logged outside a developer's machine, and finished email jobs are removed at once | Invitation links were in the worker's log and in finished jobs, and a failed query could have logged a password hash. |
