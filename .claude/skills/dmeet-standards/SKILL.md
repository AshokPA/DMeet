---
name: dmeet-standards
description: DMeet's coding standards for TypeScript, errors, logging, security, naming, tests and file size, across the SDK, shared packages, web app, API, worker and DMeet server. Use when writing or changing any DMeet code, to keep it consistent with the existing code, and as the rulebook the dmeet-review skill checks against.
---

# DMeet coding standards

These describe how the existing code is already written. Follow them so new code looks like it belongs. Where to put code: the `dmeet-frontend` skill (UI) and the `dmeet-backend` skill (API, worker, database, DMeet server). Project rules: `CLAUDE.md`.

## TypeScript

- **Compiler settings:** `strict` everywhere. New `tsconfig`s also set `noUncheckedIndexedAccess`. Only the SDK targets ES2020, for React Native's Hermes engine.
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

| Layer | Throw | Caught by |
|---|---|---|
| SDK (`@dmeet/core`) | `DMeetError(code, message)`. Wrap browser and WebRTC errors (keep the original as `cause`) | the caller; every public method returns a Promise that rejects with `DMeetError` |
| DMeet server | `RequestError(code, message)` | `ClientConnection.onMessage`, which sends an error response; anything else becomes `internal-error` and is logged |
| API | `ApiError(code, message)`, or `parse(schema, body)` for input | Fastify's error handler: the `{ error: { code, message } }` body from `@dmeet/contracts` |
| Web app | none for expected failures | `useRunAction` / the Notifier shows a translated toast; error codes map to i18n keys |

- **Codes:** kebab-case, from the list in contracts or the protocol. Add a new code there first.
- **Messages:** written for the person using the app (plain, says what to do next). The apps show the translated text for the code, not the server's message.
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

## Async and resources

- No floating promises. `await` them, or write `void promise` and handle its errors inside.
- Anything that starts a timer, listener or subscription also stops it: on leave, unmount or shutdown.
- Long loops (the worker, reconnect) back off between retries, and keep the work until it's done. Take an item off a queue only after it has been stored.

## Tests

- **Logic** (detector, roles, options, layouts, meeting rules): unit tests next to the package, in `test/*.test.ts`, run with `tsx --test` and `node:test` / `node:assert`.
- **API rules** (scoping, permissions): an API test against a test database. Prove that one company can't see another's data.
- **Flows:** `tests/e2e`, using puppeteer-core with screenshots in light, dark, English and Arabic.
- **Bug fixes:** a fix comes with a test that fails without it.

## Before calling it done

```bash
npm run typecheck
npm run test:unit
bash .claude/skills/dmeet-review/check.sh
```

Then run the browser test that covers the feature (`test:web`, `test:portal` or `test:e2e`, using the `dmeet-stack` skill), and update `docs/plan.md` (Status and Decisions log) when a feature lands.
