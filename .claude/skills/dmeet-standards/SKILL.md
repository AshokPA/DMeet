---
name: dmeet-standards
description: DMeet's coding standards across the SDK, shared packages, web app, API, worker and DMeet server. Covers project setup (Node and TypeScript settings), errors and their translations, logging, configuration, shared data hooks, pagination, concurrent edits, retention, metrics, security, tests, the SDK as a product, web performance and Git. Use when writing or changing any DMeet code, to keep it consistent with the existing code, and as the rulebook the dmeet-review skill checks against.
---

# DMeet coding standards

These describe how the existing code is already written. Follow them so new code looks like it belongs. Where to put code: the `dmeet-frontend` skill (UI) and the `dmeet-backend` skill (API, worker, database, DMeet server). Project rules: `CLAUDE.md`.

## Project setup

- **Node version:** one version, pinned by `engines.node` in the root `package.json` and by `.nvmrc`, and used by CI and `deploy/install.sh`.
- **TypeScript settings:** every workspace `tsconfig` extends the root `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`). A workspace sets only `target`, `lib`, `jsx`, `types` and paths. Never loosen a strict flag in a workspace.
- **Library versions:** one version of each third-party library across the repo. When you add or upgrade one, do it in every workspace that uses it.

## TypeScript

- **Compiler settings:** see Project setup. Only the SDK targets ES2020, for React Native's Hermes engine.
- **No escape hatches:** no `any`, `as any` or `@ts-ignore`. Use `unknown` and narrow it with zod or a type guard.
- **Narrowing indexed access:** `rows[0]!` is acceptable only straight after an `insert … returning()`. Elsewhere, check and throw a not-found error.
- **Types from one source:** infer them (`z.infer`, `typeof table.$inferSelect`) instead of writing them twice. Shared shapes live in `@dmeet/contracts`.
- **ES modules:** server code uses `.js` endings on relative imports.

## Naming and files

- **Files:** kebab-case (`use-run-action.ts`); React components in PascalCase (`MeetingCard.tsx`).
- **Hooks:** `use-*.ts` exporting `useThing`. Stores: `*-store.ts`.
- **Code:** event and method names on the wire are kebab-case (`set-media-state`); in code they're camelCase.
- **Size:** a file stays under about 400 lines and a function under about 60. When a file grows past that, split it along a real seam: a sub-feature, not "helpers".
- **Comments:** one-line JSDoc on exported functions, saying *why* or *what for*, not what the code literally does. Don't leave `TODO`s: write them in `docs/plan.md`.

## Errors

Every error has a five-digit **error id** from the registry in `packages/core/src/error-ids.ts` (the first two digits are the category; table in `docs/errors.md`). Throw with a registry entry, never a string:

| Layer | Throw | Caught by |
|---|---|---|
| SDK (`@dmeet/core`) | `fail(ENTRY, { params, cause })` from `errors.ts`; device failures through `toMediaError(err, device)`. Keep the original as `cause` | the caller; every public method returns a Promise that rejects with `DMeetError` (`code`, `errorId`, `ref`, `params`) |
| DMeet server | `new RequestError(ENTRY, { params, cause })` | `ClientConnection.onMessage`: sends the error with a new `ref` and logs one line with that ref, the id and the cause; anything else becomes 50001 and is logged at error level |
| API | `new ApiError(ENTRY, { params, cause })`, or `parse(schema, body)` (90001) for input | Fastify's error handler: `{ error: { code, message, errorId, ref, params } }`; `ref` is the request id (`x-request-id`) |
| Web app | none for expected failures | `useRunAction` / the Notifier / `<FormError error>`: the translated text plus the `ErrorReference` line ("Error 20107 · Ref …") |

- **One id per exact cause.** Two places that fail for different reasons get different ids, so support can tell them apart. The only merges are on purpose, for security (10005, 12001, 13002, 20102).
- **Adding an id:** a new `export const` in `error-ids.ts` with JSDoc saying the cause, in its category and the next free number; `errors.<id>` in `en.json` and `ar.json` (same `{{params}}`); add it to `packages/core/test/error-ids.snapshot.json`; then `npx tsx packages/core/scripts/error-docs.ts` (the union, the README table, `docs/errors.md`). `npm run typecheck` and the registry test fail on anything missing.
- **Never remove or reuse an id.** Mark it `retired: true` instead. Reserved: 60–69 chat, 70–79 calendar, 80–89 calls.
- **Messages:** the registry `message` is for developers and never includes browser, media server or address details (those go in `cause`, which is logged, never sent). The text people see is `errors.<id>`, written for them (plain, says what to do next). Params never go in a log line.
- **Legacy codes:** `code` (kebab-case, `ErrorCode` / `API_ERROR_CODES` / `DMeetErrorCode`) stays on every entry for older apps; their `errors.<code>` texts go one SDK minor version after 0.2.0.
- **Never swallow an error silently.** At least `log.warn` it, with what failed.

## Logging

- **Servers:** use `pino` through the service's `logger`, with a child logger that has context (`conn`, `meeting`, `session`).
  - `error` is for bugs, `warn` for recoverable trouble, `info` for lifecycle events, `debug` for per-request detail.
  - No `console.log`, except in CLI scripts.
