# DMeet backend plan: users, companies, messaging, calls, meetings and meeting insights

**Status:** proposal, 2026-12-05. The decisions the owner must make are in [§15](#15-decisions-needed-from-the-owner).
**For:** backend, database and app engineers.
**Related:** product goals and roadmap in [../plan.md](../plan.md); the realtime protocol in `packages/core/src/protocol.ts`.

## 1. Summary

DMeet is growing from anonymous video meetings into a company suite, along the lines of Teams, Zoom and Slack. This plan covers the backend and database for:

- **Accounts:** people register on DMeet, and companies add their employees.
- **Messaging:** one-to-one and group chat.
- **Calls:** one-to-one and group calls that ring.
- **Meetings:** scheduled and instant meetings with Zoom-level options.
- **Meeting Insights:** a page to analyse what happened in any meeting or call, including who joined, what failed, and why.

The main design choices:

1. **Postgres 18 is the system of record.** Valkey (a Redis-compatible store) holds presence, routing, fan-out and job queues. Object storage holds files.
2. **Four layers of identity:**
   - `user`: the person's account.
   - `org_member`: that person inside one company.
   - `participant`: that person, a guest or an SDK end-user, in one live meeting or call.
   - `connection`: each socket or device behind a participant.

   This answers the participant-ID question in [§6](#6-identity-users-companies-members-guests-and-participant-ids).
3. **Meetings and calls share one live-session model** (`rtc_sessions`). Joining, media, telemetry and Insights work the same way for both.
4. **Every live session leaves a complete record:** participants, connections, a timeline of events and quality samples. A rule engine turns that record into **incidents with a suspected cause**.
5. **The settings model is layered** as platform → company policy, which can be locked → user default → meeting → live change by a host. That covers the Zoom and Teams options without a column per option.
6. **The stack stays TypeScript** to match today's code:
   - Fastify for the REST API.
   - The existing `ws` server for realtime.
   - Drizzle ORM for the database.
   - BullMQ workers for background jobs.
7. **Plan for scale without building it all now.** Every table is scoped by company, partitioned where volume grows, and the realtime servers are designed to run as several instances. One VM is enough until there are paying customers.

## 2. Where we are today

| Area | Today | What the suite needs |
|---|---|---|
| Identity | None. `displayName` is free text. | Accounts, companies, roles, guests |
| Participant ID | `Participant.id = randomUUID()` in memory. It survives a reconnect (`resumeToken`) and is lost when the meeting ends. | A stable ID stored in the database for the whole session, linked to a user or guest |
| Meetings | Created on first join by code, in memory. The first joiner is host. | Scheduled, owned, with settings, invitees and recurrence |
| Chat | In memory, lost at meeting end | Stored 1:1, group and meeting chats with history, unread counts and search |
| Calls | None | Ringing 1:1 and group calls |
| Auth | `join.token` is reserved and not checked | Signed join tickets, user sessions, SSO later |
| Analysis | pino logs only | Stored events, quality samples, incidents and an Insights page |
| Scale | One DMeet server, one media server, static TURN password | Several instances, a media-node registry, short-lived TURN credentials |

## 3. What Teams, Zoom and Slack do, and what DMeet takes

| Area | Microsoft Teams | Zoom | Slack | DMeet decision |
|---|---|---|---|---|
| Company model | A tenant per company. Users can be guests in other tenants. | An account per company. A user belongs to one account. | A workspace, or an Enterprise Grid org with many workspaces | **A global user with memberships in several companies** (like Teams and Slack). Every user also gets a personal workspace. |
| Roles | Global admin, user, guest | Owner, admin, member, plus custom roles | Primary owner, owner, admin, member, single- and multi-channel guest | `owner`, `admin`, `member`, `guest`. Custom roles later. |
| Profile | Name, title, department, manager, office, phone (from Entra ID) | Name, department, job title, location, phone | Display name, full name, title, pronouns, phone, time zone, custom fields | All of these. Admins define custom fields as JSON. |
| Presence | Available, Busy, Do not disturb, Be right back, Away, Offline. Automatic: In a call, In a meeting, Presenting. A status message with an expiry. | Available, Away, Do not disturb, In a meeting | Active or away, plus a status emoji and text with an expiry, and DND schedules | Automatic presence (`available`, `away`, `in_call`, `in_meeting`, `presenting`, `offline`), a manual override (`busy`, `dnd`, `appear_away`) and a status message with an expiry |
| Chat | 1:1 and group chat (up to 250); channels in teams; replies | Team chat and channels | Channels, DMs, group DMs, threads | 1:1 and group chat, replies (threads) and meeting chat. **Channels in a later phase.** |
| Calls | 1:1 and group calls from chat; a call can grow into a meeting | Phone and meeting calls | Huddles in channels and DMs | Ringing 1:1 and group calls from chat. A call is an `rtc_session` and can turn into a meeting. |
| Meeting ID | A join link, plus a meeting ID and passcode | A meeting ID (numeric), a Personal Meeting ID, a passcode, and a **meeting UUID per instance** | n/a | A public code `abc-defg-hij` per meeting, a personal room per user, and an **`rtc_session` ID per instance**. A numeric ID for phone dial-in later. |
| Lobby | "Who can bypass the lobby": only organizers, invited people, people in my org, everyone | Waiting room with bypass rules; "only authenticated users can join" | n/a | Waiting room, bypass rules and an authentication requirement (see [§9](#9-meeting-options-catalog)) |
| Meeting chat after the meeting | Persists as a chat | "Continuous meeting chat" | Huddle thread | Meeting chat is a stored conversation. Members of the organizer's company keep it; guests see it only during the meeting. |
| Diagnostics | Call Analytics (per call) and the Call Quality Dashboard (trends) | The Dashboard: per-meeting participants, device, network, data center, quality, **leave reason** | n/a | **Meeting Insights:** per-session participants, connections, timeline, quality and **incidents with a suspected cause**. Trends later. |
| Enterprise | Entra ID SSO, provisioning, retention, eDiscovery | SSO, SCIM, managed domains | SAML SSO, SCIM, retention, exports | SSO (SAML/OIDC), SCIM, domain verification, retention and audit log in the enterprise phase |

## 4. Architecture

```
 Web · Desktop (Electron) · Mobile (React Native) · SDK customers' apps
   │ HTTPS REST /v1          │ WSS user socket          │ WSS meeting socket           │ WebRTC (UDP, TCP, TURN)
   ▼                         ▼                          ▼                              ▼
 ┌─────────────┐     ┌──────────────────┐      ┌──────────────────────┐      ┌─────────────────────┐
 │ API service │     │ Realtime: user   │      │ Realtime: meetings   │─WS──►│ StreamHub media     │
 │ (Fastify)   │     │ chat, presence,  │      │ (today's middleware, │      │ nodes (SFU)         │
 │ auth, CRUD, │     │ call ringing     │      │ one node per room)   │◄─evt─│ + event handler     │
 │ insights    │     └────────┬─────────┘      └──────────┬───────────┘      └──────────┬──────────┘
 └──────┬──────┘              │  pub/sub, presence        │ events, telemetry           TURN (coturn)
        │                     ▼                           ▼
        │              ┌──────────────────────────────────────────┐
        ├─────────────►│ Valkey: presence, room→node map, pub/sub, │
        │              │ rate limits, BullMQ job queues            │
        │              └───────────────────┬──────────────────────┘
        ▼                                  ▼
 ┌────────────────────┐            ┌────────────────────────────────────┐
 │ PostgreSQL 18      │◄───────────│ Workers: email, push, calendar sync│
 │ (+ read replica)   │            │ telemetry ingest, incident detector│
 └────────────────────┘            │ retention, file scanning           │
 Object storage (files, avatars)   └────────────────────────────────────┘
```

| Service | Role | Scales by |
|---|---|---|
| **API** (`services/api`, new) | Auth, users, companies, meetings, conversation history, files, calendar, Insights queries. Stateless. | More instances behind a load balancer |
| **Realtime: meetings** (`middleware`, today) | Meeting and call signaling, driving StreamHub, event capture | Rooms spread across nodes; one node owns a room (see [§11](#11-realtime-and-scaling)) |
| **Realtime: user** (new module, same process at first) | One socket per signed-in app: chat delivery, typing, presence, call ringing, notifications | More nodes, fanned out through Valkey pub/sub |
| **Workers** (`services/worker`, new) | Email, push, calendar sync, telemetry batch inserts, incident detection, retention clean-up | More workers per queue |
| **StreamHub nodes** | Media routing (SFU) | A node registry with capacity, placing rooms on the least-loaded node |
| **TURN** | Relaying media for restrictive networks | Regional coturn with short-lived credentials |

**Repository layout.** Everything stays in the monorepo. Shared code goes in packages, following the "share logic, not UI" rule.

```
services/api        new: Fastify REST API
services/worker     new: BullMQ jobs
middleware          today's realtime server (rename to services/realtime in a planned move)
packages/db         new: Drizzle schema, migrations, seeds (used by api, realtime, worker)
packages/contracts  new: zod schemas for REST, the source of the OpenAPI spec (used by api and api-client)
packages/api-client new: typed REST client for web, desktop and mobile (no DOM)
packages/core       the SDK; protocol.ts stays the only realtime contract
```

## 5. Tech stack

| Layer | Choice | Why | Considered |
|---|---|---|---|
| Language and runtime | TypeScript on Node.js 24 LTS (today 22) | One language across SDK, server and apps. The team already works this way. | Go for the realtime gateway at very large scale |
| REST API | **Fastify 5** + zod (type provider) + generated OpenAPI | Fast, schema-first, mature plugins for rate limits, CORS and multipart | NestJS (heavier), Hono (younger ecosystem for this size) |
| Realtime | The existing `ws` server and `dmeet.v1` protocol, extended | Already built and tested. WebSocket only, no long-polling. | Socket.IO (adds its own protocol and fallbacks) |
| Database | **PostgreSQL 18** | Relational data (companies, members, meetings), JSONB settings, partitioning, row-level security, built-in `uuidv7()` | MySQL; a document store loses relational integrity |
| Database access | **Drizzle ORM** + drizzle-kit migrations | TypeScript-first, close to SQL, works with partitioning and raw SQL when needed | Prisma (heavier runtime, weaker for partitioned tables) |
| Cache, presence, pub/sub, queues | **Valkey 8** (Redis-compatible) + **BullMQ** | One fast store for ephemeral state and jobs; BullMQ is the standard Node.js queue | Redis (the same, different license); NATS or Kafka when event volume needs it |
| Auth | **Better Auth** (self-hosted TypeScript library on our Postgres) with organization, two-factor, passkey and SSO plugins | User data stays in our database. Email and password, Google and Microsoft sign-in, MFA, sessions, organizations. | Clerk or Auth0 (hosted, per-user fees), WorkOS (strong SSO and SCIM; could be added only for enterprise), Keycloak (Java, heavy) |
| Passwords and tokens | argon2id; JWT access tokens (15 min, EdDSA) plus rotating refresh tokens (hashed in the database) | Current best practice. The realtime servers check JWTs without a database call. | Sessions held only in the database (a database call per socket) |
| Files | Google Cloud Storage with signed upload and download URLs | Already on Google Cloud; S3-compatible interfaces exist | S3, R2 |
| Email | A transactional provider (Resend, Amazon SES or SendGrid) | Verification, invitations, meeting invites with `.ics` files, digests | |
| Push | FCM (Android and web push), APNs (iOS), including VoIP pushes for calls through CallKit | Required for incoming calls on mobile | |
| Search | Postgres full-text search on messages (check Arabic stemming) | No extra system at first | OpenSearch when search needs grow |
| Analytics (Insights) | Postgres partitioned tables first, then **ClickHouse** past roughly 50M quality rows a day | Start simple, with the same event schema in both | TimescaleDB |
| Observability | OpenTelemetry traces + Prometheus/Grafana + Loki logs + Sentry for app errors | One request ID from app to API to realtime to StreamHub | |
| Hosting | Now: one VM (as today), with Postgres and Valkey installed. Later: Cloud SQL, Memorystore, GKE or Cloud Run for API and workers. Media stays on VMs, which need public IPs and UDP. | Pay for scale only when it's needed | |

## 6. Identity: users, companies, members, guests and participant IDs

```
users (the account, global)
  │ 1..n
  ▼
org_members (the person inside one company: role, title, department)  n..1 ► organizations
  │
  │   joins a meeting or call
  ▼
session_participants  ◄── participant_id: one person in one live session
  │   kind: member | guest | external (SDK end-user) | system (recorder, dial-in later)
  │ 1..n
  ▼
participant_connections  ◄── connection_id: one socket or device attempt (reconnects, second device)
  │ 1..n
  ▼
media (mic, camera, screen tracks, recorded as events)
```

**Yes, DMeet needs its own participant ID, separate from the user ID:**

| Reason | Example |
|---|---|
| Not everyone has an account | Guests join by link; SDK customers' end-users have their customer's ID, not ours |
| One person, many connections | Ravi drops and reconnects three times: that's 1 participant and 3 connections. Insights must show both. |
| Facts at the time of the meeting | Names and roles change later. The participant row keeps the name, email and role as they were. |
| Privacy | A user can be deleted and their participant rows made anonymous, while the meeting statistics stay correct |
| It's the protocol ID already | `ParticipantInfo.id` in `dmeet.v1` becomes the stored `participant_id`, so the apps need no change |

**Rules:**
- One participant per **user** per session. A second device of the same user is a second connection, shown once in the participant list, as Teams does.
- One participant per **guest** join. A reconnect within the resume window keeps it, as `resumeToken` does today.
- An **SDK end-user** is identified by `(org_id, external_user_id)`, taken from the customer's signed join token.

**ID formats:**

| Entity | Format | Exposed |
|---|---|---|
| User, company, member, meeting, conversation, message, call, session, participant, connection | UUIDv7 from Postgres `uuidv7()`: ordered by time, so indexes stay compact | Yes, in the API and protocol |
| Meeting code | `abc-defg-hij` (today's format) | In links |
| Conversation message order | `seq`, a bigint per conversation | Yes, for syncing |
| Invitation, verification, reset, join-ticket secrets | 32 random bytes, stored only as a SHA-256 hash | Only in links and emails |

## 7. Registration and company onboarding

### 7.1 Registration by invitation
Decided 2026-12-09 ([design](../designs/invite-only-registration.md)): there is no self-registration.
1. An account is made only from an invitation link. The link is bound to one email and works for **48 hours** after it is sent; resending makes a new link and the old one stops working. `POST /auth/register` without a valid token answers `invitation-required`.
2. The email of an invitation counts as verified (the person opened a link sent to it).
3. The account always gets a **personal workspace** (`organizations.type = personal`), where the personal room lives, and joins the invitation's company with its role.
4. People who already have an account accept a new invitation signed in, without a second account.
5. Meeting guests are not affected: they join with a display name and a join ticket, without an account ([§7.4](#74-guests)).
6. `REGISTRATION_MODE=open` (self-hosted installs) also lets anyone make an account with just a personal workspace. Companies are still made only by DMeet staff.
7. Later: Google or Microsoft sign-in for an invited email, and abuse protection beyond rate limits.

### 7.2 Companies created by DMeet staff
DMeet staff (`platform_admin`, permission `platform.manage`) create a company on the Platform page with its name and its Super admin's email. The company exists at once, with no owner and nobody in it, and the API makes one **Super admin invitation** (`org_invitations.grants_owner`). Whoever accepts takes `organizations.owner_user_id` and the Admin role, and confirms or edits the company name. Until someone joins, staff can send a new link (the email may change) or withdraw it; after that only the `set-company-owner` script changes the seat. The first staff account on a new server comes from the CLI: `npm run create-account -w @dmeet/api -- <email> --name "<name>" --staff` (the password from `DMEET_ACCOUNT_PASSWORD` or stdin). Later: plan tiers, domain verification for SSO.

### 7.3 How a company adds users

| Method | Like | Flow |
|---|---|---|
| Invite by email | Slack, Teams | The admin enters emails, a role and groups. The invitee gets an email link valid for 48 hours (built: the link is copied until email sending exists); on accepting, they log in or register and become a member. Admins can resend for a fresh 48 hours. |
| Admin creates the user | Zoom | The admin fills in name, email, title and department. The person gets an "activate your account" email to set a password. |
| CSV import | Zoom, Slack | Upload a CSV with email, names, title, department, manager email, employee ID and role. It's validated row by row and processed as a background job with a result report. |
| Domain capture | Slack, Zoom managed domains | Not planned for sign-up: registration is invite-only. "Ask to join" by domain was built and then retired on 2026-12-09; verified domains may come back for SSO |
| SSO just-in-time | Enterprise | The first SSO login creates the user and member (enterprise phase) |
| SCIM 2.0 | Enterprise | The company's identity provider creates, updates and deactivates members automatically (enterprise phase) |

**Removing someone.** Deactivating a member immediately:
- revokes their sessions in that company;
- removes them from live meetings;
- keeps their messages, which show as "deactivated user";
- frees their seat.

Deleting a user follows the privacy process in [§13](#13-security-privacy-and-compliance).

### 7.4 Guests
- **Meeting guests:** no account. They give a display name and an optional email. Each company's policy decides whether guests may join and whether they wait in the lobby. They're stored only as `session_participants(kind = guest)`.
- **Chat guests:** a person with an account invited into one company with the `guest` role. They see only the conversations they're added to, like Slack's single-channel guests. This comes in a later phase.

### 7.5 Sign-in and sessions
- **Sign-in:** password, Google, Microsoft or a magic link, plus TOTP MFA. Passkeys come later. Companies can require MFA or enforce SSO.
- **Tokens:** an access JWT for 15 minutes, plus a refresh token that is rotated on use. Reusing an old refresh token revokes the whole family of tokens.
  - On the web, the refresh token lives in an httpOnly cookie.
  - In desktop and mobile apps, it lives in secure storage behind an adapter in `@dmeet/shared`.
- **Devices:** a "Devices" page lists sessions by device, platform, place and last use, and each can be revoked.
- **Switching companies:** the access token carries the active `org_id`, and the user switches with `POST /v1/session/org`.

## 8. Data model

**Conventions:**
- PostgreSQL 18 with `snake_case` names.
- `id uuid primary key default uuidv7()`.
- Every timestamp is `timestamptz`, and every table has `created_at` and `updated_at`.
- Emails are `citext`.
- Enums are `text` with a `CHECK` constraint, which is easier to migrate than Postgres enums.
- Every company-scoped table has `org_id`, with **row-level security** as a second line of defence behind application checks.
- Settings and other flexible fields are `jsonb`, validated by zod schemas in `packages/contracts` and tagged with a `settings_version`.
- Soft delete (`deleted_at`) is used where history matters.

### 8.1 Users, auth and companies

**`users`**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | `user_id` |
| `email` | citext unique | The sign-in email |
| `email_verified_at` | timestamptz | null until verified |
| `phone_e164`, `phone_verified_at` | text, timestamptz | Optional; used for MFA by SMS later |
| `display_name` | text | Shown in chats and meetings |
| `first_name`, `last_name` | text | |
| `pronouns` | text | Like Slack and Teams |
| `avatar_file_id` | uuid → `files` | |
| `locale` | text | `en` or `ar` |
| `timezone` | text | IANA name, for example `Asia/Kolkata` |
| `time_format` | text | `12h` or `24h`; null means take it from the locale |
| `status` | text | `pending_verification`, `active`, `suspended`, `deactivated` |
| `personal_org_id`, `last_active_org_id` | uuid → `organizations` | |
| `settings` | jsonb | Theme, default mic and camera, notification preferences |
| `last_login_at`, `last_seen_at` | timestamptz | `last_seen_at` is written from Valkey every few minutes |
| `deletion_requested_at`, `deleted_at` | timestamptz | Privacy deletion flow |

**Auth tables** (Better Auth's tables, extended with our columns):
- `auth_accounts`: sign-in methods.
  - Columns: `user_id`, `provider` (`password`, `google`, `microsoft`, later `saml:<id>` or `oidc:<id>`), `provider_account_id`, and `password_hash` (argon2id, password only).
  - Unique on `(provider, provider_account_id)`.
- `auth_sessions`: one row per signed-in device.
  - Identity and token columns: `user_id`, `active_org_id`, `refresh_token_hash`, `family_id`.
  - Device columns: `device_name`, `platform` (`web`, `desktop`, `ios`, `android`), `user_agent`, `ip_hash`, `ip_country`.
  - Time columns: `last_used_at`, `expires_at`, `revoked_at`, `revoke_reason`, `mfa_verified_at`.
- `mfa_factors`:
  - Columns: `user_id`, `type` (`totp`, `webauthn`, `recovery_codes`), `secret_encrypted` (or `public_key` for WebAuthn), `label`, `last_used_at`.
- `verification_tokens` (built 2026-12-17, migration 0005, [design](../designs/passwords-and-email.md)): one-time links sent by email.
  - Columns: `user_id`, `purpose` (`reset_password` only, for now), `token_hash` (unique), `expires_at`, `created_at`. One row per person and purpose: a newer link replaces the older one, and using it deletes the row.

**`organizations`**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | `org_id` |
| `type` | text | `personal` or `company` |
| `name`, `slug` | text; `slug` unique | The slug appears in URLs and the admin console |
| `logo_file_id` | uuid → `files` | |
| `website`, `industry`, `size_range`, `country` | text | Collected at company sign-up |
| `default_locale`, `default_timezone` | text | |
| `plan` | text | `free`, `pro`, `business`, `enterprise` |
| `seat_limit` | int | null means unlimited |
| `billing_customer_id` | text | The billing provider's ID, later |
| `status` | text | `trial`, `active`, `suspended`, `closed` |
| `trial_ends_at` | timestamptz | |
| `data_region` | text | `asia-south1` today; data residency later |
| `settings` | jsonb | Company **policies**: sign-in methods, MFA required, SSO enforced, guest access, external chat, meeting defaults and locks, retention |
| `created_by_user_id` | uuid → `users` | |
| `owner_user_id` | uuid → `users` | The Super admin seat (built 2026-12-09): one per company, null only when it needs restoring. Personal workspaces have their owner here too |

**`org_members`** (`member_id`)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | `member_id` |
| `org_id`, `user_id` | uuid | Unique on `(org_id, user_id)` |
| `role_id` | uuid → `org_roles` (on delete restrict) | The member's one role (built 2026-12-09) |
| `role` | text, nullable | Legacy (`owner`, `admin`, `member`, `guest`), still written for one release; migration 0006 drops it |
| `status` | text | `invited`, `active`, `suspended`, `deactivated` |
| `title`, `department`, `office_location`, `work_phone` | text | Directory fields |
| `employee_id` | text | Unique per company when set |
| `manager_member_id` | uuid → `org_members` | Org chart |
| `custom_fields` | jsonb | Fields the admin defines, like Slack's custom profile fields |
| `source` | text | `signup`, `invite`, `admin`, `csv`, `domain`, `sso`, `scim` |
| `invited_by_member_id` | uuid | |
| `joined_at`, `deactivated_at`, `deactivated_by_member_id` | | |

**`org_roles`** (built 2026-12-09, [design](../designs/employee-accounts-and-roles.md))

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `org_id` | uuid → `organizations` | |
| `key` | text | `admin` or `employee` for the built-in roles, null for custom ones; unique per company |
| `name`, `description` | text | Name unique per company, ignoring case; built-in names are shown translated |
| `permissions` | text[] | Company permissions; Admin's are computed (every permission), so its stored list is ignored |
| `created_by_user_id`, `updated_at` | | `updated_at` is the edit-conflict check |

At most 50 custom roles a company. A role people hold can't be deleted until they're moved (`?reassignTo`).

**Supporting tables:**
- `org_domains` (built 2026-12-09, retired the same day with invite-only registration; nothing uses it, and migration 0006 drops it):
  - Columns: `org_id`, `domain`, `join_mode` (`off`, `request`; `auto` waits for DNS verification), `verification_token`, `verified_at` (both unused in v1), `created_by_user_id`.
  - Unique on `(org_id, domain)`; at most 10 a company. An admin may add only their own email's domain, never a public mail domain.
- `org_join_requests` (built 2026-12-09, retired with `org_domains`; dropped in migration 0006): "Ask to join".
  - Columns: `org_id`, `user_id`, `status` (`pending`, `approved`, `declined`, `cancelled`), `decided_by_user_id`, `decided_at`, `role_id` given on approval.
  - One pending request per `(org_id, user_id)`; at most 5 pending per person; 7 days after a decline before asking again; deleted 90 days after the decision.
- `org_invitations`:
  - Columns: `org_id`, `email`, `role_id` (the legacy `role` goes with migration 0006), `group_ids`, `invited_by_member_id`, `invited_by_user_id` (DMeet staff, for a Super admin invitation), `grants_owner`, `token_hash`, `message`, `status` (`pending`, `accepted`, `revoked`, `expired`), `expires_at`, `accepted_by_user_id`, `accepted_at`.
  - One pending invitation per `(org_id, email)`, and one pending Super admin invitation per company. Every invitation lasts 48 hours.
- `org_groups`: departments or teams for the directory and bulk actions.
  - Columns: `org_id`, `name`, `kind` (`department`, `team`), `parent_group_id`.
  - The membership table `org_group_members` holds `(group_id, member_id)`.
- `api_apps`: an SDK customer's apps. Columns: `org_id`, `name`, `environment` (`live`, `test`), `allowed_origins`.
- `api_keys`: Columns: `app_id`, `key_prefix`, `key_hash`, `scopes`, `last_used_at`, `revoked_at`.
- `audit_logs`, partitioned by month:
  - Who: `org_id`, `actor_type` (`user`, `system`, `api_key`, `support`), `actor_id`.
  - What: `action` (for example `member.invited` or `meeting.settings.updated`), `target_type`, `target_id`, `metadata`.
  - From where: `ip_hash`, `user_agent`, `created_at`.

### 8.2 Meetings

The three meeting levels mirror Zoom's "meeting ID vs meeting UUID":
- **Meeting:** what's scheduled, with its code and settings.
- **Occurrence:** one date of a recurring meeting.
- **Session** (`rtc_session`): one actual live run. An occurrence can have several sessions if it ends and is started again.

**`meetings`**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `org_id` | uuid | |
| `code` | text unique | `abc-defg-hij`, the join link |
| `type` | text | `instant`, `scheduled`, `recurring`, `personal_room` (one per user, like Zoom's PMI) |
| `title`, `description` | text | Topic and agenda |
| `owner_user_id` | uuid | The organizer, who can be changed |
| `created_by_user_id` | uuid | |
| `start_at`, `duration_min`, `timezone` | timestamptz, int, text | null start means instant or "no fixed time" |
| `recurrence_rule` | text | An RFC 5545 RRULE, for example `FREQ=WEEKLY;BYDAY=MO,WE;COUNT=10` |
| `recurrence_until` | timestamptz | Lets queries skip ended series |
| `status` | text | `scheduled`, `live`, `ended`, `cancelled` |
| `passcode_encrypted` | bytea | Encrypted, not hashed, because hosts must be able to see it |
| `settings`, `settings_version` | jsonb, int | Meeting options ([§9](#9-meeting-options-catalog)) |
| `conversation_id` | uuid → `conversations` | The meeting chat |
| `cancelled_at`, `deleted_at` | timestamptz | |

Indexes: `(org_id, start_at)`, `(owner_user_id, start_at)`, `(updated_at)` (the worker's policy resync), and a unique `(owner_user_id) WHERE type = 'personal_room'`: one personal room per person, owned by them alone (no co-owners). The room's `org_id` is always the owner's personal workspace, never a company.

**Supporting tables:**
- `meeting_occurrences`: exceptions to a recurrence only. Occurrences are expanded from the RRULE in code.
  - Columns: `meeting_id`, `original_start_at`, `start_at`, `duration_min`, `status` (`moved`, `cancelled`), `title_override`, `settings_override`.
- `meeting_hosts`: Columns: `meeting_id`, `user_id`, `role` (`co_organizer`, `alternative_host`, `presenter`), `added_by`. Alternative hosts can start the meeting, as in Zoom; co-organizers come from Teams.
- `meeting_invitees` (built 2026-12-09 with `meeting_id`, `email`, `user_id`, `added_by_user_id`; the rest come with the calendar):
  - Columns: `meeting_id`, `user_id` or `email`, `display_name`, `attendance` (`required`, `optional`), `response` (`needs_action`, `accepted`, `declined`, `tentative`), `responded_at`, `invite_sent_at`.
  - Unique on `(meeting_id, email)`; at most 500 a meeting. `user_id` is set only for a colleague in the meeting's company when added. Rows with no `user_id` are deleted 365 days after the meeting.
- **Later:** `meeting_registrants` (Zoom registration, with questions and approval), `meeting_templates`, `breakout_plans`, `polls`.

### 8.3 Live sessions and participants (shared by meetings and calls)

**`rtc_sessions`** (one live run of a meeting or call)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | The instance ID that Insights opens |
| `org_id` | uuid | |
| `kind` | text | `meeting` or `call` |
| `meeting_id`, `occurrence_start_at`, `call_id` | | Exactly one of meeting or call |
| `realtime_node`, `media_node`, `media_room_id`, `region` | text | Where it ran, for blaming the server side when needed |
| `started_at`, `ended_at` | timestamptz | |
| `end_reason` | text | `host_ended`, `all_left`, `empty_timeout`, `media_server_lost`, `server_restart`, `error` |
| `started_by_participant_id` | uuid | |
| `peak_participants`, `total_participants` | int | |
| `effective_settings` | jsonb | The resolved settings at start, plus any changes recorded as events |
| `health_score` | smallint | 0 to 100, computed when the session ends |

**`session_participants`** (`participant_id`)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | **`participant_id`**, the same as `ParticipantInfo.id` in the protocol |
| `rtc_session_id`, `org_id` | uuid | |
| `kind` | text | `member`, `guest`, `external`, `system` |
| `user_id`, `member_id` | uuid null | For members |
| `external_user_id` | text null | For SDK customers' end-users |
| `display_name`, `email` | text | **Snapshots** at join time |
| `role_at_join`, `final_role` | text | `host`, `cohost`, `participant` |
| `join_method` | text | `link`, `calendar`, `chat`, `call_ring`, `sdk` |
| `waiting_since`, `admitted_at`, `admitted_by_participant_id`, `denied_at` | | Lobby history |
| `first_joined_at`, `last_left_at`, `total_duration_sec` | | |
| `leave_reason` | text | See [§10.5](#105-leave-reasons) |
| `removed_by_participant_id` | uuid | |
| `connection_count`, `rejoin_count` | int | |
| `quality_summary` | jsonb | Average and worst loss, jitter, RTT, minutes of poor quality, an estimated audio quality score (MOS) |
| `had_incident` | boolean | |

A unique `(rtc_session_id, user_id) WHERE user_id IS NOT NULL` enforces one participant per user per session.

**`participant_connections`** (`connection_id`)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | `connection_id` |
| `participant_id`, `rtc_session_id` | uuid | |
| `realtime_node`, `media_node` | text | |
| `opened_at`, `closed_at` | timestamptz | |
| `close_reason`, `ws_close_code` | text, int | For example `1006` means an abnormal drop and `1001` means going away |
| `platform`, `os`, `os_version`, `browser`, `browser_version`, `device_model` | text | From the SDK and user agent |
| `app_version`, `sdk_version` | text | |
| `network_type` | text | `wifi`, `ethernet`, `cellular`, `unknown` (Network Information API, where available) |
| `ip_hash`, `geo_country`, `geo_city`, `isp_asn` | text, int | No raw IP is stored |
| `ice_local_type`, `ice_remote_type`, `transport`, `turn_server` | text | `host`, `srflx`, `relay`; `udp`, `tcp`, `tls`. Shows whether TURN was needed. |
| `publisher_handle`, `subscriber_handle` | bigint | StreamHub handle IDs, for matching media server events |

### 8.4 Messaging

**`conversations`**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `org_id` | uuid | |
| `type` | text | `direct` (1:1), `group`, `meeting`; `channel` later |
| `title`, `avatar_file_id` | | For groups |
| `direct_key` | text unique | Sorted pair of user IDs; prevents duplicate 1:1 chats |
| `meeting_id` | uuid | For meeting chats |
| `created_by_user_id` | uuid | |
| `last_seq`, `last_message_at` | bigint, timestamptz | `last_seq` is incremented atomically per new message |
| `member_count` | int | |
| `settings` | jsonb | Who can add members, whether external people are allowed, history sharing |
| `archived_at`, `deleted_at` | timestamptz | |

**`conversation_members`** (primary key `(conversation_id, user_id)`)

| Column | Type | Notes |
|---|---|---|
| `role` | text | `owner`, `admin`, `member` |
| `joined_at`, `left_at`, `added_by_user_id` | | |
| `history_from_seq` | bigint | What history a new member sees: none, the last N days, or everything (Teams lets you choose) |
| `last_read_seq`, `last_read_at` | bigint, timestamptz | Unread count = `last_seq - last_read_seq`. Read receipts are a pointer, not a row per message. |
| `notify_level`, `muted_until` | text, timestamptz | `all`, `mentions`, `none` |
| `pinned_at`, `hidden_at` | timestamptz | |

Index `(user_id) INCLUDE (conversation_id)` builds the chat list.

**`messages`**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | uuidv7 |
| `conversation_id`, `org_id` | uuid | |
| `seq` | bigint | Unique on `(conversation_id, seq)`. Gives gap-free ordering and **sync since a sequence number** after being offline. |
| `sender_user_id` / `sender_participant_id` | uuid | Participant only for guests in meeting chat |
| `type` | text | `text`, `system` (joined, renamed), `call` (call summary), `meeting` (meeting started or ended), `file` |
| `body`, `body_format` | text | `plain` or `markdown` |
| `mentions` | jsonb | User IDs, `@everyone` |
| `reply_to_message_id` | uuid | The thread root |
| `thread_reply_count`, `thread_last_reply_at` | int, timestamptz | Stored on the root message |
| `client_message_id` | uuid | Unique per sender. Makes retries **idempotent**, so a resend never duplicates. |
| `metadata` | jsonb | Link previews, call duration |
| `edited_at`, `deleted_at` | timestamptz | A delete keeps the row but clears the body |
| `search` | tsvector, generated | GIN index |

Indexes: `(conversation_id, seq DESC)`.

**Supporting tables:**
- `message_reactions`: `(message_id, user_id, emoji)`.
- `message_attachments`: `(message_id, file_id, position)`.
- `files`:
  - What: `org_id`, `uploader_user_id`, `file_name`, `mime_type`, `size_bytes`, `sha256`, `width`, `height`, `duration_sec`.
  - Where: `storage_key`, `thumbnail_key`, `preview_key`.
  - State: `status` (`uploading`, `ready`, `blocked`, `failed`), `scan_status` (`pending`, `clean`, `infected`), `upload_expires_at`, `completed_at`, `deleted_at`.

### 8.4.1 File uploads

**Files go over the REST API, never over a socket. A message carries a `file_id`, never a URL.**

The app uploads straight to object storage with a signed URL, so the API server never carries file bytes. Slack and Teams work the same way.

```
App                                API                               Storage (GCS)          Worker
 │ POST /v1/files/upload-url        │                                    │                      │
 │ {name, type, size, purpose} ───► │ check size limit, plan, access     │                      │
 │                                  │ insert files (status=uploading)    │                      │
 │ ◄─ {fileId, uploadUrl, expires}  │ sign an upload URL (15 min)        │                      │
 │ PUT file bytes (resumable) ──────┼──────────────────────────────────► │                      │
 │ POST /v1/files/{id}/complete ──► │ check the object exists, size, type│                      │
 │                                  │ status=ready, queue a scan job ────┼────────────────────► │ virus scan, thumbnail,
 │ ◄─ {file}                        │                                    │                      │ image size, preview
 │ chat.send {…, attachments:[fileId]} over the user socket                                     │ infected → status=blocked
```

- **Sending:** `chat.send { conversationId, clientMessageId, body, attachments: [fileId] }`. The server accepts only files that the sender uploaded and that are `ready`.
- **Opening:**
  - The app asks `GET /v1/files/{id}/download-url`.
  - The server checks that the person can still see a message or meeting holding the file.
  - It then returns a signed link that works for about 5 minutes.
  - Thumbnails work the same way, with links cached for longer.
- **While scanning:** the file shows as "Scanning…" and can't be opened. If it's infected, it shows as "Blocked", and the uploader and company admins are told.
- **Large files:** GCS resumable uploads, so a dropped connection carries on where it stopped. This matters on mobile. The size limit is set per plan, for example 100 MB free and 2 GB business.
- **Clean-up:** a nightly job removes:
  - uploads never completed within 24 hours;
  - files never attached to a message;
  - files whose messages were deleted;
  - files past the company's retention period.
- **The same flow serves every upload:** avatars, company logos, chat files, CSV imports and, later, recordings. Each upload's `purpose` decides its limits and who may open it.

**Why a `file_id` and not a URL:**

| Passing a URL | Passing a `file_id` |
|---|---|
| Anyone with the link can open it, even after leaving the company | Access is checked on every open, and the link expires in minutes |
| Breaks if storage or the domain changes | Storage can move freely |
| Can't be blocked if the scan finds a virus | Blocked until the scan is clean |
| Deleting the message or a retention rule leaves the file reachable | Deleting really removes it |

### 8.5 Calls
- `calls`:
  - Who and what: `org_id`, `conversation_id`, `media` (`audio`, `video`), `scope` (`one_to_one`, `group`), `initiator_user_id`, `rtc_session_id`.
  - Lifecycle: `state` (`ringing`, `active`, `ended`), `started_at`, `answered_at`, `ended_at`.
  - Outcome: `end_reason` (`completed`, `missed`, `declined`, `cancelled`, `busy`, `no_answer`, `failed`), `duration_sec`.
- `call_participants`:
  - Columns: `call_id`, `user_id`, `invited_at`, `ring_state` (`ringing`, `accepted`, `declined`, `missed`, `busy`, `cancelled`), `responded_at`, `responded_platform`, `participant_id` (set once joined).
- Each call also writes a `type = call` message to its conversation, for example "Missed call" or "Call ended · 12 min".

### 8.6 Presence, status and notifications
- **Presence lives in Valkey, not Postgres.**
  - `presence:{user_id}` is a hash of `connection_id → state`, with a 30-second heartbeat and expiry.
  - The overall state is computed: `in_meeting` or `presenting` beats `in_call`, which beats `available`, which beats `away`. A manual override wins.
  - Changes go out over pub/sub to the people who can see that user.
- `user_status`: `user_id`, `emoji`, `text`, `expires_at`, `availability_override` (`busy`, `dnd`, `appear_away`), `dnd_until`.
- `notifications` (the in-app feed): `user_id`, `org_id`, `type`, `actor_user_id`, `entity_type`, `entity_id`, `payload`, `read_at`.
- `push_devices`: `user_id`, `session_id`, `platform` (`webpush`, `fcm`, `apns`, `apns_voip`), `token`, `app_version`, `last_used_at`, `disabled_at`.

### 8.7 Calendar
- **Invitations work with every calendar** without signing in: email with an `.ics` file (`METHOD:REQUEST`, `UID` = meeting ID, `SEQUENCE` increased on updates).
- `calendar_connections`:
  - Account: `user_id`, `provider` (`google`, `microsoft`), `account_email`, `scopes`.
  - Tokens: `access_token_encrypted`, `refresh_token_encrypted`, `expires_at`.
  - Sync: `sync_state` (Google sync token or Microsoft Graph delta link, plus the watch or subscription ID and its expiry), `status`.
- `calendar_event_links`: `meeting_id`, `connection_id`, `external_calendar_id`, `external_event_id`, `ical_uid`, `etag`, `last_synced_at`.
- With a connected calendar:
  - DMeet creates and updates events in it.
  - Busy times feed presence ("In a meeting").
  - Other calendars' events can carry a DMeet link.

### 8.8 Meeting Insights tables
- `rtc_events`:
  - Columns: `id`, `rtc_session_id`, `org_id`, `occurred_at` (server time), `client_ts` plus `clock_offset_ms`, `source` (`server`, `client`, `media`, `infra`), `type`, `severity`, `participant_id`, `connection_id`, `target_participant_id`, `payload jsonb`.
  - Partitioned by month on `occurred_at`. Index `(rtc_session_id, occurred_at)`.
- `quality_samples`: see [§10.4](#104-quality-samples). Partitioned by day, with 14 days of raw data. Rolled up into `quality_minutes`, which is kept as long as events.
- `session_incidents`: see [§10.6](#106-finding-what-caused-a-failure).

## 9. Meeting options catalog

**How settings are resolved:** `platform default → company policy → user default → this meeting → live change by a host`.
- A company policy can **lock** a value, for example "waiting room always on", like Zoom's locked settings.
- The resolved values are stored on the session (`effective_settings`), and later changes are recorded as events. Insights can then show which rules applied.
- **Enforced on the server:** every option that grants or limits access (lobby, authentication, passcode, sharing, chat) is checked in the server, never only in the app.

Columns: **Z** = Zoom, **T** = Teams. **v1** = the meetings phase; **later** = after it.

| Group | Option | Values | Default | Like | When |
|---|---|---|---|---|---|
| Basics | Title, description (agenda) | text | "{name}'s meeting" | Z, T | v1 |
| | Start, duration, time zone | | now, 30 min, user's zone | Z, T | v1 |
| | Recurrence | daily, weekly, monthly, custom RRULE, no fixed time; ends on a date or after N times | none | Z, T | later |
| | Meeting code | generated, or personal room | generated | Z (PMI) | v1 (personal room later) |
| Access | Passcode | off, or on with a value; option to embed it in the link | on, embedded | Z | v1 |
| | Waiting room (lobby) | on, off | on | Z, T | v1 (exists) |
| | Who skips the lobby | only organizers and co-organizers; invited people; people in my company; everyone | people in my company | T | v1 |
| | Who can join | anyone with the link; signed-in DMeet users; my company only; my company plus allowed domains | anyone (guests wait in lobby) | Z ("authenticated users"), T | v1 |
| | Allowed or blocked domains | list | empty | Z | later |
| | Join before host | off, or on (anytime, or N minutes before) | on, anytime | Z | v1 |
| | Lock when the meeting starts | on, off | off | Z | v1 (lock exists) |
| | Removed people may rejoin | on, off | off | Z | v1 |
| | Maximum participants | number, capped by plan | plan limit | Z, T | v1 |
| Roles | Co-organizers or co-hosts in advance | user list | none | T, Z | v1 |
| | Alternative hosts (can start) | user list | none | Z | v1 |
| | Who can present (share screen) | everyone; my company; specific people; only hosts | everyone | T, Z | v1 |
| | When the host leaves | hand over automatically (as today); end after N minutes | hand over | Z | v1 |
| Audio and video at entry | Host video | on, off | on | Z | v1 |
| | Participant video | on, off | on | Z | v1 |
| | Mute on entry | off; on; on when more than N people | on above 5 | Z, T | v1 |
| | Participants may unmute themselves | on, off | on | Z, T ("allow mic") | v1 |
| | Participants may start video | on, off | on | Z, T ("allow camera") | v1 |
| Sharing | Several people share at once | on, off | off | Z | later |
| | Share computer audio | on, off | on | Z | v1 (exists) |
| Chat | Meeting chat | on; in-meeting only; off | on | T | v1 |
| | Who can chat with whom | no one; hosts only; everyone publicly; everyone publicly and privately | publicly and privately | Z | v1 (private chat exists) |
| | Keep chat after the meeting | on, off | on for company members | Z (continuous chat), T | v1 |
| | Files in chat | on, off | on | Z, T | later (needs files) |
| Engagement | Reactions | on, off | on | Z, T | v1 (exists) |
| | Raise hand | on, off | on | Z, T | v1 (exists) |
| | Rename themselves | on, off | on | Z | v1 |
| | Focus mode (only hosts see everyone's video) | on, off | off | Z | later |
| | Polls, Q&A, whiteboard, breakout rooms (pre-assigned) | | off | Z, T | later |
| Recording and AI | Record automatically, who can record, consent notice | | off | Z, T | later |
| | Live captions, transcript, meeting summary | | off | Z, T | later |
| Notifications | Join and leave sounds | on, off | off | T | v1 |
| | Tell the organizer when someone waits and no host is in the meeting | email, push | push | Z | v1 |
| Invitations | Invitees (required or optional), email invites with `.ics`, reminder N minutes before | | 10 min | Z, T | v1 (calendar sync later) |
| | Registration with approval and questions | | off | Z (webinars) | later |
| After the meeting | Attendance report for the organizer | on, off | on | T | v1 (from Insights) |

## 10. Meeting Insights page

### 10.1 What it answers
- **Who** joined, when, from which device and network, for how long, and why they left.
- **What failed**, for whom, when, and the **most likely cause**:
  - one person's network, device or CPU;
  - a firewall blocking UDP;
  - TURN;
  - the media server or the DMeet server;
  - a deploy;
  - load added when someone joined or started sharing.
- **Whether failures are linked** to someone joining or leaving, a host action, or several people dropping together.
- **How good the call was** over time, per person and per direction.

Teams' Call Analytics and Zoom's Dashboard answer most of this; DMeet adds automatic cause detection.

### 10.2 Where the data comes from

| Source | How it's collected | Examples |
|---|---|---|
| **DMeet server** (realtime) | Written by the server as things happen (sent through a queue so the media path never waits) | Join, lobby, admit, role change, mute by host, remove, leave, socket close codes, subscription failures, media session lost |
| **StreamHub** (the media server) | Its WebSockets event handler is enabled and sends events to the realtime node, which matches them to participants by handle ID | ICE state, DTLS state, "webrtcup", whether media is arriving, slow-link (NACK) bursts, handle errors and hangups |
| **SDK in the app** | New `telemetry` messages on the meeting socket, batched every 30 seconds and kept in a buffer while offline | `getStats()` quality, device errors (`NotAllowedError`, `NotReadableError`…), network changes, tab hidden or shown, uncaught errors, ICE candidate types |
| **Infrastructure** | Deploy scripts and node start-up write events | DMeet server restarts, deploys, media node restarts |

### 10.3 Event types

| Group | Types |
|---|---|
| Session | `session.started`, `session.ended`, `settings.changed`, `meeting.locked`, `meeting.unlocked`, `waiting_room.toggled` |
| Participant | `participant.join_requested`, `participant.waiting`, `participant.admitted`, `participant.denied`, `participant.joined`, `participant.resumed`, `participant.left`, `participant.removed`, `participant.role_changed`, `participant.renamed` |
| Connection | `connection.opened`, `connection.auth_failed`, `connection.closed` (with close code), `connection.heartbeat_timeout`, `connection.network_changed` |
| Media setup | `media.device_error`, `media.publish_started`, `media.publish_failed`, `media.webrtc_up`, `media.ice_state`, `media.ice_failed`, `media.dtls_failed`, `media.ice_restart`, `media.subscribe_failed`, `media.no_media` (media stopped arriving), `media.slow_link`, `media.relay_used` |
| Media actions | `media.mic_muted`, `media.mic_unmuted`, `media.camera_off`, `media.camera_on` (with `by`: self or host), `media.screen_share_started`, `media.screen_share_stopped` |
| Quality (derived) | `quality.degraded`, `quality.recovered`, `quality.cpu_limited`, `quality.bandwidth_limited` |
| Server and infrastructure | `media_server.session_lost`, `media_server.handle_error`, `media_server.disconnected`, `realtime.node_restarted`, `deploy.started`, `deploy.finished` |
| App | `client.error`, `client.hidden`, `client.visible`, `client.offline`, `client.online` |

### 10.4 Quality samples
- The SDK reads `getStats()` every 10 seconds and sends 30-second aggregates (minimum, average, maximum).
- There is one row per participant, direction, media type and, when receiving, the remote participant.

| Field | Meaning |
|---|---|
| `rtc_session_id`, `participant_id`, `connection_id`, `remote_participant_id` | Who; for received streams, from whom |
| `window_start`, `window_sec` | |
| `direction`, `media` | `send` or `recv`; `audio`, `video`, `screen` |
| `bitrate_kbps`, `packet_loss_pct`, `jitter_ms`, `rtt_ms` | Network |
| `fps`, `width`, `height`, `freeze_count`, `freeze_ms` | Video |
| `concealment_pct`, `audio_level_avg` | Audio |
| `quality_limitation` | `none`, `cpu`, `bandwidth`, `other` (from WebRTC stats) |
| `available_out_kbps`, `available_in_kbps` | The bandwidth estimate |
| `mos_estimate` | An estimated audio quality score from loss, jitter and RTT |

**Thresholds for "poor"** (starting values, adjustable; similar to Teams' poor-call limits):
- **Audio:** loss above 10%, jitter above 30 ms, RTT above 500 ms, or concealment above 7%.
- **Video:** fps below 10 for 30 seconds, or a freeze longer than 3 seconds.

**Volume:** about 4 rows per participant every 30 seconds, roughly 480 per participant-hour. At 10,000 participant-hours a day that's about 4.8M rows a day. Postgres with daily partitions handles this; move to ClickHouse past roughly 50M rows a day.

### 10.5 Leave reasons
These are modelled on Zoom's leave reasons, and each one is recorded on the participant and the connection:

| Group | Reasons |
|---|---|
| By choice | `left` |
| Host or policy | `host_ended`, `removed_by_host`, `denied_entry`, `meeting_locked`, `lobby_timeout`, `auth_expired` |
| Network or media | `network_lost` (socket closed abnormally, then no resume in time), `ice_failed`, `media_server_failure` |
| Server | `server_restart` |
| App | `app_closed` (tab or app closed: socket close 1001), `app_backgrounded` (mobile OS stopped the app), `app_error` |
| | `unknown` |

### 10.6 Finding what caused a failure

A **detector** in a worker reads each session's events and quality samples:
- **live**, a few seconds behind;
- **again when the session ends**, as the final verdict.

It writes `session_incidents`.

**How it works:** for every failure (a drop, a failed join, poor quality lasting 30 seconds or more), it looks at a window from 60 seconds before to 10 seconds after, then applies these rules in order:

| Pattern in the window | Suspected cause | Confidence |
|---|---|---|
| A deploy or node restart event, and at least half the people (at least 2) disconnect within 10 seconds | `deployment` or `server_restart` | high |
| Most people on the same media node drop together, with no deploy | `media_server` | high |
| Most people drop, the media server is fine, but the realtime node closed its sockets | `signaling_server` | high |
| Only this person; the socket closed abnormally (1006); their loss or RTT rose, or bandwidth fell by more than 60%, beforehand | `client_network` | high |
| ICE failed; only host or server-reflexive candidates were tried (UDP blocked, no relay) | `firewall_needs_turn` | high |
| ICE failed while relaying; TURN allocation errors | `turn_server` | high |
| Bandwidth-limited or more loss **within 30 seconds after another person joined, turned on video or started sharing** | `load_after_join` (with `related_participant_id`) | medium |
| Ongoing `quality_limitation = cpu` and falling fps | `client_cpu` | medium |
| `media.device_error`: `NotAllowedError` | `permission_denied` | high |
| `media.device_error`: `NotReadableError` | `device_in_use` (another app holds the camera) | high |
| `client.hidden` on mobile, then the disconnect | `app_backgrounded` | medium |
| `client.error` just before the disconnect | `app_error` | medium |
| Removed, denied or locked out | `host_action` (recorded, not counted as a failure) | high |
| Nothing matches | `unknown` | low |

**`session_incidents`** columns:
- What and when: `rtc_session_id`, `org_id`, `type` (`participant_drop`, `join_failure`, `media_failure`, `poor_quality`, `mass_disconnect`, `device_error`), `severity`, `started_at`, `ended_at`.
- Who: `affected_participant_ids uuid[]`, `related_participant_id`.
- Why: `suspected_cause`, `confidence`, `trigger_event_id`.
- Proof: `evidence` (the event IDs and metric values used), `summary_key` and `summary_params` (localized text).
- Versioning: `detector_version`, so incidents can be recomputed when the rules improve.

Example result: *"Ravi dropped at 10:42:13. 4 seconds earlier Priya started sharing her screen. Ravi's incoming bandwidth fell from 2.1 Mbps to 0.3 Mbps and loss rose to 18%. Likely cause: Ravi's network couldn't carry the extra stream (medium confidence)."*

### 10.7 Page layout

```
┌ Meeting Insights · "Weekly sync" · 5 Dec 2026 10:00–10:47 · 6 people · health 72/100 · 2 incidents ┐
│ [Summary] [Timeline] [Participants] [Incidents] [Events] [Quality]                    Live ● / Ended │
├──────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ People in meeting  ▁▂▄▆▆▆▆▅▆▆▆▆▃▆▆▆                                                                │
│ Timeline   10:00      10:10      10:20      10:30      10:40                                          │
│  Ashok (host) ████████████████████████████████████████████████  🖥 shared 10:12–10:20                 │
│  Priya        ░░████████████████████████████████████████████                                          │
│  Ravi             ██████████████████▓▓▓✕ ████████████  ✕ = network_lost, rejoined                    │
│  Guest: Sam   ⧗lobby 2m ████████████                                                                │
│  ⚠ 10:42 Ravi dropped: client_network after Priya started sharing (medium)                          │
├──────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Participants: name · role · joined/left · duration · device · network · TURN? · quality · leave reason│
│ Events: filter by person, type, severity, source; jump to a time on the timeline                    │
│ Quality: loss / jitter / RTT / bitrate / fps per person and direction, with events marked             │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Session list:** filter by date, organizer, meeting, health, incident cause and people. Sort by worst first.
- **Drill-down per person:** each connection with device, network, ICE path (direct or relayed) and close code, plus quality charts.
- **Live mode:** open sessions update every few seconds over the user socket.
- **Attendance report:** a simple version of the participants tab for organizers (like Teams), exportable as CSV.
- **Later:** company-wide trends (like Teams' Call Quality Dashboard), for example poor-call rate by network, ISP, office or app version.

### 10.8 Access, privacy and retention
- **Who can see it:**
  - The organizer and co-organizers see their own sessions.
  - Company admins see all of their company's sessions.
  - DMeet support sees them only with an audited, time-limited grant.
- **Personal data:**
  - Raw IP addresses are never stored, only a hash, country, city and ISP.
  - Device labels are stored as kinds ("USB camera"), not serial numbers.

| Data | Default retention |
|---|---|
| Raw quality samples | 14 days |
| Per-minute quality rollups, events, incidents | 13 months; configurable by plan |
| Sessions, participants, connections | As long as the meeting exists. Anonymized when a user is deleted. |

## 11. Realtime and scaling

### 11.1 Two sockets per app, at most

Each app uses **one socket for everything outside a live meeting**. It opens a **second socket only while in a meeting or call**. Chat doesn't get its own socket.

| Socket | Open when | Carries | Lands on |
|---|---|---|---|
| **User socket** `/ws/user` (protocol `dmeet.user.v1`) | Always, from sign-in to sign-out | Chat, typing, read state, presence, call ringing, notifications | Any realtime node |
| **Meeting socket** `/ws` (today's, `dmeet.v1`) | Only while in a meeting or call | Join, lobby, media setup, host controls, meeting chat, telemetry | The node that **owns the room** |

**Why chat, presence and ringing share one socket:** they all go to the same person, on whatever devices they have open. A socket per feature would only add connections, sign-in checks and reconnects.

**Why the meeting socket stays separate:**
- **Every meeting runs on one node.** Its live state is in that node's memory, as today, so the meeting socket must reach that node. The user socket can go anywhere. Merging them would mean forwarding meeting traffic between nodes.
- **Guests and SDK end-users have no account.** They only ever open the meeting socket, exactly as today.
- **Failures stay contained.** A meeting socket problem doesn't cut someone off from chat, and a burst of chat traffic doesn't delay meeting signaling.
- **The cost is small:** one extra connection while in a meeting. Teams and Slack also keep chat and calls on separate connections.

**Meeting chat** keeps going over the meeting socket, so guests can use it. The server saves it in the meeting's conversation ([§8.4](#84-messaging)). Company members also see it in their chat list afterwards, through the user socket.

**To start,** both sockets are served by today's DMeet server: one process and port, two paths. They're split into separate services only when traffic needs it, and the apps don't change.

**Sockets and sign-in:**
- **The user socket** sends the access token in its first message. Before the token expires, the app sends a new one on the open socket, so it doesn't have to reconnect.
- **The meeting socket** uses the join ticket ([§11.2](#112-running-several-realtime-nodes)).
- **On sign-out or deactivation,** the server closes every socket of that session.
- **Each socket is checked every 25 seconds** (ping and pong). Presence goes offline 30 seconds after the last socket of a user closes.

### 11.1.1 How a chat message travels

```
App ──chat.send {conversationId, clientMessageId, body, attachments}──► realtime node
                                   1. check membership and attachments
                                   2. save to Postgres, assign seq (a retry with the same clientMessageId returns the saved message)
                                   3. reply "ack" {id, seq} to the sender
                                   4. publish on Valkey  conv:{id}
                    ┌──────────────────────┴──────────────────────┐
   nodes holding members' user sockets                         worker
                    │                                             │
   send "message" to every open app and device       push (FCM, APNs, web push) to members
   (including the sender's other devices)            with no socket open, unless muted
On reconnect: GET /v1/conversations/{id}/messages?after_seq=N fills any gap.
```

- **If the socket is down,** the app keeps the message in an outbox and sends it after reconnecting. `POST /v1/conversations/{id}/messages` does the same job over REST, for SDK customers' servers and integrations.
- **Typing and presence** aren't saved. They go straight through Valkey pub/sub, and the latest presence is kept in Valkey with an expiry.

### 11.1.2 Why not MQTT

MQTT was considered and rejected for chat:
- **No browser speaks MQTT directly.** Web apps would still use MQTT over WebSocket, behind an extra broker to run.
- **It doesn't solve the hard parts.** Stored history, `seq` ordering, unread counts and catch-up after being offline still need Postgres and our own logic. MQTT's retained messages aren't a chat history.
- **Permissions would live in two places.** Who can read which conversation would have to be copied into topic rules in the broker and kept in step.
- **Phones need push anyway.** iOS and Android close every socket in the background, MQTT included, so offline delivery uses FCM and APNs either way.
- **Slack, Teams and Discord use WebSockets.**

If Valkey pub/sub becomes the limit between servers, NATS replaces it there. The apps don't change.

### 11.2 Running several realtime nodes
- **Room ownership:** `room:{rtc_session_id} → node` in Valkey, with a renewable lease.
  - To join, the app calls `POST /v1/meetings/{code}/join-ticket`.
  - The API checks permissions and settings, places the room on a node (or finds its current node), and returns `{ wsUrl, ticket }`.
  - The ticket is a signed token holding the user or guest, the role and the session. It goes in the existing `join.token` field.
- **Fan-out:** Valkey pub/sub channels `user:{id}`, `conv:{id}`, `org:{id}:presence`. A node subscribes only to channels for the sockets it holds.
- **If a node fails:** its lease expires and the next join places the room elsewhere. The SDK's automatic reconnect brings people back, and Insights records it as `server_restart`.

### 11.3 Media nodes and TURN
- **Registry:** `media_nodes` (Valkey, refreshed every 10 seconds) holds each node's address, region, CPU, bitrate and room count. A new room goes to the least-loaded node in the closest region. A room stays on its node for its whole life.
- **Capacity:** measured with a load test (headless browsers) for each machine size before any sales promise.
- **Larger meetings** (hundreds of people) need simulcast and connecting rooms across media nodes, as Zoom and Teams do. That's on the roadmap, not in this plan.
- **TURN:** replace the static password with **short-lived credentials** (coturn `use-auth-secret`, valid about 1 hour, given in the join result). Add TURN on TLS port 443 for strict company firewalls.

### 11.4 Database growth path

| Stage | Trigger | Action |
|---|---|---|
| Now | Demo and first customers | One Postgres on the VM; daily backups to object storage; PgBouncer in front |
| First paying customers | Uptime matters | Managed Cloud SQL (high availability), point-in-time recovery, a read replica for Insights and search |
| Busy messaging | `messages` above roughly 100M rows | Hash-partition `messages` by `conversation_id`; archive old partitions |
| Heavy analytics | Above roughly 50M quality rows a day, or ad-hoc trend queries | `rtc_events`, `quality_samples` and rollups move to ClickHouse (same schema), fed from the queue |
| Very large scale | Billions of messages | Consider ScyllaDB for messages (as Discord did); companies and users stay in Postgres |

### 11.5 Rough volume for year one
Assuming 50 companies, 10,000 active users and 2,000 sessions a day averaging 5 people:

| Table | Rows a day | Comment |
|---|---|---|
| messages | about 500,000 (50 per user) | About 180M a year: fine with indexes; partition later |
| session_participants and connections | about 10,000 and 15,000 | Small |
| rtc_events | about 600,000 | Monthly partitions |
| quality_samples | about 5M | Daily partitions, 14-day raw retention, rollups |

### 11.6 Reliability rules
- **Sending messages:** the app retries with `client_message_id`; a unique index makes duplicates impossible.
- **Ordering:** each conversation has a `seq`. After reconnecting, the app asks for "everything since `last_seq`", so no message is missed.
- **Events are written once and delivered at least once.** Database changes and their events are written in one transaction (an outbox table); a relay publishes them to Valkey and queues; consumers ignore duplicates by ID.
- **Live media never waits on the database.** The realtime server keeps live state in memory, and events and telemetry go through a queue to workers.

## 12. APIs

**REST (`/v1`, JSON, cursor pagination, `Idempotency-Key` on creates, rate limits per user and IP, an OpenAPI spec from `packages/contracts`):**

| Area | Endpoints (abbreviated) |
|---|---|
| Auth | `POST /auth/register`, `/auth/verify-email`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/password/forgot`, `/auth/password/reset`, `GET /auth/oauth/{google,microsoft}`, `/auth/mfa/*` |
| Me | `GET/PATCH /me`, `GET /me/sessions`, `DELETE /me/sessions/{id}`, `GET/PUT /me/status`, `GET /me/orgs`, `POST /session/org` (switch company) |
| Companies | `POST /orgs`, `GET/PATCH /orgs/{id}`, `GET/POST /orgs/{id}/domains`, `POST /orgs/{id}/domains/{d}/verify`, `GET /orgs/{id}/audit-log` |
| Members | `GET /orgs/{id}/members` (directory search), `POST /orgs/{id}/members` (admin create), `PATCH/DELETE /orgs/{id}/members/{m}`, `POST /orgs/{id}/invitations`, `POST /invitations/{token}/accept`, `POST /orgs/{id}/imports` (CSV) |
| Meetings | `GET/POST /meetings`, `GET/PATCH/DELETE /meetings/{id}`, `GET /meetings/{id}/occurrences`, `PUT /meetings/{id}/invitees`, `POST /meetings/{code}/join-ticket`, `GET /me/personal-room` |
| Conversations | `GET/POST /conversations`, `GET/PATCH /conversations/{id}`, `POST/DELETE /conversations/{id}/members`, `GET /conversations/{id}/messages?after_seq=`, `POST /conversations/{id}/messages` (REST fallback), `POST /conversations/{id}/read` |
| Files | `POST /files/upload-url`, `POST /files/{id}/complete`, `GET /files/{id}`, `GET /files/{id}/download-url`, `DELETE /files/{id}` |
| Calls | `GET /calls` (history) |
| Insights | `GET /insights/sessions`, `GET /insights/sessions/{id}`, `…/{id}/participants`, `…/{id}/events`, `…/{id}/quality`, `…/{id}/incidents`, `…/{id}/attendance.csv` |
| Calendar | `GET/POST/DELETE /calendar/connections`, provider webhooks `/hooks/google`, `/hooks/microsoft` |
| Notifications | `GET /notifications`, `POST /notifications/read`, `POST /push-devices` |

**Realtime additions:** as `CLAUDE.md` requires, add these to `protocol.ts` first, then the server, the SDK and the docs.
- **Meeting socket:**
  - `join.token` becomes the required join ticket.
  - New messages: `telemetry` (batched samples and client events), `rename`, and the new host controls from [§9](#9-meeting-options-catalog).
- **User socket** (a new `dmeet.user.v1` protocol):
  - Chat: `chat.send`, `chat.edit`, `chat.delete`, `chat.react`, `chat.typing`, `chat.read`.
  - Presence: `presence.set`.
  - Calls: `call.start`, `call.accept`, `call.decline`, `call.cancel`, `call.hangup`.
  - Events: `message`, `message.updated`, `read`, `typing`, `presence`, `call.incoming`, `call.updated`, `notification`.

## 13. Security, privacy and compliance
- **Passwords and secrets:**
  - Passwords use argon2id; optionally check new passwords against known breaches.
  - Every token is stored only as a hash.
  - Secrets (TOTP keys, meeting passcodes, calendar tokens) use envelope encryption with Cloud KMS.
- **Sign-in protection:**
  - Rate limits and slow-down on login, register and reset.
  - Responses never reveal whether an email has an account.
- **Authorization:**
  - Every request is checked on the server against the company role, the meeting role and conversation membership.
  - Postgres row-level security on `org_id` as a second guard.
- **Audit:** an audit log for admin and security actions; companies can view and export it.
- **Privacy (GDPR-style):**
  - Export a user's data.
  - Deleting a user anonymizes their participant rows and keeps statistics.
  - Retention policies per company (messages, files, Insights).
- **Media:** encrypted in transit (DTLS-SRTP), as WebRTC always is. End-to-end encryption is later.
- **Before enterprise customers:** a penetration test, a backup restore drill and an incident process.

## 14. Delivery plan

### 14.1 Overview

```
Phase 0  Foundations ──► 1  Accounts & companies ──► 2  Meetings with identity ──► 3  Meeting Insights
                                       │                                         
                                       └──────────► 4  Messaging ──► 5  Calls ──► 6  Calendar ──► 7  Enterprise & scale
```

| # | Phase | Delivers, in one line | Size | Needs |
|---|---|---|---|---|
| 0 | Foundations | Database, cache, API and worker skeletons, deploy support | S | — |
| 1 | Accounts and companies | Register, sign in, companies, invitations, profiles, file uploads (avatars) | L | 0 |
| 2 | Meetings with identity | Stored meetings with options, signed join, every live session recorded | L | 1 |
| 3 | Meeting Insights v1 | The analysis page: who joined, what failed and the likely cause | M | 2 |
| 4 | Messaging | User socket, 1:1, group and meeting chat, files, presence, notifications | L | 1 (and 2 for meeting chat) |
| 5 | Calls | Ringing 1:1 and group calls from chat, push to devices | M | 2, 4 |
| 6 | Calendar | Recurring meetings, RSVPs, reminders, Google and Microsoft sync | M | 2 |
| 7 | Enterprise and scale | SSO, SCIM, retention, several servers, managed database | L | All |

**Rules for every phase:**
- **Event capture starts in phase 2,** so the Insights page has real data when it ships in phase 3.
- **Today's meetings keep working throughout.** Joining without an account by link stays possible: it becomes a guest join under each company's policy.
- **Changes follow the order `CLAUDE.md` sets:** a protocol change goes in `protocol.ts` first, then the server, the SDK and the README. Text in the apps is localized in English and Arabic.
- **Code that isn't DOM goes in shared packages** (`@dmeet/api-client`, `@dmeet/shared`, `@dmeet/react`), so desktop and mobile reuse it. `apps/web` holds only screens.
- **A phase is done** only when its features are covered by end-to-end tests, deployed to the demo server and marked in `docs/plan.md`.
- **Phases 3 and 4 can run in parallel** with two developers, and so can phase 6 alongside phase 5.

### 14.2 Phase 0: Foundations
**Goal:** everything later phases build on, with no user-visible change.
- **Infrastructure:**
  - Postgres 18 and Valkey 8 in WSL and on the VM.
  - The local setup script and `deploy/install.sh` install both.
  - Daily database backup to object storage.
- **New packages:**
  - `packages/db`: Drizzle schema, migrations, seeds and the row-level security setup.
  - `packages/contracts`: zod schemas, which generate the OpenAPI spec.
  - `packages/api-client`: the typed client.
- **`services/api` (Fastify):**
  - `/health` and OpenAPI docs.
  - The common error format (`code` and `message`, as in the SDK).
  - Request IDs, rate limits, CORS and logging (pino, as in the DMeet server).
- **`services/worker` (BullMQ):** the job runner, plus an email job with a provider and templates.
- **Deploy:**
  - `update.sh` runs migrations before restarting.
  - Caddy routes `/api/*` to the API.
  - Two new services: `dmeet-api` and `dmeet-worker`.
- **Dev:** `npm run dev:api` and `npm run dev:worker`; the `dmeet-stack` skill learns them.
- **Done when:** migrations apply locally and on the VM, `/api/health` answers on `https://dmeet.duckdns.org`, and meetings still work.

### 14.3 Phase 1: Accounts and companies
**Goal:** people can register and sign in, and companies can bring in their people.
- **Tables:** `users`, `auth_accounts`, `auth_sessions`, `mfa_factors`, `verification_tokens`, `organizations`, `org_members`, `org_domains`, `org_invitations`, `org_groups`, `org_group_members`, `files`, `audit_logs`.
- **Accounts:**
  - Register, verify email, log in and log out, refresh-token rotation, forgot and reset password, change email.
  - Google and Microsoft sign-in.
  - TOTP two-factor sign-in with recovery codes.
  - A devices list with sign-out per device.
- **Companies:**
  - Every new account gets a personal workspace. People can create a company and switch between companies.
  - Email invitations, admin-created users and CSV import (a background job with a result report).
  - Member roles (owner, admin, member), deactivation that ends sessions, and profile and directory fields.
- **File uploads:** the full flow from [§8.4.1](#841-file-uploads), used first for avatars, company logos and CSV files.
- **Audit log** for security and admin actions.
- **Web app:**
  - Sign-up, sign-in, verify and reset pages; a profile and settings page.
  - A company switcher.
  - An admin console: members, invitations, import, domains and the audit log.
  - Auth state in `@dmeet/shared`, with token storage behind an adapter.
- **Done when:**
  - A person registers and verifies their email.
  - An admin invites a colleague, who accepts, signs in and appears in the directory.
  - Deactivating the colleague signs them out everywhere.
  - All of this works in English and Arabic.

### 14.4 Phase 2: Meetings with identity
**Goal:** meetings belong to people and companies, and every live session leaves a complete record.
- **Tables:** `meetings`, `meeting_hosts`, `meeting_invitees`, `rtc_sessions`, `session_participants`, `participant_connections`, `rtc_events`, `quality_samples`, `quality_minutes`, plus a `conversations` row for each meeting's chat.
- **Meetings:**
  - Create, edit and cancel instant and scheduled meetings, and each user's personal room.
  - The "v1" options from [§9](#9-meeting-options-catalog), resolved from company policy, user default and the meeting.
  - Invitation emails with an `.ics` file.
- **Join:**
  - `POST /meetings/{code}/join-ticket` checks access, the lobby, passcode and policy, then returns `{ wsUrl, ticket }`.
  - The DMeet server requires the ticket in `join.token`.
  - Guests get a guest ticket. People who are signed in join with their name and role.
- **Recording what happens:**
  - The DMeet server writes `rtc_sessions`, participants, connections and server events through a queue, so it never waits on the database.
  - StreamHub's event handler is turned on, and its events are matched to participants.
  - The SDK sends `telemetry`: device errors, network changes, and quality every 30 seconds.
  - Leave reasons from [§10.5](#105-leave-reasons) are recorded.
- **TURN:** short-lived credentials replace the static password, and TURN is added on TLS port 443.
- **SDK and protocol:** `join.token`, `telemetry` and `rename` messages, plus the new host controls. The SDK README is updated.
- **Web app:** a meetings list (upcoming and past), the schedule form, meeting settings, personal room and joining with an account.
- **Done when:**
  - A scheduled meeting is created, invited and joined by members and a guest.
  - Its session, participants, connections, events and quality samples are all in the database.
  - The existing `test:web`, `test:e2e` and `test:pair` still pass.

### 14.5 Phase 3: Meeting Insights v1
**Goal:** the page that shows what happened in any meeting or call, and why something failed.
- **Tables:** `session_incidents`; rollups from quality samples.
- **The detector:**
  - A worker that reads events and quality and applies the rules in [§10.6](#106-finding-what-caused-a-failure).
  - It runs live, a few seconds behind, and again at the end of each session.
  - It computes a health score per session and a quality summary per participant.
- **API:** the Insights endpoints in [§12](#12-apis), including the attendance CSV.
- **Web app:**
  - A session list with filters.
  - A session page with summary, timeline, participants, incidents, events and quality tabs.
  - A drill-down per person and live mode.
  - Access limited to the organizer, co-organizers and company admins.
- **Retention jobs:** raw quality data after 14 days, and everything else per company settings.
- **Done when:** automated tests cause each failure and check that Insights names the right cause:
  - cut one person's network;
  - block UDP, so TURN is needed;
  - stop the media server;
  - keep the camera busy in another app;
  - deny camera permission;
  - restart the DMeet server mid-meeting;
  - add load as someone starts sharing.

### 14.6 Phase 4: Messaging
**Goal:** Teams- and Slack-style chat, one-to-one and in groups.
- **Tables:** `conversations`, `conversation_members`, `messages`, `message_reactions`, `message_attachments`, `user_status`, `notifications`, `push_devices`, and an outbox.
- **User socket** (`/ws/user`, `dmeet.user.v1`, [§11.1](#111-two-sockets-per-app-at-most)): sign-in on the socket, token refresh, pings, and fan-out through Valkey.
- **Chat:**
  - One-to-one and group chats.
  - Send, edit, delete, reply (threads), react and mention.
  - Files from [§8.4.1](#841-file-uploads) with virus scanning.
  - Unread counts and read state, typing, and catching up after being offline (`after_seq`).
  - An outbox in the app for messages sent while offline.
  - Search.
- **Meeting chat:** stored, and visible afterwards to company members.
- **Presence and status:** automatic presence, plus a manual override and a status message with an expiry.
- **Notifications:** in-app, email digests for unread messages, and web push.
- **Web app:** a chat list, conversation view, new chat or group, file preview, presence dots, a status picker and a notifications panel.
- **Done when:**
  - Two accounts chat across two browsers, including files and replies.
  - A device that was offline catches up exactly, with no gaps or duplicates.
  - Unread counts match on every device.

### 14.7 Phase 5: Calls
**Goal:** call anyone from a chat, and their devices ring.
- **Tables:** `calls`, `call_participants`. Each call is an `rtc_session`, so Insights covers calls automatically.
- **Ringing:**
  - `call.start` rings every device of the people called, through the user socket and push.
  - Accept, decline, cancel, missed after 30 seconds, busy when already in a call, and "answered on another device" stops ringing on the others.
- **Calls:**
  - A 1:1 call can become a group call by adding people.
  - A call can be moved into a meeting.
  - Call summaries appear in chat ("Missed call", "Call ended · 12 min").
- **Push:** web push and FCM now; APNs VoIP with CallKit once the mobile app exists.
- **Web app:** call buttons in chat and profiles, an incoming call screen, call history and a call view that reuses the meeting UI.
- **Done when:** a call rings on two devices of the callee and connects on one. Missed and declined calls show correctly in chat and history.

### 14.8 Phase 6: Calendar and advanced scheduling
**Goal:** meetings fit into people's calendars.
- **Tables:** `meeting_occurrences`, `calendar_connections`, `calendar_event_links`.
- **Scheduling:**
  - Recurring meetings: an RRULE, plus changes or cancellations of a single date.
  - Invitee responses (accept, decline, tentative) and reminders before each meeting.
  - Alternative hosts, and the complete lobby skip rules.
- **Calendar sync:**
  - Connect Google or Microsoft 365, and keep events in sync both ways through webhooks.
  - Calendar busy times show as "In a meeting" in presence.
- **Web app:** a calendar view (day, week, month), connecting calendars, and the recurrence editor.
- **Done when:** a recurring meeting syncs both ways with Google Calendar, including changing one date.

### 14.9 Phase 7: Enterprise and scale
**Goal:** ready for large companies and many customers.
- **Enterprise:**
  - SAML and OIDC single sign-on, with sign-in by SSO enforced per company.
  - SCIM user sync from the company's directory.
  - Domain capture, guest roles in chat and custom roles.
  - Retention policies, data export, and user deletion that anonymizes their records.
- **Scale:**
  - Several realtime nodes, with room ownership and join tickets that point to the right node ([§11.2](#112-running-several-realtime-nodes)).
  - Several StreamHub nodes and a node registry.
  - Managed Cloud SQL with a read replica, and Memorystore.
  - ClickHouse for Insights when volume calls for it.
  - Company-wide quality trends.
- **Checks:** a load test, a penetration test, a backup restore drill and monitoring with alerts.
- **Done when:** a load test reaches the target number of people at once, and a company signs in only through its own SSO.

## 15. Decisions needed from the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | **The "WebSocket only" rule.** Account, CRUD, file upload, OAuth callbacks, calendar webhooks and SDK customers' server-to-server calls all need HTTPS. | Keep **realtime over WebSocket only** (no long-polling), and add **HTTPS REST for everything else** |
| D2 | One company per account (Zoom), or one person in several companies (Teams, Slack)? | Several companies, through `org_members` |
| D3 | Personal (free) accounts without a company? | Yes: every account has a personal workspace; accounts are created only from an invitation |
| D4 | Auth: self-hosted library (Better Auth) or a hosted service (Clerk, Auth0, WorkOS)? | Better Auth now; add WorkOS only if an enterprise deal needs SSO or SCIM before phase 7 |
| D5 | Guests in meetings without an account, by default? | Allowed, but they wait in the lobby; each company can turn this off |
| D6 | Where data lives | One region (Mumbai, `asia-south1`) now; per-company data region later |
| D7 | When to move from the single VM to managed database and cache | At the first paying customer, or when uptime promises are made |
| D8 | Default retention for chat and Insights | Chat: keep for ever; Insights: 13 months; raw quality: 14 days |
| D9 | Are Teams/Slack-style channels in scope for messaging v1? | No: 1:1, group and meeting chat first; channels next |
| D10 | Phase order: messaging before calendar? | As planned (phase 4 before 6) unless sales needs calendar sync first |
