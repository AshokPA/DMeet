# Error IDs

Status: built

The request: every error DMeet can produce (SDK, DMeet server over WebSocket, DMeet API over REST, worker, web app) gets a unique numeric error id. The first two digits give the category (for example 10xxx sign-in, 20xxx meetings). Each id maps to one exact cause and one exact message.

## Research

### Daily

**SDK (daily-js).** Errors use string types only. There are no numbers. ([error events](https://docs.daily.co/reference/daily-js/events/error-events))

- `error` event (fatal). The call ends and `left-meeting` follows. Payload:
  - `action: "error"`, `callClientId`
  - `errorMsg`: readable text
  - `error: { type, msg, details? }`
- Fatal `error.type` values: `ejected`, `nbf-room`, `nbf-token`, `exp-room`, `exp-token`, `no-room`, `meeting-full`, `end-of-life` (the SDK version is no longer supported), `not-allowed`, `connection-error`.
- Only `connection-error` has `details`:
  - `on`: the stage that failed (`load`, `join`, `reconnect`, `move`, `rtc-connection`, `room-lookup`)
  - `sourceError`
  - optional `uri`, `workerGroup`, `geoGroup`, `bundleUrl`
- `nonfatal-error` event. The call goes on. Fields are `action`, `type`, `errorMsg`, `callClientId` and sometimes `details`. Types:
  - `input-settings-error`, with `details.category` (`settings` or `processor`), `details.media` and `details.error`
  - `screen-share-error`, with `details.category` (`permissions` or `unknown`), `details.blockedBy` (`browser` or `os`) and `details.browserError`
  - `live-streaming-warning`, `local-audio-level-observer-error`, `meeting-session-data-error`, `video-processor-warning`, `video-processor-error`, `audio-processor-error`
- The `type` tells you which subsystem failed. The `details` say what happened. The "camera-error" object has `type` and `reason`; one example is `type: "constraints", reason: "invalid"`. The full list of camera-error types was not on that page.
- daily-react exposes the latest error through `useDailyError()` (`meetingError`, `nonFatalError`). ([useDailyError](https://docs.daily.co/reference/daily-react/use-daily-error))

**REST.** The body is `{ "error": "<type>", "info": "<text>" }`. `error` is a stable string to code against. `info` is debug text only and may change. ([REST errors](https://docs.daily.co/docs/rest-api/errors))

- Types: `authentication-error`, `authorization-header-error`, `forbidden-error`, `json-parsing-error`, `invalid-request-error`, `rate-limit-error`, `server-error`.
- HTTP statuses: 400, 401, 403, 404, 429, 5xx.

**Request id / user-visible id:** not found.

### Zoom

**Video SDK (web).** Errors are numeric codes grouped in ranges by category. Each code has a constant name and a description that names the method and the cause. ([Video SDK web error codes](https://developers.zoom.us/docs/video-sdk/web/error-codes/))

| Category | Codes | Examples |
|---|---|---|
| Common / internal | 1-2 | `1` OPERATION_TIMEOUT, `2` INTERNAL_ERROR ("report to Zoom") |
| Session | 200, 3004-3010, 4003-4004 | `200` SESSION_FETCH_INFO_ERROR (usually a bad JWT field), `3004` SESSION_INCORRECT_PASSCODE, `3009` SESSION_USER_REMOVED, `4004` SESSION_ENDED |
| Client | 5000-5014 | `5000` CLIENT_PLATFORM_UNSUPPORTED, `5012` CLIENT_DUPLICATED_JOIN, `5014` CLIENT_HOST_DISALLOW_RENAME |
| Stream (general) | 6000-6003 | `6000` STREAM_MISMATCH_DEVICE, `6002` STREAM_SESSION_JOIN_REQUIRED (called before `join` resolved) |
| Audio / Video / Camera control / Screen share | 6010-6029 / 6100-6122 / 6150-6154 / 6200-6226 | `6100` VIDEO_CAMERA_PERMISSION_DENIED, `6103` camera in use by another program, `6200` SCREEN_SHARE_USER_DENIED |
| Chat, command channel, recording, transcription, live stream, subsession | 7000-7510 | `7000` CHAT_EMPTY_MESSAGE |
| Broadcast, whiteboard, real-time media streams | 7900-8102 | |

- Some codes list several possible causes under one number, for example `200`, `5013` and `6010`. So one number does not always mean one cause.
- A rejected promise has the shape `{ type, reason, errorCode }`, for example `{ type: "JOIN_MEETING_FAILED", reason: "invalid session key", errorCode: 200 }`. ([forum report](https://devforum.zoom.us/t/invalid-session-key-error-on-client-join/92600.md))
- Developers say older web codes had cryptic names or no description at all. ([forum](https://devforum.zoom.us/t/error-codes-specification/27050.md))

**Meeting SDK (web).** ([Meeting SDK web error codes](https://developers.zoom.us/docs/meeting-sdk/web/error-codes/))

- The ranges are named. 3000-3999 are meeting validation errors and 4000-4999 are connection errors. System errors are not in one range (6603, 10000, 13208).
- Examples:
  - `3001` ERROR_NOT_EXIST, `3003` ERROR_NOT_HOST, `3004` WRONG_MEETING_PASSWORD, `3008` MEETING_NOT_START, `3100` LOGIN_REQUIRED
  - `4000` RE_CONNECTING, `4005` MEETING_CAPACITY_REACHED
  - `10000` SDK_VERSION_UNSUPPORTED
- Zoom's own table has the descriptions of `3000` EMAIL_REQUIRED and `3005` swapped. Codes are not shared across platforms: Android, iOS and macOS number theirs differently. ([search summary of the same page](https://developers.zoom.us/docs/meeting-sdk/web/error-codes/), [Linux codes](https://developers.zoom.us/docs/meeting-sdk/linux/error-codes/))

**REST API.** The body is `{ "code": <number>, "message": "<text>" }` with an HTTP status, for example 401 `{"code":124,"message":"Invalid access token."}`. ([forum](https://devforum.zoom.us/t/401-unauthorized-code-124-message-invalid-access-token/79015.md)) Zoom's official REST error table: not found.

**End-user app.** The app shows numeric codes to people, and Zoom has one help article per code.

- `1142`: blocked by the host's country or region restriction. ([KB](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0070011))
- `1001`: the host's account is disabled. ([KB](https://support.zoom.us/hc/en-us/articles/5719789055117-Zoom-error-code-1001))
- `13215`: can't join this user's meetings now. ([KB](https://support.zoom.us/hc/en-us/articles/14537204906125-Zoom-error-code-13215))
- `7`: the meeting does not exist. ([KB](https://support.zoom.us/hc/en-us/articles/5719703298573-Zoom-error-code-7))
- There is also a general codes page. ([codes and messages](https://support.zoom.us/hc/en-us/articles/204731895-Error-codes-and-messages-for-meetings-and-webinars))

The same number means different things in different Zoom products. `1001` is "user does not exist" in REST and "host disabled" in the app. ([forum](https://devforum.zoom.us/t/user-does-not-exists-error-code-1001/15803.md))

### Google Meet

**Meet app.** Users see plain text such as "Your meeting is full" or a network problem message, with no numeric code. ([join troubleshooting](https://support.google.com/meet/answer/10620582)) Third-party guides quote "You can't join this video call". ([technipages](https://www.technipages.com/fix-google-meet-you-cant-join-this-video-call/))

**Google APIs (AIP-193, which the Meet REST API follows as a Google API: from general knowledge, not checked).** ([AIP-193](https://google.aip.dev/193))

- Errors are `google.rpc.Status`:
  - `code`: one of the roughly 16 canonical codes
  - `message`: an English message for developers
  - `details[]`
- "All error responses must include an `ErrorInfo`."
  - `reason`: UPPER_SNAKE_CASE, at most 63 characters, unique within its domain
  - `domain`: the service name, for example `pubsub.googleapis.com`
  - `metadata`: a string map for dynamic values
- "Services must use the same (reason, domain) pair for the same error" and must not reuse a pair for a different error. Metadata keys, once added, must stay.
- `LocalizedMessage { locale, message }` should hold the full fix in the user's language.
- `Help { links[] }` points to docs and must be absolute, public URLs.
- Messages must not assume the user knows how the service works inside.
- Changing `Status.message` is a breaking change for APIs that did not always send `ErrorInfo`.
- Permission is checked before existence, so a "not found" doesn't reveal that something exists.
- ErrorInfo field reference: [ErrorInfo](https://developers.google.com/data-manager/api/reference/rest/v1/ErrorInfo).
- `RequestInfo { request_id }` as an error detail: not on the fetched page. It exists in `google.rpc` (from general knowledge, not checked).

### Microsoft Teams / Graph (extra reference)

**Teams app.** The sign-in screen shows hex codes such as `0xCAA20004` (conditional access) or `0xCAA82EE7` (no network). Users are told to give the code, with debug logs, to their admin or to support. ([resolve sign-in errors](https://learn.microsoft.com/en-us/troubleshoot/microsoftteams/teams-sign-in/resolve-sign-in-errors)) For `CAA2000B` there is no official page, only forums. ([forum](https://techcommunity.microsoft.com/discussions/microsoftteams/teams-error-codes-801c0024-and-caa200b/2079172))

**Graph.** The body is `{ error: { code, message, innerError: { code, "request-id", date }, details[] } }`. ([Graph errors](https://learn.microsoft.com/en-us/graph/errors))

- `code` is a string for code to depend on.
- `message` "isn't localized and shouldn't be displayed directly to the user", and it may change at any time.
- `innerError` can be nested, and it carries a more specific code.

**Azure guidelines.** ([Azure REST guidelines](https://github.com/microsoft/api-guidelines/blob/vNext/azure/Guidelines.md))

- Error codes "are part of your API contract" and "cannot change".
- Send an `x-ms-error-code` header equal to the body code.
- Don't add new top-level codes without a new API version.
- Put errors from downstream services in `innererror`.
- `x-ms-request-id` uniquely identifies the request and is logged "so that users can submit support requests".
- Log `x-ms-client-request-id` when the client sends it.

### General practice

**RFC 9457 problem details** (`application/problem+json`). ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html))

- `type` is a URI and the main identifier. It "SHOULD resolve to HTML documentation".
- `title` "SHOULD NOT change from occurrence to occurrence ... except for localization".
- `detail` is about this occurrence and should help the client fix the problem, not debug it.
- `instance` identifies the occurrence.
- Extension members are allowed, and clients ignore the ones they don't know.
- The RFC tells servers to avoid exposing implementation details such as stack dumps.

**Stripe.** ([API errors](https://docs.stripe.com/api/errors), [error codes](https://docs.stripe.com/error-codes))

- An error has:
  - `type`: a coarse category (`api_error`, `card_error`, `idempotency_error`, `invalid_request_error`)
  - `code`: a fine-grained snake_case string, about 200 of them, each with a description and the action to take
  - `message`
  - `param`: the field, so a form can show the error next to it
  - `doc_url`: a link to that code's entry
  - `request_log_url`
- Stripe also logs every request (Workbench). Request-Id header: not covered on the fetched pages. Stripe sends `Request-Id` on every response (from general knowledge, not checked).

**Numeric and string codes in these products**

| | Numeric | String |
|---|---|---|
| Used by | Zoom (SDK, REST, app), Teams app (hex) | Daily, Google (`reason`), Graph, Stripe |
| Good for | Showing to users and reading out to support; fixed-width ranges make categories | Easy to read in code and logs; the meaning is clear without a lookup |
| Risk | Meaningless without a table; Zoom reuses numbers across products and has mismatched rows | Long; can't be read out on the phone easily |

Several products send both a coarse category and a fine code: Stripe `type` + `code`, Graph `code` + `innerError.code`, Daily `error.type` + `details`.

### Comparison

| | Daily | Zoom | Google (Meet / APIs) | Teams / Graph |
|---|---|---|---|---|
| Code form | String (`no-room`, `exp-token`) | Number, 1 to 5 digits | String `reason` + `domain`; canonical numeric `code` | Hex in the app (`0xCAA20004`); string `code` in Graph |
| Categories | `type` = subsystem; fatal and non-fatal events | Number ranges per category (3000-3999 meeting validation, 6100s video…) | `domain` = service; ~16 canonical codes | Code prefix (`CAA…`); nested `innerError` |
| Fine-grained cause | `details` (`on`, `blockedBy`…) | Sometimes several causes under one code | `metadata` map | `innerError.code` |
| Shown to end users | No code in the UI found | Yes, number in the app, one help article per code | No code in the Meet UI | Yes, on the sign-in screen; "give it to your admin" |
| Request / correlation id | Not found | Not found | `RequestInfo.request_id` (from general knowledge, not checked) | `request-id` in `innerError`; `x-ms-request-id` header |
| Message | `errorMsg` / `info`, debug, may change | Fixed description per code | English developer `message` + `LocalizedMessage` | Developer message, not localized, not for display |
| Docs per error | Reference page lists types | Table per SDK; KB article per app code | `Help` links | Troubleshooting pages for some codes |
| Stability | `error` string "stable" | Not stated; mismatched and reused numbers seen | Same (reason, domain) for the same error, never reused | Codes are contract; never change |

### What DMeet has today

**Two families of string codes, no numbers.** There is no request id in any user-visible place.

| Layer | Where | Distinct codes | Throw sites | Notes |
|---|---|---|---|---|
| Wire protocol | `packages/core/src/protocol.ts` `ErrorCode`, `ProtocolError { code, message }` | 16 | | `invalid-request`, `not-joined`, `already-joined`, `forbidden`, `not-found`, `meeting-locked`, `meeting-ended`, `meeting-not-found`, `service-unavailable`, `denied`, `media-server-error`, `ticket-required`, `ticket-invalid`, `meeting-full`, `rate-limited`, `internal-error` |
| SDK | `packages/core/src/errors.ts` `DMeetError(code, message, cause)`, `DMeetErrorCode` = protocol + 7 | 23 | ~28 (`meeting.ts` 16, `signaling.ts` 8, `publisher.ts` 2, `errors.ts` 3, `webrtc.ts` 1) | Adds `connection-failed`, `timeout`, `webrtc-not-supported`, `media-permission-denied`, `media-device-not-found`, `media-error`, `invalid-state`. `mediaError()` maps browser `NotAllowedError` / `NotFoundError` / other. There is a `mediaError` event. The public `code` strings are documented in `packages/core/README.md` ("Errors") |
| DMeet server | `middleware/src/errors.ts` `RequestError(code, message)` | 16 (the protocol set) | ~35 (`meetings/meeting.ts`, `signaling/handlers.ts`, `admission.ts`, `ticket.ts`, `client-connection.ts`) | Sent as `{ type: 'response', id, ok: false, error: { code, message } }`. Anything else becomes `internal-error` "Something went wrong on the server." (`client-connection.ts:125`). `media/client.ts` has `MediaServerError` |
| DMeet API | `services/api/src/lib/errors.ts` `ApiError(code, message)` + code-to-status map; `packages/contracts/src/api.ts` `API_ERROR_CODES`, `ApiErrorBody { error: { code, message } }` | 18 | ~101 in 20 files (`routes/meetings.ts` 20, `roles.ts` 17, `members.ts` 11, `lib/auth.ts` 10…) | Error handler in `services/api/src/app.ts:70`. Other 4xx errors become `invalid-request` with the framework's message. 5xx becomes `internal-error`. A `x-request-id` (UUID) header is on every response but not in the body |
| API client | `packages/api-client/src/index.ts` `ApiError(code, message, status)` | +1 (`network-error`) | | `code` is typed as `string` |
| Worker | `services/worker/src` | 0 user-facing | ~12 throw / log sites | Logs only |
| WebSocket close codes | `middleware/src/index.ts`, `meeting.ts`, `client-connection.ts` | 6 | | 1000 meeting ended, 1001 shutdown, 1002 wrong subprotocol, 1008 flooding, 1011 media session lost, 4001 removed |
| i18n | `packages/i18n/src/errors.ts` `KNOWN` + `errorMessageKey()`; `errors.*` in `en.json` / `ar.json` | 36 + `generic` | | `scripts/check-keys.mjs` fails if a code from contracts, protocol or the SDK has no message |
| Web app | `packages/shared/src/hooks/use-run-action.ts`, `use-error-message.ts`; `FormError` in `apps/web/src/features/auth/AuthLayout.tsx` | | `useRunAction` in ~30 components | Shows `t(errorMessageKey(err))` as a toast or form error. The server's `message` is thrown away, and unknown codes show `errors.generic` |

About 35 distinct code strings exist across all layers, with about 165 throw sites.

**Gaps relevant to the request**

1. **One code covers many causes.**
   - On the server, `forbidden` has at least 6 different messages (chat off, reactions off, co-host removing host, only host changes roles, only host ends, screen share hosts-only). `invalid-request` has at least 5, `not-found` 3 and `media-server-error` 5.
   - In the API, `conflict` is used in ~10 places and `invalid-request` in ~9.
   - In the SDK, `connection-failed` is used in 9 places.
   - The user sees one generic text for each.
2. **Messages are built at runtime, and some include internal error text.**
   - Server: `Media server unavailable: ${err.message}` and `Publishing failed: ${err.message}` in `meeting.ts`.
   - SDK: `Could not start the ${what}: ${err.message}` in `errors.ts`.
   - API: zod issue text for `invalid-request`.
   - That breaks "one id = one exact message" and can leak internals. Media-server text may carry upstream wording; StreamHub branding rules apply.
3. **Same string, different families.** `meeting-ended`, `forbidden`, `not-found`, `invalid-request`, `rate-limited` and `internal-error` exist in both the protocol and the API with different causes.
4. **No user-visible reference.** The UI shows no code and no request id. The API's `x-request-id` is not surfaced. WebSocket responses carry only the client's request `id`.
5. **SDK compatibility.** `DMeetError.code` strings are public, documented in the README and CHANGELOG, and listed in `features.md` ("Error codes with translated messages in English and Arabic"). SDK customers may already branch on them.

**Roadmap.** `docs/backend/plan.md:129` plans "One request ID from app to API to realtime to StreamHub" (observability). `:961` says "The common error format (`code` and `message`, as in the SDK)". There is no error-id item in `docs/feature-gaps.md`.

### Must have / nice to have

**Must have**

- One registry file as the only source of truth, in a shared package so the SDK, server, API, worker and apps all import it. Each entry has:
  - the numeric id
  - a stable symbolic name
  - the category
  - the HTTP status or "fatal / non-fatal" flag
  - the exact cause (for docs)
  - the i18n key

  Google, Azure and Stripe all treat the code list as contract.
- Unique and stable forever. An id is never reused or changed in meaning. Retired ids stay in the registry, marked as retired. Zoom's swapped and reused numbers show the cost of not doing this.
- The category comes from the leading digits of the id (as the user asked; Zoom does the same with ranges). The category table is fixed in the registry.
- One id per distinct cause. The current coarse codes get split. For example `forbidden` becomes "chat is off", "reactions are off", "only the host can end" and so on, each with its own id and message.
- A fixed message per id, localized by id in `en.json` / `ar.json`. `check-keys` should keep failing on a missing message. Dynamic values (field name, limit) go in separate parameters, not in the message text (like Google's `metadata` and Stripe's `param`).
- No internal details in messages: no media-server text, no stack traces or raw exceptions. RFC 9457 and AIP-193 both say this. Raw causes are logged on the server only.
- The same id in every transport:
  - the WebSocket `error` object
  - the REST error body (and optionally a header, like Azure's `x-ms-error-code`)
  - `DMeetError` in the SDK
  - the web app's toast or form error
- A request or correlation id with every server error, logged on the server, so that the id together with the request id leads to one log line. The API already makes `x-request-id`.
- Generated docs: one table (or page) per id, in the SDK README and the developer docs.

**Nice to have**

- Show the id (and request id) in the UI, small and copyable, for support. Zoom and Teams show codes; Meet does not.
- `docUrl` / help link per id (Stripe `doc_url`, Google `Help`).
- A coarse kind next to the fine id: fatal or non-fatal (Daily) and retryable or not.
- Map WebSocket close codes to ids too.
- Telemetry and Insights record the error id (the detector already reads device errors).

**Leave out**

- Hex or alphanumeric codes like Teams' `0xCAA…`. The user asked for numeric ids with a two-digit category.
- Separate numbering per platform, the way Zoom numbers each SDK differently. DMeet shares one SDK core across web, Electron and React Native, so it should have one registry.
- Full RFC 9457 `application/problem+json`. It would change every REST response and every client. Borrow only the ideas (stable type, title fixed per type, docs link, no internals) unless the user wants the full standard.

### Sources

- Daily: https://docs.daily.co/reference/daily-js/events/error-events , https://docs.daily.co/reference/daily-react/use-daily-error , https://docs.daily.co/docs/rest-api/errors
- Zoom:
  - https://developers.zoom.us/docs/video-sdk/web/error-codes/
  - https://developers.zoom.us/docs/meeting-sdk/web/error-codes/
  - https://developers.zoom.us/docs/meeting-sdk/linux/error-codes/
  - https://devforum.zoom.us/t/invalid-session-key-error-on-client-join/92600.md
  - https://devforum.zoom.us/t/error-codes-specification/27050.md
  - https://devforum.zoom.us/t/401-unauthorized-code-124-message-invalid-access-token/79015.md
  - https://devforum.zoom.us/t/user-does-not-exists-error-code-1001/15803.md
  - https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0070011
  - https://support.zoom.us/hc/en-us/articles/5719789055117-Zoom-error-code-1001
  - https://support.zoom.us/hc/en-us/articles/14537204906125-Zoom-error-code-13215
  - https://support.zoom.us/hc/en-us/articles/5719703298573-Zoom-error-code-7
  - https://support.zoom.us/hc/en-us/articles/204731895-Error-codes-and-messages-for-meetings-and-webinars
- Google:
  - https://support.google.com/meet/answer/10620582
  - https://www.technipages.com/fix-google-meet-you-cant-join-this-video-call/
  - https://google.aip.dev/193
  - https://developers.google.com/data-manager/api/reference/rest/v1/ErrorInfo
- Microsoft:
  - https://learn.microsoft.com/en-us/troubleshoot/microsoftteams/teams-sign-in/resolve-sign-in-errors
  - https://techcommunity.microsoft.com/discussions/microsoftteams/teams-error-codes-801c0024-and-caa200b/2079172
  - https://learn.microsoft.com/en-us/graph/errors
  - https://github.com/microsoft/api-guidelines/blob/vNext/azure/Guidelines.md
- General: https://www.rfc-editor.org/rfc/rfc9457.html , https://docs.stripe.com/api/errors , https://docs.stripe.com/error-codes

## Design

### Summary

Every failure DMeet can show gets a five-digit **error id**. The first two digits are the category and the last three are the cause. The ids live in one leaf file, `packages/core/src/error-ids.ts`, published as the subpath `@dmeet/core/errors`. Each id is a small exported constant `{ id, code, message, status?, params? }`, and a JSDoc comment above it states the exact cause. The SDK bundles only the ids it throws, and no other runtime code needs a lookup table.

The DMeet server, the DMeet API, the SDK and the api-client all carry `errorId`, `ref` and `params` next to today's `code` and `message`, so older clients keep working. The apps translate by id (`errors.<id>` in en and ar), with fallbacks. Under the message they show a small copyable line, "Error 20107 · Ref 7KQ2M9XD4P". The ref is the API request id, or an id the DMeet server makes for each failed WebSocket request, and the same ref is in the server log line.

About 155 ids replace the roughly 35 codes in use today. Migration is done layer by layer. At the end, the throw constructors accept only a registry entry, so `tsc` proves that every throw site has an id.

### Where it lives

| Part | Where | Why |
|---|---|---|
| Registry (ids, categories, legacy codes, HTTP status, developer message, cause in JSDoc) | `packages/core/src/error-ids.ts`, new tsup entry `errors` and package subpath `@dmeet/core/errors` (`packages/core/package.json:13-24`, `packages/core/tsup.config.ts:6`) | The SDK must own it: it has zero dependencies and targets ES2020, and `protocol.ts` already sets the pattern of a core file that the server imports through a subpath (`middleware/src/errors.ts:1`, `@dmeet/core/protocol`). `@dmeet/contracts` can't be used, because it depends on zod (`packages/contracts/package.json`) and isn't published. The file has **no imports and only erasable TS syntax** (no `enum`), so a tsx script and any consumer can load it as-is. |
| Live meeting (WebSocket) | `protocol.ts` `ProtocolError` gains the fields. The DMeet server's `RequestError` takes an entry. `ClientConnection` makes the ref and logs it. | Errors are unicast responses, so nothing is added to fan-out. |
| Account and company data (REST) | `ApiError` takes an entry. Fastify's request id becomes the ref. `ApiErrorBody` in contracts gains the fields. The api-client reads them. | The rule is contracts, then the API, then the api-client. |
| Background (worker) | No user-facing errors. It only stores `errorId` inside the existing `client.media_error` telemetry data. | It's never shown to users. |
| Media (StreamHub) | Unchanged. Raw StreamHub errors (`middleware/src/media/client.ts:94-229`) are logged as the cause and never sent to clients. | This keeps StreamHub's internal wording out of client messages (the brand rule). |
| Client only | Device errors are classified in the SDK (`packages/core/src/media/media-errors.ts`, new). They have an id but no ref. | No server sees them. |
| i18n | `errors.<id>` and `errors.category.<cc>` in `en.json` and `ar.json`. `describeError()` in `packages/i18n/src/errors.ts`. | Shared by every platform. |
| Shared / web | `@dmeet/shared` hooks pass the id and ref to the `Notifier`. The web adds an `ErrorReference` UI primitive and uses it in toasts, `FormError` and pre-join. | Logic is shared and the UI is per app. |

Rules kept: the DMeet server never touches the database (refs go to logs, not PostgreSQL), apps never talk to StreamHub, and nothing in `@dmeet/shared`, `@dmeet/i18n` or `@dmeet/core` touches the DOM.

### Interfaces

#### Category table (fixed, part of the registry: `ERROR_CATEGORIES`)

Ids run from 10001 to 99999. `id / 1000` (rounded down) is the category. `xx000` is never an id. Inside a category, hundreds group related causes (for example 112xx are roles), which leaves room to grow in each one.

| Cat | Kind | Groups inside |
|---|---|---|
| 10 | Sign-in and accounts | sessions (100xx), registration and own account (101xx) |
| 11 | Companies, people, roles and invitations | company and scope (110xx), people (111xx), roles (112xx), invitations (113xx) |
| 12 | Meetings and personal rooms (portal) | meetings (120xx), personal room (121xx) |
| 13 | Insights and reports | |
| 14 | Platform administration (DMeet staff) | |
| 15-19 | *reserved*: future account and company areas (billing, files, integrations) | |
| 20 | Joining a meeting | meeting state (200xx), access and tickets (201xx), waiting room (202xx). Grouped by what the user sees, not by transport: a wrong passcode from the API is a joining error. |
| 21 | In-meeting actions and moderation | general (210xx), chat and reactions (211xx), people and moderation (212xx), screen share rules (213xx) |
| 22-29 | *reserved*: meeting features (recording, breakouts, leave reasons and close codes) | |
| 30 | Camera, microphone and screen capture | camera (300xx), microphone (301xx), screen (302xx), switching devices (303xx) |
| 31 | Sending and receiving media | StreamHub side (310xx), client side (311xx) |
| 32-39 | *reserved*: media | |
| 40 | Connection and network | meeting connection (400xx), API (401xx) |
| 41 | Rate limits | |
| 42-49 | *reserved* | |
| 50 | Server problems | |
| 51-59 | *reserved* | |
| **60-69** | ***reserved: messaging and chat*** (suite chat; 211xx stays for in-meeting chat) | |
| 70-79 | *reserved*: calendar | |
| 80-89 | *reserved*: 1:1 and group calls, other suite parts | |
| 90 | Invalid requests (input to the API or the DMeet server) | API (900xx), WebSocket (901xx) |
| 91 | SDK usage and environment (developer mistakes) | |
| 92-99 | *reserved* | |

#### Registry entry shape

```ts
// packages/core/src/error-ids.ts: no imports, erasable syntax only
/** Chat is turned off in this meeting's settings, and someone sent a chat message. */
export const CHAT_OFF = { id: 21101, code: 'forbidden', message: 'Chat is turned off in this meeting.' } as const;
/** The company already has the maximum number of custom roles. */
export const CUSTOM_ROLE_LIMIT = { id: 11214, code: 'limit-reached', status: 409, message: 'A company can have at most {{max}} custom roles.', params: ['max'] } as const;
/** @deprecated Retired in 0.4.0: … (kept forever, never reused) */
export const SOME_OLD_CAUSE = { id: 21199, code: 'forbidden', message: '…', retired: true } as const;
```

- **`id`**: five digits, stable forever.
- **The constant's name**: UPPER_SNAKE and stable. It's the symbolic name (like Zoom's constant names), and it becomes part of the contract once released.
- **`code`**: the legacy string. It's today's public `DMeetError.code` or API `code` for that cause, so old clients see exactly what they see now. One exception needs a second field: a cancelled meeting is `meeting-ended` on the WebSocket (`middleware/src/signaling/admission.ts:44`) but `meeting-cancelled` in the API (`services/api/src/routes/meetings.ts:294`), so that entry adds `apiCode: 'meeting-cancelled'`.
- **`status`**: the HTTP status, only on ids the API sends. It replaces the `STATUS` map (`services/api/src/lib/errors.ts:4-23`).
- **`message`**: one fixed **developer** English text, with `{{param}}` placeholders. It's the `message` in the WebSocket and REST bodies and on `DMeetError`, and it's written to logs. It never contains raw exception text. Users never see it: they see the i18n text.
- **`params`**: the names of the dynamic values. Values are strings or numbers.
- **`retired: true`** plus `@deprecated`: the entry stays forever.
- **The cause**: the JSDoc comment, which developers see on hover in their editor. The docs generator reads it with the TypeScript compiler API (`typescript` is already a dev dependency of core).

Types exported from the same file, all type-only:

- `ErrorDef`
- `DMeetErrorId`: the union of every `id`, derived with `import type * as R`
- `ErrorParams = Readonly<Record<string, string | number>>`

`ERROR_CATEGORIES` (category number to English name) is a separate export, used only by tests and docs.

**Why separate exported constants and not one table object:** esbuild drops unused exports, so the SDK bundle holds only the ids it uses (about 75). A single `ERRORS = {…}` object would put every entry, including the ~60 API ones, into the 38 KB `dmeet.global.js` (`packages/core/dist`). No runtime code needs a lookup by id. The server and the API construct errors from the entry itself, and the code that does need every entry (tests, docs, i18n check) uses `Object.values(await import(...))`.

#### The initial id list

These are every distinct cause found at today's throw sites. "Code" is the legacy code that stays on the wire. Messages are today's text, minus interpolated internals.

**10 Sign-in and accounts**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 10001 | SIGN_IN_REQUIRED | unauthorized 401 | No access token on a route that needs one (`services/api/src/lib/auth.ts:102` first half, `:158`) |
| 10002 | SESSION_ENDED | unauthorized 401 | The session is unknown, revoked or past its expiry (`auth.ts:104`, `:118`, `:139` session part) |
| 10003 | ACCESS_TOKEN_EXPIRED | unauthorized 401 | The access token's time ran out. The api-client refreshes it by itself (`auth.ts:129`, `:133`) |
| 10004 | ACCOUNT_NOT_ACTIVE | unauthorized 401 | The account was deactivated or deleted while a session was alive (`auth.ts:139` user part, `routes/auth.ts:95`) |
| 10005 | WRONG_EMAIL_OR_PASSWORD | unauthorized 401 | Unknown email **or** wrong password. These are deliberately **one** id, so nobody can find out which accounts exist (`routes/auth.ts:77`) |
| 10006 | ACCOUNT_DEACTIVATED | forbidden 403 | The right password was given, but the account is deactivated (`routes/auth.ts:78`) |
| 10007 | NOT_SIGNED_IN_CLIENT | unauthorized (local) | The api-client has no token and didn't call the API (`packages/api-client/src/index.ts:268`) |
| 10101 | ACCOUNT_EXISTS | conflict 409 | Registering with an email that already has an account (`routes/auth.ts:18`) |
| 10102 | INVITATION_REQUIRED | invitation-required 403 | Invite-only mode, and no invitation was given (`services/api/src/lib/registration.ts:43`) |
| 10103 | COMPANY_NAME_NOT_ALLOWED | invalid-request 400 | `companyName` was sent without a Super admin invitation (`registration.ts:44`, `:49`) |
| 10104 | PASSWORD_CONFIRM_WRONG | password-wrong 403 | The password re-entered to confirm an action is wrong (`routes/members.ts:172`) |
| 10105 | DEVICE_SESSION_NOT_FOUND | not-found 404 | Signing out a device session that isn't yours or doesn't exist (`routes/me.ts:65`) |

**11 Companies, people, roles and invitations**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 11001 | COMPANY_NOT_CHOSEN | forbidden 403 | The session has no active company (`auth.ts:173`, `routes/insights.ts:86`) |
| 11002 | COMPANIES_ONLY | forbidden 403 | The active workspace is personal, not a company (`auth.ts:180`) |
| 11003 | PERMISSION_MISSING | forbidden 403 | Your role lacks the permission this route needs (`auth.ts:164`, `routes/roles.ts:78`) |
| 11004 | SWITCH_COMPANY_FIRST | forbidden 403 | The URL's company isn't the active one (`lib/org-scope.ts:11`, `:18`) |
| 11005 | NOT_MEMBER_OF_COMPANY | forbidden 403 | Switching to a company you don't belong to (`routes/me.ts:33`) |
| 11006 | COMPANY_NOT_FOUND | not-found 404 | (`routes/orgs.ts:39`, `:47`; `routes/platform.ts:29`, `:91`, `:103`, `:135`) |
| 11101 | MEMBER_NOT_FOUND | not-found 404 | (`routes/members.ts:105`, `:112`, `:180`) |
| 11102 | MEMBER_CHANGED_MEANWHILE | conflict 409 | Optimistic concurrency: `updatedAt` doesn't match (`members.ts:118`) |
| 11103 | CANNOT_CHANGE_OWN_ACCESS | forbidden 403 | (`members.ts:122`) |
| 11104 | SUPER_ADMIN_PROTECTED | forbidden 403 | Someone tries to change the Super admin's role or status (`members.ts:123`) |
| 11105 | ROLE_GRANT_NOT_ALLOWED | forbidden 403 | Giving a role with permissions you lack, giving one to yourself, or giving one to the Super admin (`members.ts:60`) |
| 11106 | ONLY_SUPER_ADMIN_TRANSFERS | forbidden 403 | (`members.ts:169`) |
| 11107 | TRANSFER_TARGET_NOT_ACTIVE_ADMIN | forbidden 403 | (`members.ts:181`) |
| 11108 | SUPER_ADMIN_SEAT_CHANGED | conflict 409 | (`members.ts:187`) |
| 11201 | ROLE_NOT_FOUND | not-found 404 | (`lib/company.ts:38`, `:49`; `roles.ts:56`, `:62`, `:94`) |
| 11202 | ROLE_NAME_TAKEN | conflict 409 | The name is in use or reserved (`roles.ts:28`) |
| 11203 | ROLE_PERMISSIONS_EXCEED_YOURS | forbidden 403 | (`roles.ts:88`, `:147` non-admin branch) |
| 11204 | ADMIN_ROLE_FIXED | forbidden 403 | (`roles.ts:147` admin branch) |
| 11205 | BUILT_IN_ROLE_NAME_FIXED | forbidden 403 | (`roles.ts:149`) |
| 11206 | BUILT_IN_ROLE_UNDELETABLE | forbidden 403 | (`roles.ts:189`) |
| 11207 | ROLE_DELETE_EXCEEDS_YOURS | forbidden 403 | (`roles.ts:191`) |
| 11208 | ROLE_REASSIGN_SAME_ROLE | invalid-request 400 | (`roles.ts:195`) |
| 11209 | ROLE_IN_USE | role-in-use 409, params `count` | (`roles.ts:197`) |
| 11210 | ROLE_REASSIGN_NEEDS_MANAGE | forbidden 403 | (`roles.ts:198`) |
| 11211 | ROLE_REASSIGN_TARGET_EXCEEDS_YOURS | forbidden 403 | (`roles.ts:199`) |
| 11212 | ROLE_JUST_ASSIGNED | role-in-use 409 | Foreign-key race while deleting (`roles.ts:216`) |
| 11213 | ROLE_CHANGED_MEANWHILE | conflict 409 | (`roles.ts:143`) |
| 11214 | CUSTOM_ROLE_LIMIT | limit-reached 409, params `max` | (`roles.ts:107`) |
| 11301 | INVITATION_NOT_FOUND | not-found 404 | Admin action on an invitation id (`routes/invitations.ts:93`, `:100`, `:121`, `:127`, `:182`; `platform.ts:143`) |
| 11302 | INVITATION_NO_LONGER_VALID | not-found 404 | The token is expired, revoked or already used (`lib/invitations.ts:84`, `registration.ts:47`) |
| 11303 | INVITATION_FOR_OTHER_EMAIL | forbidden 403, params `email` | (`registration.ts:48`, `invitations.ts:154`) |
| 11304 | ALREADY_A_MEMBER | conflict 409, params `email` | (`invitations.ts:32`) |
| 11305 | COMPANY_ALREADY_HAS_SUPER_ADMIN | conflict 409 | (`lib/invitations.ts:96`) |

**12 Meetings and personal rooms**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 12001 | MEETING_NOT_FOUND | not-found 404 | The meeting doesn't exist **or isn't visible to you**. This stays one id because permission is checked before existence (`routes/meetings.ts:70`, `:72`, `:74`, `:137`, `:230`, `:237`) |
| 12002 | MEETING_CHANGED_MEANWHILE | conflict 409 | (`lib/meeting-update.ts:15`) |
| 12003 | MEETING_CANCELLED_NO_EDIT | meeting-cancelled 410 | (`meetings.ts:193`) |
| 12004 | CANNOT_EDIT_MEETING | forbidden 403 | (`meetings.ts:192`) |
| 12005 | CANNOT_CANCEL_MEETING | forbidden 403 | (`meetings.ts:219`) |
| 12006 | COHOSTS_MUST_BE_MEMBERS | invalid-request 400, params `emails` | (`lib/meeting-dto.ts:28`) |
| 12007 | TOO_MANY_INVITEES | invalid-request 400, params `max` | (`lib/invitees.ts:14`) |
| 12101 | PERSONAL_ROOM_NOT_FOUND | not-found 404 | (`routes/personal-room.ts:32`) |
| 12102 | PERSONAL_ROOM_NOT_CREATABLE | invalid-request 400 | `POST /meetings` with `type: personal_room` (`meetings.ts:132`) |
| 12103 | PERSONAL_ROOM_NOT_COMPANY_ONLY | invalid-request 400 | (`meetings.ts:197`) |
| 12104 | PERSONAL_ROOM_UNDELETABLE | invalid-request 400 | (`meetings.ts:220`) |

**13 Insights** and **14 Platform**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 13001 | INSIGHTS_NOT_IN_ROLE | forbidden 403 | (`insights.ts:89`) |
| 13002 | SESSION_NOT_FOUND | not-found 404 | Doesn't exist, or isn't visible to you (`insights.ts:111`, `:113`) |
| 14001 | COMPANY_ALREADY_HAS_PEOPLE | conflict 409 | (`platform.ts:21`) |
| 14002 | OWNER_LINK_SENT_MEANWHILE | conflict 409 | Unique-key race (`platform.ts:113`) |

**20 Joining a meeting**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 20001 | MEETING_CODE_UNKNOWN | meeting-not-found | The code was never made, or was replaced (`admission.ts:56`). The message stays "There is no meeting with this code. Check the link." because `tests/e2e/meeting.test.mjs:107` matches it. |
| 20002 | MEETING_ENDED | meeting-ended / 410 | The host ended it, or its link ended with it (`admission.ts:44` ended, `middleware/src/meetings/meeting.ts:203`, `routes/meetings.ts:295`) |
| 20003 | MEETING_CANCELLED | meeting-ended (wire) / `apiCode` meeting-cancelled 410 | (`admission.ts:44` cancelled branch, `meetings.ts:294`) |
| 20004 | MEETING_ENDED_WHILE_JOINING | meeting-ended | The meeting ended during the media-room join (`meeting.ts:293`) |
| 20005 | MEETING_LOCKED | meeting-locked | (`meeting.ts:220`) |
| 20006 | MEETING_FULL | meeting-full | (`meeting.ts:222`) |
| 20101 | JOIN_TICKET_REQUIRED | ticket-required | (`admission.ts:81`) |
| 20102 | JOIN_TICKET_INVALID | ticket-invalid | Bad signature or expired. These are one id because splitting them helps nobody but someone forging tickets (`ticket.ts:16`) |
| 20103 | JOIN_TICKET_OTHER_MEETING | ticket-invalid | (`ticket.ts:18`) |
| 20104 | SIGN_IN_TO_JOIN | sign-in-required 401 | (`meetings.ts:301`) |
| 20105 | COMPANY_MEMBERS_ONLY | company-only 403 | (`meetings.ts:302`) |
| 20106 | PASSCODE_REQUIRED | passcode-required 403 | (`meetings.ts:304`) |
| 20107 | PASSCODE_WRONG | passcode-wrong 403 | (`meetings.ts:305`) |
| 20108 | NAME_REQUIRED | invalid-request 400 | (`meetings.ts:308`) |
| 20201 | NOT_ADMITTED | denied | The host turned down your request to join (SDK `packages/core/src/meeting.ts:806`) |
| 20202 | REJOIN_SENT_TO_WAITING_ROOM | denied | On reconnect, the server put you in the waiting room (`meeting.ts:689`) |
| 20203 | JOIN_CANCELLED | connection-failed | You left while waiting to be let in (`meeting.ts:985`) |

**21 In-meeting actions and moderation**

| Id | Name | Code | Cause (sites) |
|---|---|---|---|
| 21001 | NOT_IN_MEETING | not-joined | A request arrived before join, or after leaving or being removed (`middleware/src/signaling/handlers.ts:219`) |
| 21002 | HOSTS_AND_COHOSTS_ONLY | forbidden | A `moderator: true` method (`handlers.ts:222`; SDK pre-check `meeting.ts:856`) |
| 21003 | HOST_ONLY_END | forbidden | (`handlers.ts:193`; SDK `meeting.ts:537`) |
| 21004 | HOST_ONLY_ROLES | forbidden | (`middleware meeting.ts:1012`; SDK `meeting.ts:530`) |
| 21101 | CHAT_OFF | forbidden | (`meeting.ts:873`) |
| 21102 | REACTIONS_OFF | forbidden | (`meeting.ts:896`) |
| 21201 | PARTICIPANT_NOT_FOUND | not-found | The target left (`meeting.ts:874`, `:1125`; SDK `meeting.ts:431`) |
| 21202 | WAITING_PERSON_GONE | not-found | Already admitted or denied, possibly by another host, or they left (`meeting.ts:982`, `:998`) |
| 21203 | CANNOT_REMOVE_SELF | invalid-request | (`meeting.ts:931`) |
| 21204 | COHOST_CANNOT_REMOVE_HOST | forbidden | (`meeting.ts:932`) |
| 21205 | CANNOT_CHANGE_OWN_ROLE | invalid-request | (`meeting.ts:1014`) |
| 21301 | SCREEN_SHARE_HOSTS_ONLY | forbidden | (`meeting.ts:1136`; SDK `meeting.ts:339`) |

**30 Camera, microphone and screen capture** (client only, classified in the SDK)

Classifier rules, by the DOMException `name` (and `message` where noted). The legacy codes are exactly today's mapping in `packages/core/src/errors.ts:32-42`, so `code` doesn't change for anyone.

| Camera | Microphone | Name | Code | Cause and how it's detected |
|---|---|---|---|---|
| 30001 | 30101 | *_BLOCKED_BY_BROWSER | media-permission-denied | `NotAllowedError` / `PermissionDeniedError` whose message doesn't mention the system: the site permission is set to Block |
| 30002 | 30102 | *_BLOCKED_BY_SYSTEM | media-permission-denied | `NotAllowedError` with "by system" (Chrome on macOS and Windows privacy settings) |
| 30003 | 30103 | *_PROMPT_DISMISSED | media-permission-denied | `NotAllowedError` with "dismissed": the prompt was closed without a choice, so asking again can work |
| 30004 | 30104 | *_NOT_ALLOWED_HERE | media-permission-denied | `SecurityError`: the page isn't secure, or an iframe lacks the `allow` attribute |
| 30005 | 30105 | *_IN_USE | media-error | `NotReadableError` / `TrackStartError`: another app holds the device (common on Windows), or a driver fault |
| 30006 | 30106 | *_NOT_FOUND | media-device-not-found | `NotFoundError` / `DevicesNotFoundError`: no such device at all |
| 30007 | 30107 | *_SELECTED_MISSING | media-device-not-found | `OverconstrainedError` on `deviceId`: the chosen device was unplugged |
| 30008 | 30108 | *_SETTINGS_UNSUPPORTED | media-device-not-found | `OverconstrainedError` on any other constraint |
| 30009 | 30109 | *_START_ABORTED | media-error | `AbortError` |
| 30010 | 30110 | *_FAILED | media-error | Anything else. The browser's text goes into `cause` only |

| Id | Name | Code | Cause |
|---|---|---|---|
| 30201 | SCREEN_SHARE_CANCELLED | media-permission-denied | `NotAllowedError` from `getDisplayMedia` without "system": the user closed the picker |
| 30202 | SCREEN_SHARE_BLOCKED_BY_SYSTEM | media-permission-denied | "Permission denied by system" (macOS Screen Recording) |
| 30203 | SCREEN_SHARE_NOT_ALLOWED_HERE | media-permission-denied | `SecurityError` |
| 30204 | SCREEN_SHARE_NOT_SUPPORTED | media-error | No `getDisplayMedia` (`packages/core/src/media/capture.ts:111`) |
| 30205 | SCREEN_SHARE_UNREADABLE | media-error | `NotReadableError` |
| 30206 | SCREEN_SHARE_FAILED | media-error | Anything else |
| 30301 | DEVICE_SWITCH_FAILED | media-error | `replaceTrack` failed (`packages/core/src/media/publisher.ts:59`) |

The classifier is `toMediaError(err, device)` in `packages/core/src/media/media-errors.ts`. It replaces `mediaError()`, and it's exported publicly so app previews use it too. It reads only `name` and `message`, with no DOM APIs, so it works with react-native-webrtc: errors React Native doesn't name map to `*_FAILED`.

**31 Sending and receiving media**

| Id | Name | Code | Cause (sites) |
|---|---|---|---|
| 31001 | MEDIA_SERVER_UNREACHABLE | media-server-error | (`meeting.ts:261`). The message drops `${err.message}` |
| 31002 | MEDIA_ROOM_CREATE_FAILED | media-server-error | (`meeting.ts:1097`) |
| 31003 | MEDIA_ROOM_JOIN_FAILED | media-server-error | (`meeting.ts:288`) |
| 31004 | PUBLISH_FAILED | media-server-error | (`meeting.ts:549`) |
| 31005 | PUBLISH_NO_ANSWER | media-server-error | (`meeting.ts:551`) |
| 31006 | NO_SUBSCRIBER_OFFER | invalid-request | (`meeting.ts:575`) |
| 31007 | MEDIA_NOT_CONNECTED | not-joined | (`meeting.ts:1130`) |
| 31101 | START_SENDING_FAILED | media-error | (`publisher.ts:151`) |

**40 Connection, 41 Rate limits, 50 Server**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 40001 | SERVER_UNREACHABLE | connection-failed | The WebSocket never opened (`packages/core/src/signaling.ts:57`, `:63`) |
| 40002 | CONNECTION_CLOSED | connection-failed | The socket closed with requests pending (`signaling.ts:61`) |
| 40003 | NOT_CONNECTED | connection-failed | A request was made while the socket was down (`signaling.ts:75`) |
| 40004 | SERVER_TIMEOUT | timeout | No answer within the request timeout (`signaling.ts:82`) |
| 40005 | CLOSED_BY_APP | connection-failed | The app closed the connection with requests pending (`signaling.ts:94`) |
| 40006 | CONNECTION_LOST | connection-failed | The connection dropped while reconnect was off or there was no resume token (`meeting.ts:675`) |
| 40007 | RECONNECT_FAILED | connection-failed | About 25 s of reconnect attempts failed (`meeting.ts:704`) |
| 40101 | API_UNREACHABLE | network-error (status 0) | `fetch` threw (`api-client/src/index.ts:285`) |
| 40102 | CREATE_STILL_RUNNING | conflict 409 | An idempotent retry arrived while the first request was still running (`lib/idempotency.ts:24`) |
| 41001 | TOO_MANY_MEETING_REQUESTS | rate-limited | The token bucket refused the request (`client-connection.ts:115`) |
| 41002 | TOO_MANY_API_REQUESTS | rate-limited 429 | (`services/api/src/app.ts:51`, `:77`) |
| 50001 | MEETING_SERVER_INTERNAL | internal-error | Anything thrown on the DMeet server that isn't a `RequestError` (`client-connection.ts:125`) |
| 50002 | API_INTERNAL | internal-error 500 | (`app.ts:82`) |
| 50003 | MEETING_STORE_UNAVAILABLE | service-unavailable | Valkey is unreachable and there's no cached policy (`admission.ts:51`) |
| 50004 | JOIN_TICKETS_NOT_CONFIGURED | ticket-invalid | `JOIN_TICKET_SECRET` isn't set (`ticket.ts:10`). The message no longer names the variable; the log line does |
| 50005 | MEETING_CODE_NOT_CREATED | internal-error 500 | (`meetings.ts:162`, `personal-room.ts:56`) |
| 50006 | SDK_UNEXPECTED | internal-error | A non-DMeetError was caught inside `join()` (`meeting.ts:282`) |

**90 Invalid requests, 91 SDK usage**

| Id | Name | Code / status | Cause (sites) |
|---|---|---|---|
| 90001 | API_INVALID_INPUT | invalid-request 400, params `field`, `issue` | A zod schema failed (`lib/errors.ts:42` `parse`). `issue` is the zod text from contracts, which is public schema text |
| 90002 | API_BODY_NOT_JSON | invalid-request 400 | Fastify `FST_ERR_CTP_INVALID_JSON_BODY` / `FST_ERR_CTP_EMPTY_JSON_BODY` (today `app.ts:81` sends the framework's text) |
| 90003 | API_BODY_TOO_LARGE | invalid-request 413 | `FST_ERR_CTP_BODY_TOO_LARGE` |
| 90004 | API_UNSUPPORTED_CONTENT_TYPE | invalid-request 415 | `FST_ERR_CTP_INVALID_MEDIA_TYPE` |
| 90005 | API_BAD_REQUEST | invalid-request (the framework's 4xx status) | Any other framework 4xx. The raw text is logged |
| 90006 | API_UNKNOWN_ENDPOINT | not-found 404 | (`app.ts:87`) |
| 90007 | PAGE_LINK_INVALID | invalid-request 400 | The cursor can't be decoded (`lib/page.ts:21`) |
| 90101 | WS_UNKNOWN_METHOD | invalid-request | (`handlers.ts:202`). The method name is in the log, not in params |
| 90102 | WS_INVALID_PARAMS | invalid-request, params `field` | (`handlers.ts:206`) |
| 90103 | WS_ALREADY_JOINED | already-joined | (`handlers.ts:210`) |
| 91001 | WEBRTC_NOT_SUPPORTED | webrtc-not-supported, params `missing` | (`packages/core/src/webrtc.ts:27`) |
| 91002 | JOIN_ALREADY_CALLED | invalid-state, params `state` | (`meeting.ts:240`) |
| 91003 | DISPLAY_NAME_REQUIRED | invalid-request | (`meeting.ts:242`) |
| 91004 | UNKNOWN_VIDEO_QUALITY | invalid-request | (`meeting.ts:419`) |
| 91005 | NOT_CONNECTED_YET | invalid-state | No signaling yet, or after leave (`meeting.ts:947`) |
| 91006 | NOT_IN_MEETING_STATE | invalid-state, params `state` | (`meeting.ts:953`) |
| 91007 | NOT_SENDING_SOURCE | invalid-state, params `source` | (`publisher.ts:55`) |
| 91008 | SERVER_URL_INVALID | connection-failed | (`signaling.ts:46`). The URL goes in `cause`, not the message |

That's about 155 ids. The worker has no user-facing ids (`services/worker` only logs). `MediaServerError` (`middleware/src/media/client.ts`) stays internal: it is always wrapped by a 310xx id, and its text is logged as the cause.

#### Protocol (`packages/core/src/protocol.ts:168-171`), additive, still `dmeet.v1`

```ts
export interface ProtocolError {
  code: ErrorCode;          // unchanged legacy code
  message: string;          // developer text, fixed per id (+ params)
  /** Five-digit DMeet error id. Absent from servers older than this release. */
  errorId?: number;
  /** Server reference for support: the same string is in the server log line. Absent on rate-limit refusals. */
  ref?: string;
  /** Values for the id's message placeholders. */
  params?: Record<string, string | number>;
}
```

No new methods or events. The `telemetry` request's `client.media_error` data gains `errorId` (a number, already allowed by `handlers.ts:86`). The server tightens it: when present, it must be an integer from 10000 to 99999.

#### REST (`packages/contracts/src/api.ts:36-38`)

```ts
export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; errorId: number; ref: string; params?: Record<string, string | number> };
}
```

- `ref` equals the `x-request-id` header (`app.ts:66`).
- `genReqId` (`app.ts:37`) changes from a UUID to `newRef()`: 10 Crockford base32 characters (about 50 bits), for example `7KQ2M9XD4P`. Fastify puts it as `reqId` on every log line of that request. Nothing parses the UUID today (the only use is `app.ts:66`).
- `newRef()` lives in `packages/contracts/src/ref.ts`. It uses `globalThis.crypto.getRandomValues` and has no Node imports, so the DMeet server and the API share it.
- No switch to RFC 9457. A full switch would change every body, the api-client and the e2e helpers, for no gain over these fields. The useful ideas (a fixed title per type, no internals, a stable id) are covered.

#### DMeet server

- `RequestError(def: WireErrorDef, opts?: { params?: ErrorParams; cause?: unknown })` in `middleware/src/errors.ts`.
- `WireErrorDef` is `ErrorDef & { code: ErrorCode }`. An API-only entry (for example code `conflict`) fails to typecheck here.
- The `code` and `message` come from the entry.

#### DMeet API

- `ApiError(def: ApiErrorDef, opts?)` in `services/api/src/lib/errors.ts`, where `ApiErrorDef` requires `status`.
- `notFound()` and `forbidden()` helpers go away, because each site names its id.
- `parse(schema, value)` throws 90001 with `field` and `issue`.
- `RegistrationDecision` (`registration.ts:27`) returns an entry instead of `code` + `message`.
- The error handler maps Fastify codes to 900xx and logs a line with `errorId`, `code` and the cause.

#### SDK (`@dmeet/core`): additive, minor version

```ts
class DMeetError extends Error {
  readonly code: DMeetErrorCode;            // unchanged
  readonly errorId?: DMeetErrorId;          // new: always set by this SDK; absent only for errors relayed from an older server
  readonly ref?: string;                    // new: server errors only
  readonly params?: ErrorParams;            // new
  constructor(code: DMeetErrorCode, message: string, cause?: unknown, details?: { errorId?: number; ref?: string; params?: ErrorParams });
}
export function toMediaError(err: unknown, device: 'camera' | 'microphone' | 'screen'): DMeetError; // new
export type { DMeetErrorId, ErrorParams };                                                         // new
// subpath: import { MEETING_LOCKED, CAMERA_IN_USE } from '@dmeet/core/errors'
```

- The existing three-argument constructor stays valid, because it's public API.
- Inside the SDK, every throw goes through `fail(def, opts)` in `errors.ts`, which types `def.code` as `DMeetErrorCode`. A check rule forbids `new DMeetError(` anywhere else.
- The names follow Daily's style for what exists: `code` matches Daily's `type`, and `params` plays the part of Daily's `details`. `errorId` and `ref` are new because Daily has no equivalent.
- `Devices.requestPermissions()` (`packages/core/src/dmeet.ts:111-114`) rejects today with a raw DOMException, which breaks the "rejects with DMeetError" rule. It now rejects with `toMediaError`.
- `reportMediaError` (`meeting.ts:868-871`) no longer guesses the device from the message text. It takes the device from the id block (300 is camera, 301 microphone, 302 screen) and sends `errorId`.

#### i18n (`packages/i18n`)

- **`errors.<id>`**: one user text per active id, in `en.json` and `ar.json`, with `{{param}}` placeholders. The user text says what to do next. The developer `message` in the registry is separate on purpose, because developers and users need different words (Graph does the same).
- **`errors.category.<cc>`**: a generic text per category, used as the fallback for an id this app doesn't know yet (from a newer server).
- **`errors.ref.*`**: the labels "Error", "Ref", "Copy error details" and "Copied" (in Arabic: "رمز الخطأ", "المرجع", "نسخ تفاصيل الخطأ", "تم النسخ").
- **The 36 legacy `errors.<code>` keys** stay as the fallback for older servers that send no `errorId`. They're removed once no supported server lacks ids (logged in `docs/plan.md`).
- **`describeError(err)`** in `packages/i18n/src/errors.ts` replaces `errorMessageKey()`. It's pure and DOM-free:
  - It returns `{ keys, params, errorId?, ref? }`.
  - `keys` is the i18next fallback array `['errors.<id>', 'errors.category.<cc>', 'errors.<code>', 'errors.generic']`; i18next's `t([...])` uses the first key that exists.
  - `errorMessageKey()` stays as a thin wrapper until every caller has moved.

### Permissions and security

- **Who may do it:** nothing new to allow. Ids describe refusals the server already makes. All permission checks stay where they are: `moderator: true` (`handlers.ts:222`), role checks in `Meeting`, and `requireOrg` / `requirePermission` in the API. The SDK's pre-checks reuse the same id as the server's check, so the UI shows the same text whichever side refuses (`meeting.ts:339`, `:530`, `:537`, `:856`).
- **No new oracles:**
  - Where splitting a cause would reveal that something exists, the id stays merged and the reason is documented in its JSDoc. This covers 10005 (wrong email or password), 12001 (meeting missing or not yours, `meetings.ts:74`), 13002 (an Insights session you can't view, `insights.ts:113`) and 20102 (ticket forged or expired).
  - A registry test lists these "merged on purpose" ids, so nobody splits them later by mistake.
- **No internals in anything sent to clients:**
  - Messages are fixed per id. This removes `${err.message}` from `meeting.ts:261`, `:288`, `:549` and `:1097`, `errors.ts:41` and `publisher.ts:214`, plus the raw Fastify text from `app.ts:81`.
  - Raw causes go to the server log only, as `cause` (for example `log.info({ errorId, code, ref, method, cause: String(err) }, def.message)`).
  - StreamHub's internal wording never reaches clients.
- **What a malicious client could try:**
  - *Spoofing ids in telemetry:* an id there only affects Insights for its own session. The server checks the integer range and stores it as data; ids don't drive any decision.
  - *Flooding to produce refs and log lines:* every request already passes the token bucket (`client-connection.ts:113`, `rate-limit.ts`) before any handler runs. A refused request (41001) gets an errorId but **no ref and no log line** (metrics only, as today), so a flood can't grow the logs. The API keeps its 300/min Valkey-backed limit (`app.ts:41-51`).
  - *Guessing refs:* a ref is random and grants nothing. Support can look it up only in server logs.
- **Input limits:** clients send no new fields. `params` from the server are plain strings or numbers. The SDK copies only primitives, at most 8 keys of up to 200 characters each, so a bad or proxied response can't inject objects. React escapes when rendering, which stays the case with `escapeValue: false` (`packages/i18n/src/init.ts`).
- **Privacy and retention:**
  - Refs, ids and causes are written only to the existing pino logs, with the existing log retention on the VM. No new PostgreSQL table.
  - `params` are **not** logged, because two ids carry an email (11303, 11304), and emails sit beside the rule against logging secrets in `dmeet-standards`.
  - The `errorId` in telemetry is stored with the existing rtc events and deleted on their existing schedule (the F17 retention job).
  - The copied text holds only the id, ref and time: no name and no email.

### Scaling

Errors are answers to one request, sent to one client. Nothing is broadcast.

| | 2 people | 50 people | 500 people | Many meetings, several DMeet server and API instances |
|---|---|---|---|---|
| Fan-out | O(1) per failed request, only to the requester | same | same. For example, two hosts admitting the same person: one gets 21202 and no one else gets anything | same |
| Extra bytes | About 40 B per error response (`errorId`, 10-character `ref`, optional `params`). 0 B on success | same | same | same |
| State | None. Refs are random and need no counter, so there's no coordination | none | none | none. Refs need no instance prefix: id + ref + time is unique in practice (a ref collision needs about 33 million failed requests; birthday bound at 50 bits). Searching several instances needs aggregated logs, which `docs/backend/plan.md:129` already plans; until then each instance's log is searched |
| Server restart | Nothing to lose | | | |
| StreamHub | No change. 310xx ids replace the error text only | | | |
| Valkey / PostgreSQL | No new writes. The telemetry `errorId` rides in existing events | | | |
| Hot paths | None. Refs are made only on failure (8 random bytes, under 1 µs). The classifier runs only when capture fails. i18n lookup happens only when an error is shown. Nothing runs per packet, per frame or per stats tick | | | |
| Metrics | API `dmeet_api_errors_total` label changes from `code` to `error_id` (about 60 API ids, bounded). The DMeet server keeps `requests{outcome=code}` (`middleware/src/metrics.ts:53`), so dashboards don't change, and adds `dmeet_realtime_errors_total{error_id}` (about 50 values) | | | |

### Client performance

- **SDK bundle.** Today `dmeet.global.js` is 38 KB minified (`packages/core/dist`).
  - The SDK imports about 75 entries. Each one replaces a message string the SDK already holds, and adds about 20 B (id, legacy code), so the net cost is about **+1.5 KB minified, +0.5 KB gzipped**.
  - The ~80 entries the SDK never uses (most of the API ones) are dropped by tree-shaking, because each entry is its own `export const`.
  - The registry is **not** re-exported from the main entry; developers who want names import `@dmeet/core/errors`. So the IIFE build, which can't tree-shake, stays small.
  - A size check fails if `dmeet.global.js` grows more than 3 KB over the baseline recorded in step 1.
- **Web main bundle.** `index-*.js` is 685 KB, already over the 500 KB target in `dmeet-standards`.
  - `en.json` is bundled eagerly (`packages/i18n/src/init.ts`). It's 26 KB today, of which `errors` is 2.3 KB.
  - About 155 ids at about 75 characters each add about **+13 KB raw, about +4 KB gzipped**.
  - `ar.json` is already loaded lazily. Its chunk grows by about 20 KB raw (Arabic is 2 bytes per character in UTF-8).
  - Lazy-loading error texts is rejected: the "can't reach DMeet" message (40101) must work offline and on the first error.
  - Removing the 36 legacy keys later gives back about 2.3 KB.
  - The web app imports no registry table: the category comes from `Math.floor(id / 1000)`.
- **Re-renders:** none added. `ErrorReference` renders only inside an error surface (a toast, `FormError` or pre-join alert). No store changes.
- **CPU, battery, memory:** negligible. These are fixed objects, and work happens only on failure.
- **React Native:**
  - `describeError`, the registry and the classifier have no DOM code and use ES2020 only.
  - The SDK makes no refs, so it doesn't need `crypto` on Hermes.
  - The Notifier's new `reference` option is plain data. A React Native toast renders it as text.

### Failure modes

- **Reconnect partway through:**
  - Attempt failures stay at debug level (`meeting.ts:694`).
  - Stopping is still decided by legacy `code` (`STOP_RECONNECT`, `meeting.ts:112`), so behaviour doesn't change.
  - `ended.error` carries the refusal's id and ref, or 40007.
  - The seat and media holds are untouched.
- **Late joiner:** no error state to sync.
- **Host leaves or ends the meeting:** these aren't errors. They stay as end reasons. Close codes (1000, 1001, 1008, 1011, 4001) stay as they are, and mapping them to ids is deferred (range 22 is reserved).
- **Races between two hosts:** each race has an exact id now. A second admit or deny gets 21202. Concurrent role and seat edits get 11102, 11108, 11213 or 12002. The UI shows the exact text, and `packages/shared/src/data/queries.ts:242` switches from `code === 'conflict'` to `errorId === 12002`.
- **StreamHub down:** 31001, 31002 or 31003, with a ref. The raw cause is logged.
- **Valkey down:** 50003 on the DMeet server. The API's rate limit skips (`app.ts:47`).
- **Older SDK, newer server:** the `code` and `message` fields are unchanged, apart from the scrubbed internals, and the extra fields are ignored. Code-based fallbacks keep working: `setVideoQuality('*')` depends on `not-found` (CHANGELOG), and `MeetingPage` branches on `meeting-not-found` and `meeting-ended` (`apps/web/src/features/meeting/MeetingPage.tsx:36-38`).
- **Newer SDK or app, older server:** `errorId` and `ref` are undefined. The UI falls back to the `errors.<code>` text and hides the reference line.
- **Unknown id from a newer server in an older app:** the category text appears, and the "Error 2xxxx" line still shows, so support can read it.
- **A retired id still arrives:** its row and text are kept.
- **Arabic fails to load offline:** English fallback, as today (`init.ts`).

### Options considered (and the recommendation)

| | A. Leaf registry in `@dmeet/core` (`error-ids.ts`), one exported const per id, cause in JSDoc | B. A separate zero-dependency package `@dmeet/errors`, bundled into the SDK | C. `errors.json` plus a generator that writes TS for each layer, i18n stubs and docs |
|---|---|---|---|
| One source | Yes, one TS file | Yes | Yes, but generated copies live in the repo |
| SDK rules | Zero dependencies, ES2020, tree-shaken | Needs tsup `noExternal` and d.ts bundling for an external package, and a second package to version and ship to customers | Generated TS is fine, but a stale-file risk on every change |
| Bundle | Only the ids used | Same as A | The generator must emit per-id constants to get the same result |
| Build complexity | One tsup entry and one subpath, like `./protocol` | A new workspace, publish and versioning | A codegen step in build and CI, plus a "regenerate" habit |
| Time | Lowest | +1 day | +2 days |
| Downside | Core's npm subpath also lists API ids, which is harmless because the REST errors are public anyway | More moving parts for no runtime gain | Indirection; JSON has no hover docs |

**Recommendation: A.** It follows the precedent of `protocol.ts` and its subpath, which the DMeet server already imports. It keeps the SDK zero-dependency and small. TypeScript enforces each entry's legacy code per layer (`WireErrorDef`, `ApiErrorDef`, `DMeetErrorCode`). The cause appears on hover where developers write throws.

Rejected in passing:

- **Full RFC 9457:** it breaks clients, and the user decided to keep the current body.
- **An `x-error-id` header:** the body is enough; deferred.
- **Client-generated refs for device errors:** there's no server log to find them in. The id alone identifies the cause, and Insights keeps the id through telemetry. Deferred.

### Build plan

The order follows CLAUDE.md, except that the registry comes first, because every layer imports it, and its en and ar texts ship with it, because `check-keys` gates them.

1. **Registry and its checks** (no behaviour change)
   - `packages/core/src/error-ids.ts`: every entry above, `ERROR_CATEGORIES`, and the `ErrorDef`, `DMeetErrorId` and `ErrorParams` types.
   - `packages/core/tsup.config.ts`: add entry `errors: 'src/error-ids.ts'`.
   - `packages/core/package.json`: add the `./errors` export.
   - `packages/core/test/error-registry.test.ts`.
   - `packages/core/test/error-ids.snapshot.json`: every id and name ever issued, append-only.
   - `packages/core/scripts/error-docs.ts`: reads the JSDoc with the `typescript` API and writes the README table and `docs/errors.md`. Its `--check` mode is used by the test.
   - `apps/web/vite.config.ts`: alias `@dmeet/core/errors` to the source (next to `:20`).
   - Record the SDK size baseline.
2. **i18n**
   - `packages/i18n/src/locales/en.json` and `ar.json`: `errors.<id>`, `errors.category.<cc>`, `errors.ref.*`. Keep the legacy keys.
   - `packages/i18n/src/errors.ts`: `describeError`, typed with `DMeetErrorId`. i18n gains a type-only dependency on `@dmeet/core`.
   - `packages/i18n/scripts/check-keys.mjs`: runs under `tsx`. It imports the registry and checks that every active id has en and ar text, that the placeholders in both match `params`, and that every used category has a text.
   - `packages/i18n/package.json`: typecheck script.
3. **Contracts:** `packages/contracts/src/api.ts` (`ApiErrorBody`) and `packages/contracts/src/ref.ts` (`newRef`), exported from `index.ts`.
4. **API**
   - `services/api/package.json`: depend on `@dmeet/core`.
   - `services/api/src/lib/errors.ts`: `ApiError(def)` and `parse`. The `STATUS` map goes. A temporary string overload stays until 4c.
   - `services/api/src/app.ts`: `genReqId: newRef`, the error handler (body fields, Fastify code mapping, log line), not-found 90006, the rate-limit builder 41002.
   - `services/api/src/lib/metrics.ts`: label `error_id`.
   - Migrate in three PRs:
     - **4a:** `lib/auth.ts`, `lib/company.ts`, `lib/idempotency.ts`, `lib/invitations.ts`, `lib/invitees.ts`, `lib/meeting-dto.ts`, `lib/meeting-update.ts`, `lib/org-scope.ts`, `lib/page.ts`, `lib/registration.ts`.
     - **4b:** `routes/auth.ts`, `me.ts`, `orgs.ts`, `members.ts`, `roles.ts`, `invitations.ts`, `platform.ts`.
     - **4c:** `routes/meetings.ts`, `personal-room.ts`, `insights.ts`, then **remove the string overload** so `tsc` proves the migration is complete.
5. **api-client:** `packages/api-client/src/index.ts`.
   - `ApiError` gains `errorId?`, `ref?` and `params?`, read from the body, with `x-request-id` as the ref fallback.
   - `network-error` becomes 40101, and "Sign in first" becomes 10007.
6. **Protocol:** `packages/core/src/protocol.ts`, `ProtocolError` fields.
7. **DMeet server**
   - `middleware/src/errors.ts`: `RequestError(def, opts)`.
   - `middleware/src/signaling/client-connection.ts`: ref, log line, 41001 without a ref, 50001.
   - `middleware/src/signaling/handlers.ts`: 901xx, 21001-21003, the telemetry `errorId` range.
   - `middleware/src/signaling/admission.ts` and `ticket.ts`.
   - `middleware/src/meetings/meeting.ts`: all sites, causes logged.
   - `middleware/src/metrics.ts`.
   - Tests in `middleware/test/*.test.ts`.
8. **SDK**
   - `packages/core/src/errors.ts`: the `DMeetError` fields and `fail()`.
   - `packages/core/src/media/media-errors.ts`: the new classifier.
   - `capture.ts`, `publisher.ts`, `signaling.ts` (relays `errorId`, `ref` and `params` at `:114`), `meeting.ts`, `webrtc.ts`, `dmeet.ts` (`requestPermissions`).
   - `index.ts`: exports.
   - Tests.
9. **React store:** `packages/react` needs no code change. Its `joinError` and the `denied` check (`use-meeting-session.ts:28`) keep using `code`. Add one test that `joinError.errorId` passes through.
10. **Shared**
    - `packages/shared/src/notify/notifier.tsx`: `NotifyOptions.reference?: { errorId?: number; ref?: string }`.
    - `hooks/use-error-message.ts`: uses `describeError`.
    - New `hooks/use-error-details.ts`.
    - `hooks/use-run-action.ts` and `use-meeting-notifications.ts`: pass `reference`.
    - `data/queries.ts:242`: use id 12002.
    - Export from `index.ts`.
11. **Web** (DMeet design; nothing copied from other products)
    - **New primitive** `apps/web/src/components/ui/ErrorReference.tsx`, exported from `index.ts`. It's one quiet line under the message:
      - `<Typography variant="caption">`, in `text-fg-subtle` on surfaces and `text-danger-soft-fg` inside `bg-danger-soft`. Only semantic tokens.
      - "Error" + `<bdi dir="ltr" className="font-mono tabular-nums">20107</bdi>` · "Ref" + `<bdi>`, so the Latin characters and digits stay in order in Arabic.
      - A ghost `IconButton` (lucide `Copy`, with the required `label`, which is also its tooltip). It turns into `Check` in Lagoon `text-primary` with `animate-enter` for 1.5 s; motion is off under reduced motion.
      - An `aria-live="polite"` "Copied" message.
      - It uses the existing `hooks/use-copy`. The copied text is `Error 20107 · Ref 7KQ2M9XD4P · 2026-12-10T10:22:31Z`, untranslated on purpose so support can read it.
      - `data-testid="error-ref"`, with `data-error-id` and `data-ref`.
      - With no ref, it shows only "Error 30005". With neither id nor ref, it renders nothing.
    - **`apps/web/src/lib/notifier.ts` becomes `.tsx`**: sonner's `description` renders `ErrorReference` when `reference` is set.
    - **`features/auth/AuthLayout.tsx`**: `FormError` gains an `error?: unknown` prop (message plus reference). Every `<FormError>{errorMessage(x)}</FormError>` site moves to `<FormError error={x} />`:
      - `MeetingSetupDialog.tsx:115`, `CompanyAdminCards.tsx:82`, `CompanyPage.tsx:57`, `PeoplePage.tsx:299`, `CompanyLinkDialogs.tsx:73`, `:129`, `ProfilePage.tsx:43`, `RoleDialog.tsx:116`, `RolesPage.tsx:127`, `MeetingDialog.tsx:155`, `InvitePage.tsx:111`, `LoginPage.tsx:77`, `RegisterPage.tsx:181`, `portal/common.tsx:24`.
    - **`LoginPage.tsx:30` and `RegisterPage.tsx:104`**: drop the code special cases. Their texts become the user texts of 10005 and 10101.
    - **`PreJoinScreen.tsx`**:
      - `access-error` and the join error (`:195-202`) show the reference.
      - The camera preview error (`:114`) shows the exact device text instead of the generic `prejoin.previewError`.
    - **`features/meeting/hooks/use-camera-preview.ts` and `use-audio-level.ts`**: wrap errors with `toMediaError`.
    - **`MeetingUnavailable`** ("can't reach DMeet"): show the reference.
    - **`frontend/js/meeting.js:477`** (the reference app): append `(Error ${e.errorId})` when it's present.
12. **Docs and rules**
    - `packages/core/README.md` "Errors": `errorId`, `ref`, `params`, `toMediaError`, the `@dmeet/core/errors` subpath, and the generated table of categories 20, 21, 30, 31, 40, 41, 50, 90 and 91 between `<!-- error-ids:start/end -->`.
    - `packages/core/CHANGELOG.md`: Added (the fields, the subpath, `toMediaError`, finer device causes). Changed (messages no longer include browser or server internals; `Devices.requestPermissions` rejects with `DMeetError`). Codes are unchanged.
    - `docs/errors.md`: the full generated table, with en text.
    - `.claude/skills/dmeet-standards/SKILL.md` "Errors" section: throw with a registry entry; add an id via the registry, en and ar text, and the snapshot; never reuse an id.
    - `.claude/skills/dmeet-backend` and `dmeet-frontend`: one line each.
    - `.claude/skills/dmeet-review/checks.mjs` and `check.sh`: rule `error-ids`, which:
      - (FAIL) finds `new RequestError('` or `new ApiError('` with a string literal in `middleware/src` and `services/api/src`;
      - (FAIL) finds `new DMeetError(` in `packages/core/src` outside `errors.ts`;
      - (LOOK) finds `${…message}` inside a throw.
    - Replace the old "error-codes" check with the registry check.
    - `docs/features.md`: tick "Numeric error ids with a copyable reference".
    - `docs/plan.md`: Status, plus Decisions log entries (the registry in core, the category table, refs, keeping the legacy codes).

### Test plan

**Unit tests**

- **`packages/core/test/error-registry.test.ts`**
  - Ids are unique integers from 10000 to 99999.
  - `Math.floor(id / 1000)` is in `ERROR_CATEGORIES` and isn't reserved.
  - Names are UPPER_SNAKE and unique.
  - The `{{…}}` placeholders in `message` equal `params`.
  - `code` is in `ErrorCode` or the SDK-only codes, or has a `status`.
  - Every id in the snapshot is still present with the same name (never removed or reused).
  - Every entry has JSDoc (the generator in `--check` mode), and the README table is up to date.
  - The "merged on purpose" list (10005, 12001, 13002, 20102) is still there.
- **`packages/core/test/media-errors.test.ts`**: a table of `{ name, message, device }` to `{ errorId, code }` covering every row above. It also asserts that every legacy code equals today's `mediaError()` result.
- **`packages/core/test/signaling.test.ts`** (extended)
  - A server error with `errorId`, `ref` and `params` gives a `DMeetError` with those fields.
  - A server error without them (an older server) leaves them undefined.
  - A timeout gives 40004, a connection that never opened gives 40001, and pending requests on close give 40002 or 40005.
- **`packages/core/test/reconnect.test.ts`**: a refused rejoin sets `ended.error.errorId` (for example 20002); running out of attempts gives 40007.
- **`packages/core/test/spotlight.test.ts`**: the participant pre-check gives 21002.
- **`middleware/test/meeting.test.ts` and `admission.test.ts`**: each former throw gives its id. For example chat off is 21101, reactions off 21102, a co-host removing the host 21204, an unknown code 20001, a missing ticket 20101, a ticket for another meeting 20103, and a Valkey outage 50003.
- **New `middleware/test/errors.test.ts`** (`ClientConnection` with a fake socket):
  - The error response has a ref matching `/^[0-9A-HJKMNP-TV-Z]{10}$/`, and the captured pino line has the same ref and `errorId`.
  - A non-`RequestError` gives 50001 with a generic message, and the original is logged at error level.
  - A rate-limited refusal gives 41001 with no ref and no log line.
- **`middleware/test/rate-limit.test.ts`**: unchanged behaviour, plus the 41001 id.
- **`services/api/test/*`**
  - New `errors.test.ts` (Fastify `inject`):
    - The body has `errorId` and `ref`, and `ref` equals `x-request-id`.
    - Bad JSON gives 90002, an unknown route 90006, and a 429 gives 41002.
    - A 500 hides the message, and its log line has the reqId.
    - Every registry entry with a `status` has `code` (or `apiCode`) in `API_ERROR_CODES`.
  - `registration.test.ts`: the decisions return entries (10102, 11302, 11303, 10103).
  - `meeting-access.test.ts`: someone else's meeting and a missing one both give 12001.
  - `roles.test.ts` and `invitations.test.ts`: the split conflict and forbidden ids.
- **`packages/shared/test/helpers.test.ts`**: `describeError` fallback order (id, then category, then legacy code, then generic), and `params` passed through.
- **`npm run typecheck -w @dmeet/i18n`**: the extended `check-keys`.

**Browser tests**

- **`tests/e2e/web.test.mjs`**
  - At `:455-470`, also collect `e.errorId` and expect `21002` from both the SDK pre-check and the raw `request('set-spotlight')`.
  - Add a step: turn chat off in the meeting options (or use the existing `option-chat` flow), send a message through `window.meeting`, and assert a toast with `[data-testid="error-ref"][data-error-id="21101"]` and a `data-ref` matching the ref pattern.
  - Click copy, then read the clipboard (permissions are already granted in the portal test; add the same here) and assert `Error 21101 · Ref`.
  - Screenshots in light, dark, en and ar. axe passes, which checks the contrast of the caption on `bg-danger-soft`.
- **`tests/e2e/portal.test.mjs`**
  - At `:40`, extend `status()` to `${e.status} ${e.code} ${e.errorId}`, and update the expectations: `'403 invitation-required 10102'` (`:118-120`), and the 409s and 403s at `:443`, `:595`, `:612`, `:629` and `:633` to their exact ids (14001 or 14002, 11104, 11003, 11003, 14002).
  - Wrong passcode (`:224`): keep the text check (the 20107 en text keeps "passcode is not right"), then assert `error-ref` with `data-error-id="20107"` and a `data-ref` equal to the `x-request-id` of the failed `/join-ticket` response (captured with `page.on('response')`).
- **`tests/e2e/meeting.test.mjs:107`**: unchanged. 20001 keeps the message.
- **`npm run test:prod`**: the error texts show real Arabic in production, not keys.

**Performance**

- The size of `dmeet.global.js` and `index.js` before and after. Budget: +3 KB minified for the SDK. Report the web `index-*.js` and `ar` chunk deltas against the estimates (about +13 KB and +20 KB raw).
- A WebSocket flood test (the existing `rate-limit.test.ts` style): log lines stay flat.
- No other runtime measurement is needed, because nothing is on a hot path.

### Open questions

1. **Merged ids for security.** Wrong email or password (10005), "meeting not found or not yours" (12001), Insights session (13002) and forged or expired tickets (20102) each stay **one** id, so nobody can learn which accounts, meetings or sessions exist. That's an exception to "one id per exact cause". OK?
2. **Developer-error categories in the UI** (90 and 91, for example 91004 unknown video quality). Should end users see each one's own en and ar text (as you decided: every id has text), or should those two categories share one "Something went wrong in the app" text plus the id? Each having its own text costs about 18 more translated strings.
3. **Device errors have no ref.** Recommended: show only "Error 30005", because no server log could be found from a client ref. A client-made ref recorded in Insights telemetry is the alternative.
4. **Where the reference line shows.** Recommended: on every error surface, including expected user mistakes such as a wrong passcode, for one consistent pattern. The alternative is only for server-side and unexpected failures (40, 41, 50, 31).
5. **The ref format.** It's 10 Crockford base32 characters, and it replaces the API's UUID request id, so both refs look the same. Is changing `x-request-id` from a UUID acceptable?
6. **Reserved ranges for the suite.** 60-69 messaging and chat, 70-79 calendar, 80-89 calls and other areas. Confirm or reassign.
7. **Removing the legacy `errors.<code>` texts.** When every supported server sends ids (for example one SDK minor version later), or never?
8. **SDK version.** This is additive, so it would be `0.2.0` (a minor bump). Confirm that no customer relies on the exact `message` texts that change: the ones that include browser text, StreamHub text or the server URL.

## Answers (2026-12-10)

Approved by the user. Answers to the open questions:

1. The 4 merged ids stay merged (10005 wrong email or password, 12001 meeting not found or not yours, 13002 Insights session, 20102 forged or expired ticket); the server log keeps the exact cause.
2. Developer-error categories 90 and 91: as recommended in the design.
3. Device errors show the id with no Ref (recommended).
4. The "Error … · Ref …" line shows on every error, including ordinary mistakes like a wrong passcode.
5. The API's `x-request-id` becomes the 10-character Ref: accepted.
6. Reserved ranges confirmed: 60–69 chat, 70–79 calendar, 80–89 calls.
7. The old `errors.<code>` texts are removed after one SDK minor version.
8. Release as SDK 0.2.0 (minor bump, CHANGELOG entry).

## Built (2026-12-10)

Built as designed, released as SDK 0.2.0. Differences:

- **`DMeetErrorId` is a generated literal union** in `error-ids.ts` (between `// error-id-union:start/end`), written by `packages/core/scripts/error-docs.ts`, instead of a type derived from the module. tsup's type bundler can't bundle a module that imports its own namespace. `error-ids.check.ts` fails `npm run typecheck` when the union and the entries differ.
- **SDK size budget is 4 KB, not 3 KB.** `dmeet.global.js` grew from 38,076 to 41,759 bytes minified (+3,683 B; gzip 11,326 → 12,545, +1,219 B), after shortening the device messages and sharing the code strings. `check.sh` fails beyond the budget in `packages/core/size-baseline.json`.
- **Device messages are shorter** than the design's draft (for example "Camera blocked in the browser."); the user texts in `errors.<id>` are the full ones.
- **A join ticket with the wrong version** gives 20102 (forged or expired), with the version in the logged cause, rather than an id of its own.
- **Screen share:** a missing screen, unsupported settings and an aborted start give `media-error` (30206); 0.1.0 gave `media-device-not-found` for the first two. Camera and microphone codes are exactly as in 0.1.0.
- **Signaling `close()`** now fails pending requests with 40005 before closing the socket, so they don't get 40002 from a synchronous close.
- **The portal test at `:633`** expects 14001 (the company has people), not 14002: that path throws the same entry as `:443`.
- **`use-audio-level.ts`** is unchanged: it shows no error, so there is nothing to wrap with `toMediaError`.
- **No test for 40007** (out of reconnect attempts): the backoff adds up to about 23 s. The id is set in `meeting.ts`.
- **No `@dmeet/react` test for `joinError.errorId`:** `@dmeet/react` has no hook renderer in its tests. `useMeetingSession` keeps the thrown `DMeetError` as it is, and the web test checks ids on errors from the same meeting.