- **Never log** passwords, tokens, passcodes, join tickets, cookies or raw IPs. Use `hashIp`, and mask with `'***'`.
- **Browser apps:** no logging in shipped code. Debug output only behind the SDK's `debug` option.

## Security, every time

- **Validate all input with zod and set limits:** `.max()` on strings and arrays, and number ranges.
- **Check permissions on the server:**
  - API: `requireOrg(req, '<permission>')` / `requirePermission`, and every query on company data filters on `auth.orgId`.
  - DMeet server: `moderator: true` in `handlers.ts`, or a role check in `Meeting`.
  - The UI only hides what the server already forbids.
- **Secrets:** come from `config.ts` (environment variables). Production refuses to start without them, and they're never written in code or docs. Passwords use argon2. Tokens are stored only as `sha256` hashes. Passcodes are encrypted with `DATA_ENCRYPTION_KEY`.
- **Rate limits:** anything a stranger can call (sign in, sign up, join tickets, invitation look-ups) has its own limit.
- **Audit log:** every change to members, roles, invitations, meetings or sessions writes an `audit()` row.

## Configuration

- **One config file per service** (`config.ts`) reads `process.env` through a zod schema at startup: numbers come in as `z.coerce.number().int().positive()`, URLs as `z.string().url()`. A bad value stops the service with a message naming the variable.
- **No `process.env` elsewhere,** and no raw `Number(process.env.X)`.
- **Secrets** have development defaults only when `NODE_ENV` isn't `production` *and* the public URL is localhost.

## Data and APIs

- **Shared data hooks:** server data reaches apps through hooks in `@dmeet/shared` (`useMeetings`, `useCreateMeeting`…). Their cache names come from one `queryKeys` list there, never typed inline. A mutation hook refreshes the queries it affects. Pages only call hooks.
- **Lists page with a cursor:** `?cursor=&limit=` in, `{ items, nextCursor }` out, with the shape defined once in contracts. Never silently cap a list. If a cap is unavoidable, the response says it was cut short.
- **Edits are safe when two people edit at once:** a `PATCH` sends the `updatedAt` it loaded, and the API returns `conflict` if the row changed since.
- **Creates are safe to retry:** a `POST` that creates something accepts an `Idempotency-Key` header and returns the first result for a repeat.
- **Data has a retention period:** every new table that grows with use (events, samples, logs, messages) gets a retention rule in `docs/plan.md`, and a clean-up job in the worker.

## Observability

- **Logs** as in Logging.
- **Metrics:** each service exposes `/metrics` (`prom-client`), reachable only from the machine itself. That covers request count and duration by route and status, error counts, live meetings and participants, and queue length and age.
- **A new feature that can fail** adds a counter for its failures.

## Async and resources

- No floating promises. `await` them, or write `void promise` and handle its errors inside.
- Anything that starts a timer, listener or subscription also stops it: on leave, unmount or shutdown.
- Long loops (the worker, reconnect) back off between retries, and keep the work until it's done. Take an item off a queue only after it has been stored.

## Tests

- **Logic** (detector, roles, options, layouts, meeting rules): unit tests next to the package, in `test/*.test.ts`, run with `tsx --test` and `node:test` / `node:assert`.
- **API rules** (scoping, permissions): an API test against a test database. Prove that one company can't see another's data.
- **Flows:** `tests/e2e`, using puppeteer-core with screenshots in light, dark, English and Arabic.
- **The SDK and shared packages:** `packages/core`, `packages/react` and `packages/shared` have their own `test/` folders. SDK tests use a fake WebSocket and a fake WebRTC passed in through the `webrtc` option, never a real browser.
- **Accessibility:** browser tests run axe-core on every screen they photograph, and fail on serious or critical issues.
- **Bug fixes:** a fix comes with a test that fails without it.

## The SDK as a product

- **Versions:** `@dmeet/core` and `@dmeet/react` follow semantic versioning. A removed or renamed public method, event or option is a major version.
- **Changelog:** each release gets a `CHANGELOG.md` entry, written for customers.
- **Licence:** each package ships a commercial `LICENSE`. Never bundle GPL code into the SDK.
- **API report:** the public API is captured in an API report (api-extractor), and CI fails when it changes without a version bump.
- **Size:** keep the bundle small. Zero runtime dependencies stays a rule.

## Web performance

- **Code splitting:** routes are split automatically. Heavy code that only some pages use (the SDK, charts, the Arabic translations) is loaded on demand.
- **Main file size:** aim for under 500 KB before compression. `check.sh` reports it once a build exists.

## Git

- **Small commits,** with the message saying why in the imperative ("Rate-limit chat messages").
- **No skipping checks:** pre-commit checks and CI must pass, so never use `--no-verify`.
- **Pull requests** follow `.github/pull_request_template.md`, the checklist below.
- **Dependency updates** come from Dependabot or Renovate and pass CI like any change.

## Before calling it done

```bash
npm run typecheck
npm run test:unit
bash .claude/skills/dmeet-review/check.sh
```

Then run the browser test that covers the feature (`test:web`, `test:portal` or `test:e2e`, using the `dmeet-stack` skill), and update `docs/plan.md` (Status and Decisions log) when a feature lands.
