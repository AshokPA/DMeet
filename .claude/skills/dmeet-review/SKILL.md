---
name: dmeet-review
description: Review DMeet code against its architecture rules, coding standards, security and operations practice, one feature at a time, and produce a scorecard with ranked findings. Use when asked to review, audit or verify DMeet (best practices, coding standards, architecture), before calling a feature finished, or when checking whether earlier review findings are fixed.
---

# DMeet review

The latest review is `docs/review-2026-12-08.md`. Start by reading it: findings F1 to F28 may already be fixed, or still open. F1 to F12 cover security, reliability and project rules; F13 to F28 cover architecture and standards. The coding rules being checked are in the `dmeet-standards` skill.

## 1. Run the automatic checks

```bash
bash .claude/skills/dmeet-review/check.sh --full
```

Without `--full` it skips typecheck, unit tests and `npm audit`, and takes a few seconds.

- **FAIL** breaks a rule: fix it, or record it as a finding.
- **LOOK** is allowed only in known places:
  - `localStorage` only as the guarded default in `packages/shared/src/stores/storage.ts`;
  - raw colours only over video, in the avatar palette and in the logo.

  Anything new there is a finding.
- When a check gives a false positive, fix the pattern; don't ignore it. Simple text checks are in `check.sh`; checks that parse files are in `checks.mjs`, one named function each. Run a single one with `node .claude/skills/dmeet-review/checks.mjs <name>`.
- Each check names the finding it guards (F13…), so a FAIL points straight to the explanation and the fix in the review.

## 2. Review each feature by reading the code

The scripts can't judge these. For every feature touched, or every feature in a full review, go through each area and read the files it names.

**Architecture**
- Shapes start in `@dmeet/contracts`, and the protocol starts in `packages/core/src/protocol.ts`.
- Logic with no DOM lives in a shared package; the app keeps only its UI.
- Server data comes from shared hooks with shared cache names (F13).
- The DMeet server never touches the database.
- **Scaling:** does the feature assume one DMeet server process (F16)? Anything that must reach people on other connections (messaging, presence, calls) needs the decision recorded in `docs/plan.md` first.
- **Data growth:** does the feature add a table that grows with use? Then it needs a retention rule and a clean-up job (F17).
- **Lists:** do they page with a cursor, or stop at a cap without saying so (F18)?
- **Writes:** is an edit protected against two people editing at once, and is a create safe to retry (F19)?
- **One source of truth:** is the same thing defined in two places (copied code, two lists of codes, StreamHub's source) (F20, F23)?

**Security**
- **Company scoping:** every API query that reads or changes company data filters on `auth.orgId`. Grep the route's `where:` clauses.
- **Permissions:** the API uses `requireOrg(req, '<permission>')`; the DMeet server uses `moderator: true` in `handlers.ts` or a role check in `Meeting`.
- **Validation:** every request body and WebSocket request is checked with zod, with length limits.
- **Secrets:** they come from `config.ts`, never from code. None are logged; audit metadata masks passcodes.
- **Abuse:** anything a stranger can call has a rate limit.

**Reliability**
- Async errors are caught at the boundary: Fastify's error handler, `ClientConnection.onMessage`, worker loops.
- Queued work isn't lost if the database or Valkey restarts.
- Timers and listeners are cleared on leave or shutdown.

**Configuration and operations**
- New settings go through the service's checked config schema (F22).
- A new failure mode gets a metric (F26).
- Deploy scripts install anything new the same way on the VM.

**SDK contract**
- Every public method rejects with `DMeetError`, and `packages/core/README.md` matches the API.
- Every error code has a translated message (F23).
- A public API change bumps the version and gets a CHANGELOG entry (F15).
- New SDK logic has unit tests with fakes (F14).

**UI:** every component of the feature meets these.
- All text goes through `t()`, in both languages.
- Layout uses logical sides (start/end) so Arabic mirrors.
- Colours come from tokens.
- Icon buttons have labels.
- It works at 390 px wide, and in both themes.
- It passes the accessibility check (F28).
- Heavy code that only this page needs is loaded on demand (F25).

**Tests:** each feature should have one of these:
- logic: a unit test;
- an API rule (scoping, permissions): an API test;
- a whole user flow: a browser test in `tests/e2e`.

**Size:** a file over about 400 lines, or a function over about 60, is doing too much. Suggest a split along a real seam.

## 3. Write the result

Write `docs/review-<YYYY-MM-DD>.md` in the same shape as the latest one:
- a summary;
- a feature scorecard (Architecture, Security, Code quality and Tests, each ✅ ⚠️ ❌);
- "done well", so good patterns are kept;
- findings with severity, what happens, and the fix;
- a suggested order.

**Severity:**
- **High:** abuse, data exposure or data loss reachable by a real user.
- **Medium:** reliability, missing safety nets, rule breaks.
- **Low:** hardening and tidy-ups.

Give every finding a file and line, and check it is real before writing it down: read the code, don't infer from names. Mark findings from the last review as fixed or still open.

When the user only asked to review, don't fix anything. Offer the fixes, in the suggested order.
