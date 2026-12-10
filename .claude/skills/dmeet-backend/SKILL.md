---
name: dmeet-backend
description: Build or change DMeet's server side the agreed way. Covers a new or changed REST endpoint, permission or role, database table or migration, worker job, live-session event, or DMeet server (WebSocket) method. Says the order of layers, the auth and company-scoping helpers to use, and the checks to run. Use for any task in services/api, services/worker, packages/db, packages/contracts, packages/api-client or middleware.
---

# DMeet backend work

Read the Rules in `CLAUDE.md` first. The coding rules, such as errors and logging, are in the `dmeet-standards` skill.

The split of work:
- **DMeet API** (`services/api`): REST under `/api/v1`. It owns the database: accounts, companies, meetings, Insights.
- **DMeet server** (`middleware`): runs live meetings over WebSocket and never touches the database.
- **Worker** (`services/worker`): turns live events into rows and runs background jobs.

## A REST endpoint, in this order

1. **Contract:** `packages/contracts/src/api.ts`.
   - Write the zod request schema with limits (`.max()`, number ranges) and the response DTO type.
   - New failures get an error id in `packages/core/src/error-ids.ts` (with `status`; see Errors in `dmeet-standards`).
   - A new permission goes in `roles.ts` (`PERMISSIONS`, and which roles get it), with a case in `services/api/test/roles.test.ts`.
2. **Database, if it needs one:**
   - Edit `packages/db/src/schema.ts`. Add an index for every column you filter or join on, and an `org_id` column on company data.
   - Run `npm run db:generate`, read the generated SQL, then run `npm run db:migrate`.
   - Never edit a migration that has already been applied: add a new one.
3. **Route:** in `services/api/src/routes/<area>.ts`.
   - **First line:** `const auth = requireOrg(req, '<permission>')`. Use `requireAuth` only for routes about the user themself (`/me`), and `activeOrg(req)` for `/orgs/:orgId/...`.
   - **Input:** `const body = parse(schema, req.body)`.
   - **Company scoping:** every query on company data has `eq(table.orgId, auth.orgId)` in its `where`. Load single rows with both the id and the org, then throw `notFound` (404, not 403), so a guessed id doesn't reveal that the record exists.
   - **Owner rules:** "Owner or manage-all" checks follow `canManage()` in `meetings.ts`.
   - **Audit:** a change writes `await audit(db, req, { orgId, actorUserId, action: '<noun>.<verb>', targetType, targetId, metadata })`. Mask secrets in the metadata.
   - **Several writes** go in one `db.transaction`.
   - **Rate limit:** a route anyone can reach without signing in gets `{ config: { rateLimit: { max, timeWindow } } }`.
   - **Lists:** take `?cursor=&limit=` (limit capped, for example 100) and return `{ items, nextCursor }`. Order by a unique column, for example `(createdAt, id)`. Never silently stop at a fixed number.
   - **`PATCH`:** take the `updatedAt` the client loaded. Update `where id = … and updated_at = …`; if no row changed, throw `conflict`.
   - **`POST` that creates something:** honour an `Idempotency-Key` header. Store key → response in Valkey for 24 hours, and return the stored response for a repeat.
   - **Return** the DTO with `satisfies <Dto>`.
4. **Client:** add the method to `packages/api-client/src/index.ts`.
5. **Apps:**
   - **Data hook:** a TanStack Query hook in `@dmeet/shared`, never in a web page, so React Native and Electron reuse it. Use a cache name from the shared `queryKeys` list; a mutation hook refreshes what it changed.
   - **Page:** if it's a page, a `portalPages()` entry in `@dmeet/shared`.
   - **UI:** per the `dmeet-frontend` skill.
   - **Error ids:** a new one gets `errors.<id>` in both languages.
6. **Test:**
   - a unit test for any new rule;
   - an API test proving another company gets a 404;
   - `npm run test:portal` for the flow.

## A live-meeting (WebSocket) method, in this order

Follow "Change the protocol in one place" in `CLAUDE.md`:
1. `packages/core/src/protocol.ts`
2. the zod schema in `middleware/src/signaling/handlers.ts`, with `moderator: true` if only hosts and co-hosts may call it
3. the logic in `middleware/src/meetings/meeting.ts`, re-checking the role there for host-only actions
4. the SDK (`packages/core/src/meeting.ts`)
5. the README
6. the store mirror and the UI

The server throws `new RequestError(ENTRY)` with an entry from `@dmeet/core/errors` (its own error id; see Errors in `dmeet-standards`); the API throws `new ApiError(ENTRY)`. Anything a participant can send repeatedly should have a rate limit (review F2).

## Facts the DMeet server needs from the database

The DMeet server can't query PostgreSQL. Facts reach it two ways:
- **Join ticket:** a short-lived JWT the API signs with `JOIN_TICKET_SECRET` (`/meetings/by-code/:code/join-ticket`). It carries identity and role; the server checks it in `signaling/ticket.ts`. Add claims to `JoinTicketClaims` in contracts and bump `v` if their meaning changes.
- **Policy cache:** the API writes each meeting's policy to Valkey (see `republishOrgMeetings`); the server reads it with `lookupPolicy()`. Republish whenever a setting that affects joining changes.

## Live-session events and the worker

- **Sending:** the DMeet server calls `record({ type: '<area>.<event>', ... })`. Add the event type to `RtcEventRecord` in `packages/contracts/src/rtc.ts` first.
- **Storing:** the worker stores events in `ingest.ts`. It must be idempotent, because the same event can arrive twice after a retry.
- **Background jobs:** use a BullMQ queue in the worker, with `attempts` and `backoff`, and a `jobId` when the job must not run twice.
- **Never take work off a queue before it is stored** (review F3).
- **Retention:** a table that grows with use (events, samples, messages, logs) gets a retention period written in `docs/plan.md`, and a daily worker job that deletes older rows in batches of a few thousand, so the table isn't locked for long. Index the timestamp it deletes by.

## Configuration and metrics

- **New settings:** a new environment variable is added to the service's zod config schema (coerced and checked at startup), to `deploy/install.sh` (which writes `/etc/dmeet/dmeet.env`), and to the service's README or `docs/start-locally.md`.
- **Metrics:** a new failure mode or queue gets a counter, gauge or histogram on the service's `/metrics` endpoint, with labels that have few distinct values: route, code, status. Never put user ids or meeting codes in labels.

## Scaling the DMeet server

Today one DMeet server process holds every live meeting in memory (`MeetingRegistry`). Before building anything that must reach people connected to different processes (messaging, presence, calls, notifications), record the design in `docs/plan.md` (Decisions log) and follow it. For example, Valkey pub/sub between server processes, with each meeting kept on the process its code maps to.

## Gotchas

- **Dates in raw SQL:** never pass a `Date` into a `sql` template. Use `date.toISOString()` with `::timestamptz`.
- **Secrets:** go in `config.ts`, with a development default and a production check, and in `deploy/install.sh` (which writes `/etc/dmeet/dmeet.env`).
- **Restarts:** don't restart the DMeet server or the media server while someone is in a meeting. Check `/health` clients first.

## Check

```bash
npm run typecheck
npm run test:unit
bash .claude/skills/dmeet-review/check.sh
```

Then run `npm run test:portal` (API flows) or `npm run test:web` / `test:e2e` (meetings), with the stack running (`dmeet-stack` skill).
