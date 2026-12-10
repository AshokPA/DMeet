# Personal room and meeting creation

Status: built

Scope, in the user's words: a personal meeting room with a fixed link; only signed-in users can create meetings; only meetings created in the portal are valid ("whatever is from outside is not a valid meeting"); instant meetings must still be possible.

## Research

### Daily

Daily is an SDK, so "who creates meetings" is the customer's server.

**Behaviour**
- A meeting happens in a **room**. Rooms are created with `POST https://api.daily.co/v1/rooms`, which takes a bearer API key, with an optional `name`, `privacy` and a `properties` object ([create room](https://docs.daily.co/reference/rest-api/rooms/create-room)). Daily says hard-coding room URLs "is fine for testing locally, but a security liability in production" and advises generating room URLs server side ([rooms](https://docs.daily.co/reference/rest-api/rooms)).
- If `name` is left out, Daily generates a random 20-character alphanumeric name ([Daily blog: /rooms endpoints](https://www.daily.co/blog/video-call-api-tutorial-the-rooms-family-of-endpoints/), [Daily blog: security](https://www.daily.co/blog/add-advanced-security-features-to-video-chats-with-the-daily-api/)). Custom names such as `example-room-name` are allowed. Rules for custom names (length, characters): not found.
- **Persistent vs ephemeral:** "By default, rooms are permanent and always available." `nbf` (not before) and `exp` (expires) limit when people can connect. After `exp` no one can join, but people already in stay unless `eject_at_room_exp` is set. Expired rooms drop out of the list endpoint: "from the perspective of most of the API, the room does not exist". Deleting a room ends its meeting, and the name can be reused ([rooms](https://docs.daily.co/reference/rest-api/rooms), [room config](https://docs.daily.co/reference/rest-api/rooms/config)). An "instant" or "ephemeral" meeting in Daily is just a room created with a short `exp` (from general knowledge, not checked: Daily has no separate instant-meeting API).
- **Who may join:** `privacy` defaults to `public`, meaning "Anyone who knows the room's URL can join". With `private`, you need a meeting token or must knock (`enable_knocking: true`). Tokens are passed in `join({ token })` or `preAuth()`. Without `room_name`, a token is valid for every room in the domain. `is_owner: true` gives owner rights, including admitting people who knock ([controlling who joins](https://docs.daily.co/guides/configurations-and-settings/controlling-who-joins-a-meeting)). Tokens are made with the REST API or self-signed with the API key ([self-signing tokens](https://docs.daily.co/docs/guides/privacy-and-security/self-signing-tokens)).
- **Knocking (guests):** an owner listens for `waiting-participant-added` / `-updated` / `-removed`, reads `waitingParticipants()`, and calls `updateWaitingParticipant(id, { grantRequestedAccess: true })` or `updateWaitingParticipants({ '*': … })`. An owner "must be present" to approve ([controlling who joins](https://docs.daily.co/guides/configurations-and-settings/controlling-who-joins-a-meeting)).
- Daily has no "personal room" product. A customer gives a user a fixed link by creating a named room with no `exp` (from general knowledge, not checked).

**Made-up names and errors.** Joining a room that doesn't exist fails. The `error` event (fatal, followed by `left-meeting`) has `error.type`: `no-room` (room doesn't exist), `exp-room`, `nbf-room`, `exp-token`, `nbf-token`, `not-allowed` (token or privacy), `meeting-full` and `ejected`. The payload is `{ action: 'error', errorMsg, callClientId, error: { type, msg, details? } }` ([error events](https://docs.daily.co/reference/daily-js/events/error-events)). So with Daily, an invented URL never creates a meeting.

**Limits**
- `max_participants` defaults to 200 per room. Going above 200 is paid ("Contact us") ([create room](https://docs.daily.co/reference/rest-api/rooms/create-room)).
- REST rate limit: about 20 requests a second (100 per 5 s) for `POST /rooms`, counted per API key and endpoint. The docs also give 99 per 5 s after a [June 2026 changelog](https://docs.daily.co/changelog#june-24-2026) correction. Batch room create: about 10 per 30 s. Going over returns 429 `rate-limit-error` ([REST API reference](https://docs.daily.co/reference/rest-api), [REST API overview](https://docs.daily.co/docs/rest-api)).
- Maximum number of rooms per domain: not found.

**Scaling.** Rooms are records on Daily's side, created through REST and checked when someone joins (signalling). Media is untouched until someone joins. Engineering posts on room storage: not found.

### Zoom

**Personal Meeting ID (PMI) and Personal Meeting Room**
- "Your Personal Meeting Room is a virtual meeting room permanently reserved for you", reached by the PMI or the personal link. It is available to Basic (free) users and above ([Using PMI](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066271)). Each user has one: a 10–11 digit number ([university guide](https://areit.wordpress.ncsu.edu/zoom-personal-meeting-id/)). Zoom's own page doesn't state the one-per-user limit; it says "permanently reserved for you".
- **Security guidance:** the PMI "should not be used for back-to-back meetings or people you do not meet with regularly", because "Once a participant has the link to your PMI, they can join it at any time the meeting is in use" unless the meeting is locked or a Waiting Room is used ([Using PMI](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066271)). Zoom's security guide advises against using the PMI for sensitive meetings ([Zoom security guide](https://www.zoom.com/en/products/virtual-meetings/resources/securing-your-meetings/)).
- **Settings on the room:** Meetings > Personal Room > Edit. The Security section holds the passcode, Waiting Room and "Require authentication to join" ([Managing passcodes](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063160)). Join before host needs it turned on and the Waiting Room off, with at least one security option (passcode or authentication) still on ([Join before host issues](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0082131)). Since September 2022, many account types must have a passcode or Waiting Room on every meeting (same source, via [community](https://community.zoom.com/meetings-2/allow-participants-to-join-before-host-8511?postid=104509#post104509); not checked on an official page).
- **Changing the ID or link:** licensed users can pick a custom 10-digit PMI: it must start with 2–9, not use 800/888/900, not repeat 3-digit groups, not be sequential, and not already be in use. The **personal link** (vanity name) needs a licensed user on Business, Education or Enterprise: 5–40 characters, starting with a letter, only letters, digits and `.`, unique, and not a common name. Changing settings applies to all future PMI meetings. Changing the PMI passcode makes earlier invites with the old passcode invalid ([Customizing PMI and personal link](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068443)).
- **Expiry:** the PMI stays the same as long as it is used at least once every 365 days. Otherwise it expires and a new one is made ([Customizing PMI](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068443)).
- **Admin:** owners and admins can turn "Enable Personal Meeting ID" on or off and lock it at the account, group or user level. If it is turned off and locked, users must edit their PMI meetings and resend invites (same source).

**Instant meetings**
- Desktop and mobile Home: **New Meeting**, with options "Start with video" and "Use my personal meeting ID (PMI)". The web shortcut is `zoom.new`. By default nobody is invited ("be sure to invite others"), and the host shares "Copy invite link" ([Hosting an instant meeting](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061776)).
- **Random ID or PMI:** the PMI is an opt-in toggle, so by default an instant meeting gets a generated ID ([Hosting an instant meeting](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061776)). Users set "Use Personal Meeting ID for instant meetings" on their profile. Admins set "Use Personal Meeting ID (PMI) when starting an instant meeting" and "…when scheduling a meeting" under Admin Center > Settings > Meeting > Schedule Meeting, and can lock them ([Enabling PMI for instant meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064667)).
- **How long links stay valid:** "An instant meeting link will expire as soon as the meeting is over." A non-recurring meeting ID expires 30 days after it is scheduled. A recurring ID expires 365 days after the last occurrence starts ([Scheduling meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060700)). "Instant meeting IDs generated from the Zoom desktop app or mobile app expire immediately after the meeting ends" ([Hosting an instant meeting](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061776)).

**Who may create, and guests**
- "You do not need a Zoom account to join meetings as a participant." An account is what lets you "create and host" meetings ([Joining without an account](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059553)). Guests join with the link, or with the ID and passcode at zoom.us/join.
- "Only authenticated users can join meetings" (account, group or user level, lockable; Pro and above) keeps out people without an account. It can be limited to the host's account or to email domains, with exceptions for named guests ([Allowing only authenticated users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063018)).
- Hosts can schedule with a random ID or the PMI ([Scheduling meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060700)). An account or role setting that stops a signed-in user from creating meetings at all: not found.

**Limits:** Basic (free): meetings are capped at 40 minutes, except a host alone ([time limits](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067966)), and 100 participants by default ([participant limits](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068002)).

**Zoom Video SDK (the comparable API).** It has no meeting objects. "Sessions" are created on demand when the first user joins, with no scheduling ([Video SDK web get started](https://developers.zoom.us/docs/video-sdk/web/get-started.md)). Access control is the JWT, which must be generated "on a secure server-side environment" with the SDK secret (HMAC SHA256). Its fields:
- `app_key`
- `tpc`: the session name, up to 200 characters, case-insensitive, and it must match the name passed to `join`
- `role_type`: 1 is host or co-host, 0 is participant ("Participants can join before the host")
- `session_key` (optional, at most 36 characters)
- `user_key` (formerly `user_identity`)
- `iat` and `exp`: `exp` must be between 1800 s and 48 h after `iat`

([Video SDK auth](https://developers.zoom.us/docs/video-sdk/auth/)). So in the Video SDK, a valid signed token is what makes a session real. Nothing is registered in advance.

### Google Meet

**Starting meetings**
- From Meet on a computer, **New meeting** offers three choices ([Start or schedule a meeting](https://support.google.com/meet/answer/9302870?hl=en)):
  - **Create a meeting for later:** gives a link to copy and share.
  - **Start an instant meeting:** creates the meeting and joins it.
  - **Schedule in Google Calendar.**
- The `meet.new` shortcut also starts a meeting ([search summary of the same help page](https://support.google.com/meet/answer/9302870?hl=en); the fetched copy didn't show it, so not checked).
- Signed-out users can't start a meeting; Meet asks them to sign in first (from general knowledge, not checked).
- **Who may create (admin):** in Education editions, Admin console > Meet > Meet video settings > **Call creation** controls "Users can create their own meetings or make calls", per organizational unit or group. When it is off, users "can't start meetings but can still join meetings others create" ([Manage Meet settings](https://support.google.com/a/answer/7304109?hl=en)). The settings reference lists this as "EDU only". A matching setting for business editions: not found.

**Codes and fixed links**
- "Each meeting is given a unique meeting code." Expiry depends on where the code was made ([Learn about meeting codes](https://support.google.com/meet/answer/10710509?hl=en)):
  - Meet homepage, Gmail, Chat, Classroom and third-party apps: 365 days after last use, and each use adds another 365 days.
  - Calendar: expires when the code hasn't been used for 60 days **and** has no future events.
  - **Nicknames** (Workspace only): codes "expire instantly once all users leave the meeting". The nickname can be reused, and each use creates a new random code (`g.co/meet/<nickname>`, per the search summary of the same page).
  - Meeting-room hardware and breakout rooms also expire instantly.
- Meet has no personal room. A reusable link is a "meeting for later" code or a recurring Calendar event, kept alive by use (same source).
- **Made-up or expired codes:** the help page advises checking expiry "so you don't join a meeting with an expired code". The exact error text ("Check your meeting code", "Invalid video call name"): not found on an official page. Meet doesn't create a meeting from a code someone types (from general knowledge, not checked).

**Guests**
- Access types ([business meeting tips](https://support.google.com/a/users/answer/12172260?hl=en), [Start or schedule](https://support.google.com/meet/answer/9302870?hl=en)):
  - **Open:** anyone with the link joins and nobody knocks.
  - **Trusted** (default for business): the organization, plus guests invited on the Calendar event, join directly; everyone else knocks.
  - **Restricted:** only people invited or added by a host join directly; not available to consumer accounts.
- Hosts can turn off "Anyone with the meeting link can ask to join". Others are then declined automatically.
- For meetings organized with a personal Google account, only the creator can admit people.
- Signed-out users must "request to join" ([Join a meeting](https://support.google.com/meet/answer/9303069?hl=en-GB&co=GENIE.Platform%3DDesktop)).
- Since January 2024, guests can join on mobile without an account: they enter a name and knock ([Workspace Updates 2024](https://workspaceupdates.googleblog.com/2024/01/join-a-meeting-without-a-google-account-on-mobile.html)).
- Anonymous joins with no knock are a premium feature ([Premium Meet features](https://support.google.com/meet/answer/10459644?hl=en)).
- A known issue: an external participant can't join if the meeting creator isn't in the call ([Known issues](https://support.google.com/meet/answer/7290456?hl=en)).

**Limits:** personal accounts allow 100 participants, one-to-one meetings up to 24 h, and meetings of 3 or more people up to 60 minutes, with a warning at 50 ([Meet requirements](https://support.google.com/meet/answer/7317473?hl=en)).

**Scaling:** published engineering posts on code storage or creation: not found.

### Comparison

| | Daily | Zoom | Google Meet |
|---|---|---|---|
| Who can create a meeting | Only the customer's server, with the API key | Signed-in account holders (Basic and up) | Signed-in Google accounts; EDU admins can turn creation off per group |
| Guests (no account) | Join a public room by URL; for a private room, need a token or must knock | Can join; can't create or host; "authenticated users only" setting blocks them | Can knock (on web and mobile); anonymous joins without a knock are premium |
| Made-up code or link | `no-room` error; never creates a room | Invalid ID; never creates a meeting (from general knowledge, not checked) | Doesn't start a meeting (error text not found) |
| Personal fixed room | None as a product; a named room with no `exp` | PMI and Personal Meeting Room, one per user; vanity personal link on Business and up | None; reusable "meeting for later" codes, Workspace nicknames |
| Fixed-link settings | Room `privacy`, `enable_knocking`, `max_participants`, `nbf` and `exp` | Passcode, Waiting Room, authentication, join before host, each per PMI | Access type (Open, Trusted, Restricted) per meeting |
| Regenerate or change the link | Delete the room and create a new one | Custom PMI (licensed); changing the passcode makes old invites invalid | New code |
| Instant meeting | Create a room with a short `exp` | New Meeting (random ID by default, or PMI); `zoom.new` | Start an instant meeting; `meet.new` |
| Link lifetime | Permanent until `exp` or deleted | Instant: ends with the meeting. Scheduled: 30 days. Recurring: 365 days. PMI: 365 days without use | Most codes: 365 days after last use. Calendar: 60 days unused. Nickname: ends with the meeting |
| Default security | `public` room | Passcode or Waiting Room required on most accounts | Trusted (business): outsiders knock |
| Limits | 200 per room (more is paid); about 20 room creations a second | Free: 40 min, 100 people | Free: 60 min (3 or more people), 100 people |

### What DMeet has today

**Anyone can "start" a meeting from the home page**
- `apps/web/src/features/home/HomePage.tsx:14`: **New meeting** makes a random code in the browser with `generateMeetingCode()` and goes to `/$meetingId`. It doesn't check sign-in.
- `packages/shared/src/lib/meeting-code.ts`:
  - `generateMeetingCode()` uses `Math.random`, `abc-defg-hij` form.
  - `isValidMeetingCode()` accepts any `^[A-Za-z0-9_-]{1,64}$`.
  - `parseMeetingCode()` and `meetingLink()` handle links.
- `apps/web/src/features/home/JoinByCodeForm.tsx` takes any code that is valid in form.

**The DMeet server creates a meeting for any code it sees**
- `middleware/src/signaling/handlers.ts:209-215`: on `join`, it runs `admission()`, then `conn.registry.getOrCreate(params.meetingId)`, then `applyPolicy()` when a policy is known.
- `middleware/src/meetings/registry.ts:26-41`: `getOrCreate()` makes an in-memory `Meeting` for any id. Empty meetings close after `EMPTY_MEETING_TTL_MS` (default 60 s, `middleware/src/config.ts:48`).
- `admission()` (`handlers.ts:232-252`):
  - With a ticket, it checks the JWT and builds the policy from its claims.
  - Without one, it looks for the policy in memory or in Valkey (`lookupPolicy`).
  - With no policy, the joiner is `ANONYMOUS` and the meeting is **open**.

**`this.policy === null` is what marks an ad-hoc meeting** (`middleware/src/meetings/meeting.ts:71-72`)
- In an open meeting, the first person in becomes host (`meeting.ts:434`: `!this.policy && !this.hasHost()`).
- None of these apply to open meetings:
  - join before host (`meeting.ts:234`)
  - the participant cap (`meeting.ts:222`)
  - chat, reactions and screen-share switches (`meeting.ts:869`, `892`, `1131`)
  - cancellation (`meeting.ts:204`)
- Session records carry `meetingId` and `orgId` as `null` (`meeting.ts:141-143`).

**Valkey policy cache**
- The key is `dmeet:meeting:<code>` (`packages/contracts/src/rtc.ts:10`).
- The API writes it with no TTL in `publishPolicy` (`services/api/src/lib/valkey.ts:31-39`).
- The DMeet server reads it in `lookupPolicy` (`middleware/src/valkey.ts:24-33`).
- `lookupPolicy` returns `null` for "not a company meeting" and `undefined` when Valkey is unreachable. `admission()` treats both as open. So **when Valkey is down, a portal meeting's code joined without a ticket runs as an open meeting**, unless that meeting is already live in memory (`policy ?? null`, `handlers.ts:247-251`). The API also only logs a failed publish (`services/api/src/lib/valkey.ts:35-37`).

**Portal meetings (DMeet API)** (`services/api/src/routes/meetings.ts`)
- `POST /meetings` (`:188-249`):
  - Needs a signed-in user in an org with `meetings.create` (`requireOrg`).
  - Takes `type: 'instant' | 'scheduled'` (`packages/contracts/src/api.ts:84-103`).
  - Makes the code on the server with `meetingCode()` (`services/api/src/lib/crypto.ts:48`, `crypto.randomInt`), with 5 tries on a clash.
  - Supports an Idempotency-Key.
  - Publishes the policy.
- `GET /meetings/by-code/:code` (`:340-361`) answers **204 for any code it doesn't know** ("not a company meeting: the app joins it as an open meeting"). `useMeetingAccess` (`packages/shared/src/hooks/use-meeting-access.ts`) treats 204 or any API failure as open and joins without a ticket.
- `POST /meetings/by-code/:code/join-ticket` (`:363-405`):
  - Checks `whoCanJoin`, company membership and the passcode.
  - Signs a 12-hour HS256 JWT (issuer `dmeet-api`, audience `dmeet-realtime`) with role host, cohost or participant and `bypassLobby`.
  - Publishes the policy again.
  - It refuses only `cancelled` meetings.
- `DELETE /meetings/:id` cancels: the link stops working.
- The portal button: `apps/web/src/features/portal/meetings/MeetingsPage.tsx:26-42` (**Start instant meeting**, `data-testid="start-instant"`, behind `can('meetings.create')`).

**Instant-meeting lifetime.** The worker sets `status = 'ended'` for an instant meeting when its session ends (`services/worker/src/ingest.ts:152-158`). Neither `byCode` nor `join-ticket` checks `ended`, and the policy stays in Valkey. So **an ended instant meeting's link can be used again indefinitely**, unlike Zoom (expires at the end) and Meet (365 days).

**Who can create**
- `meetings.create` is held by `owner`, `admin` and `member`; `guest` has nothing (`packages/contracts/src/roles.ts:14-40`).
- Every self-registered user owns a personal workspace (`services/api/src/routes/auth.ts:40-49`), so **every signed-in user can already create portal meetings** in at least their personal workspace.

**Schema and options**
- `meetings` (`packages/db/src/schema.ts:173-203`):
  - `code` is unique; `type` is "instant | scheduled (recurring, personal_room later)"; `status` is scheduled, live, ended or cancelled.
  - It also has `passcode_encrypted` and `settings` jsonb.
  - There is no unique index for a personal room yet.
- The planned design (`docs/backend/plan.md:333`, `:346`, `:565`, `:861`) includes:
  - `type = personal_room`, one per user, with a unique `(owner_user_id) WHERE type = 'personal_room'`
  - meeting code "generated, or personal room" (personal room "later")
  - `GET /me/personal-room`
- Options (`packages/contracts/src/settings.ts`):
  - `whoCanJoin` (anyone, signed_in, company), `waitingRoom`, `lobbyBypass` and `joinBeforeHost`, plus more.
  - Platform defaults: `whoCanJoin: 'anyone'`, waiting room on, join before host on, 100 people.

**Docs.** `docs/feature-gaps.md:71` lists "Personal meeting room with a fixed link (Zoom, general)". `docs/features.md:7`, `:139` lists codes and instant or scheduled meetings as built. In `docs/plan.md:209` (decision, 2026-12-05), joins without a ticket are checked against the Valkey policy "and open meetings keep working with no account".

**Who relies on open meetings by code**
- **SDK customers:** the `@dmeet/core` README says `meeting(id)`: "The meeting is created on the server when the first person joins" (`packages/core/README.md:86`). The quick start joins `'team-standup'` with no token (`:32-39`). The README also says the by-code endpoint "answers 204 for an open meeting" (`:115`).
- **The reference app:** `frontend/js/meeting.js:9` uses `?m=<id>`, default `demo`.
- **Tests:** `tests/e2e/meeting.test.mjs:11` (`e2e-<time>`), `tests/e2e/pair.mjs:11` and `tests/e2e/web.test.mjs:13` (`web-<time>`) all use made-up codes. `npm run test:portal` is the only flow with tickets.
- Removing open meetings breaks all of these unless there is a replacement, such as a server-side "create room" for SDK customers (like Daily's REST rooms or Zoom's signed session JWT) or a dev or test flag.
- `ticket-required`, `ticket-invalid`, `meeting-ended`, `not-found` and `meeting-full` already exist as protocol error codes (`packages/core/src/protocol.ts:147-161`). Nothing yet means "no such meeting" for a join (like Daily's `no-room`); `not-found` is generic.

### Must have / nice to have

- **Must have**
  - Only signed-in users can create meetings, and only through the DMeet API (portal), with the code made on the server. All three work this way: Daily's API key, a Zoom account, a Google account.
  - Guests can still join a valid meeting by link, under its rules (waiting room or knock, passcode). They can never create one.
  - A made-up or unknown code is refused: the DMeet server doesn't create a meeting for a code the API never issued. There is a clear error for "no such meeting" (Daily `no-room`) and a page that says so.
  - Instant meeting in one click for a signed-in user (Meet "Start an instant meeting", Zoom "New Meeting"). The home page button goes through the API, or asks the user to sign in.
  - "Create a meeting for later": get a link without joining (Meet). It is cheap given the existing `POST /meetings`.
  - One personal room per user with a fixed code that never changes: the settings that matter are passcode, waiting room, who can join and join before host (Zoom PMI). It is shown in the portal with copy-link, start and edit.
  - Regenerate the personal room code (the old link stops working), as Zoom does by changing the PMI.
  - A defined lifetime for instant meeting links. Zoom ends them with the meeting and Meet keeps codes for 365 days after last use. Today DMeet links never expire.
  - Fail closed when the policy can't be checked (Valkey down), at least for joins without a ticket. Otherwise "only portal meetings are valid" doesn't hold.
- **Nice to have**
  - Vanity personal link (Zoom; Business and up only): a name of 5–40 characters, unique, with reserved words blocked.
  - "Use my personal room for instant meetings" as a user setting, with a company default (Zoom).
  - A company admin setting for who may create meetings, per role (Meet EDU "Call creation"; Zoom locks).
  - Personal room code expires after 365 days without use (Zoom).
  - `nbf` and `exp` on meetings and tickets (Daily; already in `docs/feature-gaps.md:120`).
  - A warning in the personal-room UI that it shouldn't be used for public or back-to-back meetings (Zoom's guidance).
  - Workspace-style nickname links that make a fresh code each time (Meet).
- **Leave out**
  - Numeric 10-digit PMIs and their digit rules: these exist for phone dial-in, which DMeet doesn't have yet. Keep `abc-defg-hij`, and add a numeric id when dial-in comes (`docs/backend/plan.md:60`).
  - Several personal rooms per user: none of the three offers that. Scheduled meetings cover the need.
  - Free-plan time caps (40 or 60 minutes): a pricing decision, not part of this feature.

### Sources

- Daily:
  - [Create room](https://docs.daily.co/reference/rest-api/rooms/create-room)
  - [Rooms](https://docs.daily.co/reference/rest-api/rooms)
  - [Room config](https://docs.daily.co/reference/rest-api/rooms/config)
  - [Controlling who joins a meeting](https://docs.daily.co/guides/configurations-and-settings/controlling-who-joins-a-meeting)
  - [Self-signing meeting tokens](https://docs.daily.co/docs/guides/privacy-and-security/self-signing-tokens)
  - [Error events](https://docs.daily.co/reference/daily-js/events/error-events)
  - [REST API reference](https://docs.daily.co/reference/rest-api)
  - [REST API overview](https://docs.daily.co/docs/rest-api)
  - [Changelog, June 2026](https://docs.daily.co/changelog#june-24-2026)
  - [Blog: /rooms endpoints](https://www.daily.co/blog/video-call-api-tutorial-the-rooms-family-of-endpoints/)
  - [Blog: advanced security](https://www.daily.co/blog/add-advanced-security-features-to-video-chats-with-the-daily-api/)
- Zoom:
  - [Using PMI](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066271)
  - [Customizing PMI and personal link](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068443)
  - [Enabling PMI for instant meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064667)
  - [Hosting an instant meeting](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061776)
  - [Scheduling meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060700)
  - [Managing passcodes](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063160)
  - [Join before host issues](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0082131)
  - [Community: join before host](https://community.zoom.com/meetings-2/allow-participants-to-join-before-host-8511?postid=104509#post104509)
  - [Security guide](https://www.zoom.com/en/products/virtual-meetings/resources/securing-your-meetings/)
  - [Joining without an account](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059553)
  - [Only authenticated users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063018)
  - [Time limits](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067966)
  - [Participant limits](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068002)
  - [Video SDK auth](https://developers.zoom.us/docs/video-sdk/auth/)
  - [Video SDK web get started](https://developers.zoom.us/docs/video-sdk/web/get-started.md)
  - [NC State PMI guide](https://areit.wordpress.ncsu.edu/zoom-personal-meeting-id/)
- Google Meet:
  - [Start or schedule a meeting](https://support.google.com/meet/answer/9302870?hl=en)
  - [Learn about meeting codes](https://support.google.com/meet/answer/10710509?hl=en)
  - [Manage Meet settings (admins)](https://support.google.com/a/answer/7304109?hl=en)
  - [Tips to set up business meetings](https://support.google.com/a/users/answer/12172260?hl=en)
  - [Join a meeting](https://support.google.com/meet/answer/9303069?hl=en-GB&co=GENIE.Platform%3DDesktop)
  - [Workspace Updates: guests on mobile (2024)](https://workspaceupdates.googleblog.com/2024/01/join-a-meeting-without-a-google-account-on-mobile.html)
  - [Premium Meet features](https://support.google.com/meet/answer/10459644?hl=en)
  - [Known issues](https://support.google.com/meet/answer/7290456?hl=en)
  - [Meet requirements and limits](https://support.google.com/meet/answer/7317473?hl=en)
- DMeet: `docs/features.md`, `docs/feature-gaps.md`, `docs/plan.md`, `docs/backend/plan.md`, and the code files named above.

## Design

### Summary

Only the DMeet API creates meetings. A signed-in user with `meetings.create` makes them in three ways:
- **An instant meeting:** one click on the home page or `/new` starts it with the saved defaults. An "Options" button opens the full options form first.
- **A meeting for later:** a link with no set time, made through the full options form.
- **Their personal room:** **one per person**, with a fixed code they can regenerate. It lives in the person's own personal workspace, so every account now gets a personal workspace, including people who sign up through an invitation.

The DMeet server stops creating meetings for codes it doesn't know. A join is valid with a join ticket the API signed, or, without a ticket, only when the API's policy for that code is in Valkey. Made-up codes get the new protocol error `meeting-not-found`. If Valkey can't be asked and the meeting isn't already live on this server, the join fails closed with `service-unavailable`. The web app shows a "No such meeting" page, and our browser tests get real meetings from the API.

### Where it lives

| Part | Where | What changes |
|---|---|---|
| Creating meetings, personal room, regenerate, link lifetime | **DMeet API + PostgreSQL** | `packages/contracts`, `packages/db`, `services/api`, `packages/api-client` |
| Which codes are valid, and closed (ended, cancelled, replaced) ones | **Valkey**, written by the API and the worker, read by the DMeet server | the `dmeet:meeting:<code>` keys already exist (`packages/contracts/src/rtc.ts:10`). New: tombstone records and a resync check |
| Refusing unknown codes, failing closed | **DMeet server (live meeting)** | `packages/core/src/protocol.ts` (two error codes) and `middleware/src/signaling/` (admission). `meeting.ts` gains only `knowsResumeToken()`; its open-meeting branches stay but can no longer be reached |
| Ending instant links, resync after a Valkey wipe, expiring unused instant meetings | **Worker (background)** | `services/worker/src/ingest.ts`, plus a new `policy-sync.ts` |
| Home page "New meeting", `/new`, "No such meeting" page, personal room card | **Client**: the logic goes in `@dmeet/shared` (hooks) and the UI in `apps/web` | the hooks are shared, so React Native and Electron reuse them |
| StreamHub | none | Fewer junk rooms: a made-up code no longer creates a media room (`registry.ts:26-41`, which runs after `admission()`) |

The rules hold:
- The DMeet server still reads only tickets and Valkey; it never reads the database.
- Apps never talk to StreamHub.
- No UI moves into shared packages.

### Interfaces

#### Contracts (`packages/contracts`)

- **`api.ts`**
  - `API_ERROR_CODES` gains `'meeting-ended'`. The join ticket for an ended instant meeting uses it; `meeting-cancelled` already exists (`api.ts:10-24`).
  - `createMeetingSchema.type` becomes `z.enum(['instant', 'scheduled', 'personal_room'])` (`api.ts:84-103`).
    - The `refine` that a scheduled meeting needs `startAt` is dropped. A `scheduled` meeting with no `startAt` is **"a meeting for later"**: a reusable link with no time. The portal's Schedule dialog still requires a time in its own form.
    - For `personal_room`, `startAt`, `durationMin` and `cohosts` are ignored.
    - **Options on every create path, like Zoom.** `settings` (`meetingSettingsPatchSchema`) and `passcode` are already accepted for every type, `instant` included, and stored on insert (`api.ts:98-99`, `meetings.ts:223-224`). The API needs no change for instant overrides. A test proves they reach the meeting's `effectiveSettings` and the published policy.
    - New optional `inPersonalWorkspace: z.boolean().optional()`. When it's true, the API creates the meeting in the caller's personal workspace (`users.personal_org_id`) instead of the active company. The home page uses it when the active company doesn't allow the user to create meetings (a company `guest`), so every signed-in person can start an instant meeting.
  - **Personal-room settings rule.** `whoCanJoin: 'company'` is refused (`invalid-request`) for a `personal_room` on create and on `PATCH`. In a personal workspace, "company" would mean only the owner. The options form hides that choice for personal rooms, and `lobbyBypass: 'company'` behaves like `'organizers'` there.
  - `MeetingDto.type` gains `'personal_room'` (`api.ts:247`).
  - `MeetingPreviewDto` (`api.ts:270-281`) gains these fields:
    - `type: MeetingDto['type']`
    - `ownerName: string`, so the page can say "Priya's personal room"
    - `status`, which can now be `'ended'` for an instant meeting that ended, or that was never started within 24 h
  - New `regenerateCodeSchema = z.object({ updatedAt: z.string().datetime({ offset: true }) })`.
- **`settings.ts`**
  - `MeetingPolicy` (`settings.ts:59-68`) stays as it is, except that `cancelled` is replaced by a tombstone:

    ```ts
    export interface MeetingTombstone { gone: 'ended' | 'cancelled' | 'revoked'; meetingId: string }
    export type PolicyRecord = MeetingPolicy | MeetingTombstone;
    export const isTombstone = (r: PolicyRecord): r is MeetingTombstone => 'gone' in r;
    export const POLICY_TOMBSTONE_TTL_SEC = 30 * 86_400;
    export const POLICY_SYNC_SENTINEL = 'dmeet:policies:synced';
    ```

  - New pure helpers. Both the API and the worker use them, so the rules exist once:
    - `toMeetingPolicy(row, settings)`: moved from `services/api/src/routes/meetings.ts:45-54`.
    - `meetingLife(row, now)` returns `'joinable' | 'ended' | 'cancelled'`:
      - `cancelled` when the status is cancelled.
      - `ended` when an instant meeting has the status ended.
      - `ended` when an instant meeting still has the status scheduled and `createdAt` is more than 24 h ago (never started).
      - `joinable` otherwise.
  - `PERSONAL_ROOM_DEFAULTS: MeetingSettingsPatch = { waitingRoom: true, joinBeforeHost: false }`, following Zoom's PMI advice. The user confirmed this on 2026-12-09.

#### Database (`packages/db/src/schema.ts:173-203`), migration `0002`

- `uniqueIndex('meetings_personal_room_uq').on(t.ownerUserId).where(sql\`type = 'personal_room'\`)`: **one personal room per person**. Its `org_id` is always the owner's `users.personal_org_id` (`schema.ts:31`). Personal rooms are never cancelled by users (see Permissions), so the index doesn't need a status filter.
- `index('meetings_updated_idx').on(t.updatedAt)`: for the incremental policy resync.
- Update the column comment on `type` to `instant | scheduled | personal_room`.
- **Backfill: every account gets a personal workspace.** Today only people who sign up without a company name get one (`auth.ts:46-49`). People who sign up through an invitation (`auth.ts:36-39`) or found a company (`company` set) don't. The same `0002` SQL migration backfills them, idempotently:
  1. For each `users` row with `personal_org_id IS NULL` and `deleted_at IS NULL`, insert an `organizations` row with:
     - `type = 'personal'`
     - `name = display_name || '''s workspace'`
     - `slug = 'ws-' || substr(md5(random()::text || id), 1, 10)`, because `slug` is unique (`schema.ts:88`)
     - `created_by_user_id = id`
  2. Insert an `org_members` row for that user with `role 'owner'` and `source 'signup'`.
  3. Set `users.personal_org_id`.

  It runs as one `INSERT … SELECT` with CTEs, does nothing on a second run, and doesn't change `last_active_org_id`, so nobody's portal context switches.
- No new tables, so no new retention rule. Tombstones expire in Valkey after 30 days.

**One room per person: how it fits company-scoped meetings.** The user chose one fixed link per person across all companies. Meetings belong to a company (`org_id` NOT NULL), so the room lives in the owner's **personal workspace**:
- **Settings:** platform defaults, then the personal workspace's `meetingDefaults`, then `PERSONAL_ROOM_DEFAULTS` (applied at creation), then the room's own settings (`resolveMeetingSettings`, `settings.ts:51-53`). **No company's defaults apply.**
- **A company member's personal room is not a company meeting.** It doesn't appear in the company's meeting lists, audit log or Insights, and company admins can't see, edit or regenerate it. Its sessions and audit rows belong to the owner's personal workspace: the owner sees them after switching to "My workspace", where they are the owner and have `insights.view_all`.
- **People who join** are counted as `guest` kind, because they aren't members of the owner's personal workspace. Co-hosts must be members of the workspace (`resolveCohosts`, `meetings.ts:80-91`), so in v1 a personal room has no co-hosts.
- **Starting it from a company context works.** `relation()` (`meetings.ts:326-338`) checks membership in the room's `org_id`, the personal workspace, where the owner is an active owner. The owner is therefore host whichever company is active.

#### REST (`services/api`)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `POST /meetings` `{ type: 'instant', settings?, passcode? }` | `requireOrg('meetings.create')`, or the caller's personal workspace with `inPersonalWorkspace` | As today (`meetings.ts:188-249`). The home page and `/new` call it with a localized title and an `Idempotency-Key`, plus `settings` and `passcode` when the user opened "Options". |
| `POST /meetings` `{ type: 'scheduled', settings?, passcode? }`, no `startAt` | same | "Create a meeting for later", made through the full options form. `startAt = null`, status `scheduled`. Reusable after each session (`ingest.ts:157` already sets non-instant meetings back to `scheduled`). |
| `POST /meetings` `{ type: 'personal_room' }` | refused with `invalid-request` | Personal rooms are made only through `/me/personal-room`. |
| `GET /me/personal-room` | `requireAuth` (the person, not the active company) | **Get or create** the caller's one room, in their personal workspace:<ul><li>If `personal_org_id` is missing (a backfill gap or a race), it creates the workspace in the same transaction, so this is self-healing.</li><li>It inserts with `ON CONFLICT DO NOTHING` on the owner-only index, retrying a code clash 5 times as today, then selects by `owner_user_id`.</li><li>The title is `?title=` (1–120 characters, localized by the app, as `meetings.instantTitle` is in `MeetingsPage.tsx:38`). It's used only when the room is created.</li><li>Settings start as `PERSONAL_ROOM_DEFAULTS`.</li><li>When it creates the room, it publishes the policy and writes the audit row `meeting.created` with `orgId` set to the personal workspace.</li></ul>The same answer whatever company is active. |
| `PATCH /me/personal-room` `{ title?, passcode?, settings?, updatedAt }` | `requireAuth`, owner only | Edits the room with the full options form. `whoCanJoin: 'company'` is refused. `conflict` if `updatedAt` is stale. Republishes the policy and audits `meeting.updated` in the personal workspace. It shares the update code with `PATCH /meetings/:id`, which remains for the owner while their personal workspace is active. |
| `POST /me/personal-room/regenerate-code` `{ updatedAt }` | `requireAuth`, owner only | In one transaction:<ol><li>Check `updatedAt` (`conflict` if it changed).</li><li>Set a new `meetingCode()` and `updatedAt`.</li></ol>Then:<ul><li>publish the policy under the new code;</li><li>write a `{ gone: 'revoked' }` tombstone with the 30-day TTL under the old code;</li><li>audit `meeting.code_regenerated` with `{ oldCode, newCode }` in the personal workspace.</li></ul>Returns `MeetingDto`. |
| `PATCH /meetings/:id` | as today | For a `personal_room`, `startAt`, `durationMin` and `cohosts` are ignored and `whoCanJoin: 'company'` is refused. Company admins never reach a personal room: its `org_id` is the owner's personal workspace, and `load()` scopes by the active company (`meetings.ts:152-159`). |
| `DELETE /meetings/:id` | as today | Refuses `personal_room` with `invalid-request` ("Regenerate the link instead"). Cancel now writes a `{ gone: 'cancelled' }` tombstone instead of a policy carrying `cancelled: true` (`meetings.ts:303-310`). |
| `GET /meetings` | as today | Adds `ne(meetings.type, 'personal_room')`. The room has its own card, so it doesn't sit in "upcoming" forever because its `startAt` is null (`meetings.ts:167`). |
| `GET /meetings/by-code/:code` | public | Answers **`404 not-found` for an unknown code, not `204`** (`meetings.ts:340-346`). Adds `type` and `ownerName`. Reports `status: meetingLife(...)` so an ended instant meeting shows "ended". |
| `POST /meetings/by-code/:code/join-ticket` | public | Refuses `meeting-ended` when `meetingLife` says `ended`; `meeting-cancelled` is unchanged (`meetings.ts:366`). Changes the rate limit (see Permissions). |
| `POST /auth/register` | public | Always creates the personal workspace (`auth.ts:36-49`): with an invitation, it creates the workspace **and** the company membership; with `companyName`, it creates the company **and** the workspace. `last_active_org_id` stays as today (the company or invitation org). |

`api-client` (`packages/api-client/src/index.ts:142-159`):
- `meetingPreview(code)` resolves `null` on a 404 ("no such meeting"). Any other failure rejects, as for every call. Its JSDoc changes from "open meeting" to "no such meeting".
- New methods:
  - `personalRoom(title)` (get or create)
  - `updatePersonalRoom(body)`
  - `regeneratePersonalRoomCode(updatedAt)`
- `createMeeting` keeps its signature. The request type gains `inPersonalWorkspace`.

#### Protocol (`packages/core/src/protocol.ts:144-161`)

Two new `ErrorCode`s. No new requests or events.

```ts
/** No meeting has this code: it was never created in DMeet, or its link was replaced. Like Daily's `no-room`. */
| 'meeting-not-found'
/** The server can't check this meeting right now (its meeting store is unreachable). Try again shortly. */
| 'service-unavailable'
```

Daily's name is `no-room`. We use `meeting-not-found` because our noun is "meeting" and it sits alongside `meeting-ended`, `meeting-full` and `meeting-locked`.

`meeting-ended` stays as it is and now also covers instant links that ended and cancelled meetings. A replaced personal-room code answers `meeting-not-found`, so the error doesn't reveal that the link once existed.

#### DMeet server admission (new `middleware/src/signaling/admission.ts`, moved out of `handlers.ts:232-252`)

`lookupPolicy()` (`middleware/src/valkey.ts:24-33`) returns `PolicyRecord | null | undefined`. It reads a legacy `{ cancelled: true }` value as `{ gone: 'cancelled' }` for one release.

```
admission(conn, params):
  live = registry.get(code)
  // 1. A resume is not a new admission: someone already let in comes back (30 s seat, keepMedia).
  if live && params.resumeToken && live.knowsResumeToken(params.resumeToken) → as today, using live.policy
  stored = await lookupPolicy(code)                // one Valkey GET, timeout 1 s (valkey.ts:10)
  // 2. Closed codes win over everything, tickets included.
  if stored is a tombstone → throw gone === 'revoked' ? meeting-not-found : meeting-ended
  // 3. A ticket is proof that the API issued this meeting (signed ≤ 12 h ago). Trust it even if Valkey is down or empty.
  if params.token → verifyTicket (as today, ticket.ts:9-20)
  // 4. No ticket: the code must be known.
  policy = stored ?? live?.policy ?? null          // a live meeting survives a Valkey outage or wipe
  if stored === undefined && !policy → throw service-unavailable   // fail closed
  if !policy → throw meeting-not-found
  ticketRequired / anonymous identity as today
```

- The check runs **before** `registry.getOrCreate()` (`handlers.ts:212`), as today. A refused join leaves nothing behind: no `Meeting`, no StreamHub room.
- Today a meeting that is live in memory never re-reads Valkey (`handlers.ts:247`). With this change, every join reads Valkey once, so a cancel or an ended link takes effect for a meeting that is still live.
- `Meeting.knowsResumeToken(token)` is a small public method over `resumable`, `participants` and the away set that `findAway` and `takeResumable` already search (`meeting.ts:206-213`).
- The `!this.policy` branches in `meeting.ts` (first person becomes host `:434`, no cap `:222`, and so on) become unreachable. Keep them for now: removing them is a separate clean-up, and keeping them leaves a dev flag possible (Options).

#### SDK (`packages/core`)

- **Errors:** `DMeetErrorCode` inherits the two new codes (`errors.ts:3-4`).
- **Reconnect (`meeting.ts:686`):** add `'meeting-not-found'` and `'ticket-invalid'` to the codes that stop the reconnect loop, because they are permanent. `service-unavailable` keeps retrying with the existing backoff.
- **Public API:** no new methods; the meeting has to be created through the DMeet API.
- **Daily naming:** the closest Daily idea is `error.type: 'no-room'`, which we mirror as an error code.
- **README:** update `:32-39` (quick start), `:86` (`meeting(id)`: "The meeting must already exist: create it with the DMeet API. Unknown ids reject with `meeting-not-found`") and `:115` (drop "204 for an open meeting").

#### Shared hooks (`packages/shared`)

- **`useMeetingAccess(code)`** (`use-meeting-access.ts`) returns `{ status: 'loading' | 'ready' | 'not-found' | 'unreachable', preview, signedIn, prepare, retry }`.
  - An API failure is no longer "treat as open" (lines 32, 40). It becomes `unreachable`, with a retry.
  - `prepare()` always fetches a ticket. Every join from the DMeet app therefore carries one, and depends on Valkey only for tombstones.
- **Data hooks** (`data/queries.ts`):
  - `usePersonalRoom()`: get or create, with a localized title.
  - `useUpdatePersonalRoom()`.
  - `useRegeneratePersonalRoomCode()`.
  - `useStartInstantMeeting()`:
    - It creates with a localized title, a stable idempotency key, and optional `settings` and `passcode` from the Options dialog.
    - It picks `inPersonalWorkspace` when `!can('meetings.create')` in the active company.
  - New key `queryKeys.personalRoom()`, which is per user, not per company. Its mutations refresh it.
  - `useMeetingDefaults({ personalWorkspace })`: the resolved defaults the options form starts from. Today's `use-org-defaults.ts` reads only the active company's defaults; this hook can also read the personal workspace's.
- **Clean-up:** remove `generateMeetingCode()` (`lib/meeting-code.ts:11-15`), its export and its test, so no app can make a code again.

#### Web UI: meeting options on every create path, like Zoom

These pieces move from `features/portal/meetings/` to a new `apps/web/src/features/meeting-setup/`, because the home page and the portal both use them now:
- `MeetingOptionsForm.tsx` (`MeetingOptionsForm.tsx:9`): who can join, who can share their screen (everyone or hosts only), waiting room, lobby bypass, join before host, mute and camera off on entry, chat, reactions, maximum participants.
- The passcode field from `MeetingDialog.tsx:138-145`.

A new `MeetingSetupDialog` has four modes:
- **`instant`:** title, passcode and the full options form, then the button **Start now**.
- **`later`:** title, passcode and the full options form, then **Create link**. The result view shows the link with **Copy** and **Join now**.
- **`personal_room`:** passcode and the full options form, without "company only" under who can join. Then **Save**.
- **`scheduled`:** the existing portal dialog, with date, time and co-hosts added.

In create modes the options form is **open, not collapsed**. Today the portal hides it behind "Show options" (`MeetingDialog.tsx:58,155-158`).

The form starts from `useMeetingDefaults()`, the saved defaults of the company or personal workspace the meeting will be created in. Only the values the user changes are sent as `settings`.

Where each create path starts:

| Path | One click | With options |
|---|---|---|
| Home "New meeting", then **Start an instant meeting** | creates with the saved defaults and opens the pre-join | each menu row has an **Options** button (a gear) that opens `MeetingSetupDialog` in `instant` mode |
| Home or portal, **Create a meeting for later** | none: always the full form | `later` mode |
| Portal Meetings, **Start instant meeting** (`MeetingsPage.tsx:35-42`) | as today | an **Options** button next to it, `instant` mode |
| Portal Meetings, **Schedule** | none: always the full form | `scheduled` mode, with the options shown open |
| Personal room card, **Edit** | none | `personal_room` mode |
| `/new` | one click with the saved defaults | `/new?options=1` opens the dialog first |

### Permissions and security

- **Who creates:** anyone with `meetings.create`, which is owner, admin or member (`roles.ts:37-40`). It's checked by `requireOrg` in the API, never only in the UI.
  - The DMeet server refuses everything else by construction, because a code exists only if the API made it.
  - Company `guest`s can't create **in that company**. Every account now owns a personal workspace (backfill above), so every signed-in person can create there: the home page falls back to `inPersonalWorkspace`. Signed-out visitors can't create anything.
- **Personal room:**
  - Only its owner can see, edit or regenerate it, through `/me/personal-room` with `requireAuth`.
  - No company admin has rights over it, because it isn't company data.
  - Nobody can delete it.
- **Deactivated in a company:** no effect on the personal room, because it doesn't belong to the company. Their company meetings behave as today.
- **Account deleted or disabled:**
  - There is no account-deletion endpoint yet; only the `users.deleted_at` column exists (`schema.ts:37`).
  - When account deletion is built, it must:
    1. set the room's status to `cancelled`;
    2. write a `{ gone: 'cancelled' }` tombstone, so the fixed link dies at once;
    3. then delete or anonymize the personal workspace. Rows cascade from the organization (`schema.ts:178-180`), but Valkey keys don't, which is why the tombstone comes first.
  - The backfill also skips accounts with `deleted_at` set. This is written into the plan as a requirement for that feature.
- **Governance trade-off:** companies can't see or restrict employees' personal rooms. A "members may not use personal rooms" company setting is a possible follow-up.
- **Input limits:** as in the existing schemas. Title 1–120, passcode 4–10 alphanumeric, settings through `meetingSettingsPatchSchema`. The server still checks the `meetingId` regex (`handlers.ts:19`).
- **Guessing codes:** each code is 10 letters from a 25-letter alphabet, about 9.5 × 10¹³ codes (`crypto.ts:40-51`). With 10⁶ live codes, one guess hits with a chance of about 10⁻⁸.
  - Guesses are limited to 300/min per IP on the API (`app.ts:37-41`).
  - On the DMeet server, guesses are limited by the per-connection limit of 20/s. Each costs one Valkey GET, and refusals are counted in `dmeet_realtime_requests_total{method="join",outcome}` (`client-connection.ts:126`).
  - A personal room's code lives a long time. Its defenses are the waiting room on by default, an optional passcode, and regenerating the link.
- **Rate limit on join tickets:** today it's 30/min per IP (`meetings.ts:363`). Every DMeet-app join now needs a ticket, so 500 colleagues behind one company NAT would hit that. The new key:
  - `user:<id>` for signed-in callers, at 60/min;
  - `ip:<ip>:<code>` for anonymous callers, at 120/min.

  Wrong passcodes are still bounded per (IP, code).
- **What a malicious client could try**
  - **Invent codes:** refused with `meeting-not-found`. No room is created and no memory is held.
  - **Replay an old ticket after cancel or regenerate:** refused, because the tombstone check comes before the ticket.
  - **Replay a ticket while Valkey is down:** accepted until it expires (at most 12 h). It was genuinely issued for a meeting that existed, so we accept that and note it.
  - **Flood joins to keep a closed meeting alive:** impossible, because closed codes are refused before `getOrCreate`.
  - **Use a resume token on a closed code:** only honoured while a seat is actually held in memory (30 s).
- **Privacy:**
  - Nothing new is stored about people.
  - The audit log of the owner's personal workspace keeps the old and new codes of a regenerated link, for as long as that workspace exists. Company audit logs never see personal-room activity.
  - Tombstones hold only a meeting id, for 30 days.

### Scaling

| | 2 people | 50 people | 500 people | Several DMeet server instances |
|---|---|---|---|---|
| DMeet server per join | 1 Valkey GET (about 0.2 ms) | 50 GETs over the join burst | 500 GETs; Valkey does about 10⁵ ops/s, so this is negligible | The same: admission keeps no local state except `live`, so any instance can decide |
| Fan-out added | none (O(n) per join, as before) | none | none | none |
| API per DMeet-app join | preview (2 queries) + ticket (about 4 queries + 1 Valkey SET) | about 300 queries if everyone joins in the same minute, about 5/s | about 3000 queries in a minute, about 50/s, fine for PostgreSQL; the new rate-limit key keeps a NAT'd office from being blocked | API instances are stateless |
| Valkey memory | about 1 KB per joinable meeting key, about 100 B per tombstone (30 d) | | | 10⁵ joinable meetings is about 100 MB. Expiring scheduled links is deferred (Answers, 5) |
| PostgreSQL | creating: 1 insert + audit. Personal-room upsert on its owner-only partial unique index. The `0002` backfill adds 1 organization + 1 membership per account without a personal workspace, in one statement | | | Resync every 5 min: an indexed scan on `updated_at` over the last 15 min. A full resync (sentinel missing) pages 1000 rows with a pipelined SET: about 100 round trips for 10⁵ meetings |
| StreamHub | none added, and fewer junk rooms | | | |
| Hot paths | none (admission runs once per join, never per packet or stats tick) | | | |

- **Restarts.** The DMeet server holds nothing new. After a restart, clients rejoin with their ticket or resume token: the ticket path works even with Valkey down, and the ticketless path reads Valkey.
- **Valkey restarts.** A Valkey restart with its default RDB snapshot keeps the keys. A wipe is detected by the missing `POLICY_SYNC_SENTINEL`, and the worker republishes within 5 minutes. Meanwhile, the DMeet app keeps working because every join has a ticket, and the ticket endpoint republishes (`meetings.ts:403`).
- **Multi-instance.** Splitting one meeting across instances is the existing open item F16 (`docs/plan.md:220`). This design doesn't make it worse.

### Client performance

- **Home page:** the "New meeting" menu uses the existing `Popover` and `Menu` primitives. It adds no new dependency and doesn't load the SDK. The signed-out case renders a link to `/login?redirect=/new`. The options dialog (`MeetingSetupDialog`, below) is lazy-loaded on first open, so the home page bundle doesn't grow by the form.
- **"No such meeting":** `MeetingRoute` renders a light `MeetingGate`, which holds `useMeetingAccess` and the status pages. It lazy-imports `MeetingPage` (the SDK, `@/lib/dmeet-client`) only when the code is joinable. A bad link therefore never downloads the SDK, and doesn't start a `useMeetingSession` (`MeetingPage.tsx:19-20`).
- **Re-renders:** the access status is local state in the gate. The personal room card reads one query. Meeting views are untouched.
- **React Native:** every new hook is in `@dmeet/shared`, with no DOM. The SDK change is two string literals in a list, with no ES2020 concerns.

### Failure modes

- **Reconnect partway through.** A resume with a known `resumeToken` skips the validity check, so even a Valkey outage, a just-cancelled meeting or a regenerated code doesn't drop someone already inside. After a DMeet server restart there's no seat in memory:
  - with a ticket, the person gets back in;
  - ticketless with Valkey up, they get back in;
  - ticketless with Valkey down, they get `service-unavailable` and the SDK keeps retrying (`RECONNECT_DELAYS_MS`).
- **Late joiner.** Needs nothing new: `JoinedResult` is unchanged.
- **The host leaves.**
  - An instant meeting goes on through the host hand-over (`meeting.ts:425-440`).
  - Its link dies only when the session ends with `host_ended` or `all_left` (60 s after the room is empty, `config.ts`).
  - The worker today sets `ended` for **any** end reason (`ingest.ts:157`). It will set `ended` only for `host_ended` or `all_left`. For `server_restart`, `media_server_lost` or `error` it sets `scheduled`, so people can come back.
  - `session.started` (`ingest.ts:141`) won't revive an `ended` instant meeting.
- **Races.**
  - **Regenerate from two tabs or devices at once** (only the owner can regenerate): the second fails with `conflict` (`updatedAt`).
  - **A double click on "New meeting":** the same `Idempotency-Key` returns one meeting (`meetings.ts:192-204`). The `/new` route guards its effect with a ref, so React's StrictMode double-mount doesn't hit the "still being created" `conflict` (`:198`).
  - **Two first-time personal-room creates** (two tabs, or two devices): the owner-only unique index means both get the same row. The same goes for two concurrent lazy creations of a personal workspace: `GET /me/personal-room` locks the user's row (`SELECT … FOR UPDATE` on `users`) before checking `personal_org_id`.
- **Personal workspace missing** (an account made between the migration and the new `register` code, or a failed backfill): `/me/personal-room` creates it on demand. `inPersonalWorkspace` creates use the same `ensurePersonalWorkspace()` helper.
- **Deactivated in a company while in their personal room:** nothing changes; the room isn't company data. Removed from every company: the room still works, because the personal workspace is always theirs.
  - **The worker's "ended" tombstone vs a join a second later:** a ticketless join in that window (the flush is about 1 s) can start a new session. That's harmless: the API already says ended, and the next end writes the tombstone again.
- **Valkey down.**
  - **API:** create, edit and cancel succeed, because the database is the source of truth. `publishPolicy` failures are counted (new `dmeet_api_policy_publish_failures_total`), and the 5-minute incremental resync repairs them.
  - **DMeet server:** ticket joins work; ticketless joins to meetings that aren't live fail closed.
- **API down.** The web app shows "Can't reach DMeet" with a retry, no longer an open meeting. Joins that are already live are unaffected.
- **StreamHub down.** Nothing new: admission comes before the room is created.
- **Worker down.**
  - Instant links don't end, and the API keeps reporting them as `live` or `scheduled`, until the worker is back. Status lag is already true today.
  - The 24-hour expiry of never-started instant meetings is enforced by the API (`meetingLife`) without the worker; the worker only adds the tombstone.
- **Older clients.**
  - **An old SDK or reference app on a made-up code:** `join` rejects with an unknown code. The DMeetError carries the string, the app shows a generic error, and the old reconnect loop retries a few times, which is harmless.
  - **An old web tab:** its `meetingPreview` now throws on the 404, it falls back to "open" (old code) and joins without a ticket. The server answers `meeting-not-found`, so it is refused and nothing is created.
- **Upgrade with live open meetings.** The deploy restarts the server. Rejoins of open meetings get `meeting-not-found`, and the SDK stops and shows "ended". Deploy when `/health` shows no clients.

### Options considered

**How the server knows a code is valid**

| | How | Pros | Cons |
|---|---|---|---|
| **A. Valkey registry + tickets, fail closed (recommended)** | as above | Small change to `admission()`. Ticketless joins for "anyone" meetings keep working for SDK customers and the reference app. No new hop on the join path | Valkey becomes the registry: needs tombstones and a resync for wipes. Valkey memory grows with meetings |
| B. A ticket on every join (the Zoom Video SDK JWT model) | Refuse any join without a ticket | Strongest and simplest on the server: no lookup but tombstones. A Valkey outage doesn't matter | Every SDK customer needs a backend to get tickets, which is effectively the API-keys product we don't have yet. The reference app and tests need tickets for every user. The API must be up for every join |
| C. The DMeet server asks the API over HTTP for unknown codes | an internal `GET /internal/meetings/:code` | Always fresh, no sync | A new dependency and latency on the join path, an internal auth secret, and API down means joins down. Goes against "facts reach the server by ticket or Valkey" (dmeet-backend skill) |

A is about two days of work. B can become the default later, once customers can mint tickets with API keys.

**What replaces open meetings for SDK customers, the reference app and tests**

| | What | Verdict |
|---|---|---|
| T1. Dev-only `OPEN_MEETINGS=true` on the DMeet server | `null` becomes open, as today. The config refuses it when `NODE_ENV=production`, and `deploy/` never writes it | **Rejected by the user (2026-12-09):** meetings come from the portal or API only, with no dev switch |
| T2. Tests and the reference app use meetings made through the DMeet API | A small helper creates a meeting with a fixed dev account; the host gets a ticket; guests join ticketless, or with tickets | **Chosen.** It tests the real path, and the reference app shows customers the right pattern. Cost: `test:e2e` and `test:pair` now need the API, PostgreSQL and Valkey running, which the `dmeet-stack` skill already starts |
| T3. API-key "create room" (Daily `POST /rooms`) plus customer-signed tokens | Part of "API keys, a customer dashboard and usage metering" (`docs/plan.md:164`) | **Deferred** to that roadmap item. Until then, SDK customers create meetings in the DMeet portal or API and join by code (ticketless for "anyone" meetings), or with a ticket from `join-ticket` |

**Where one room per person lives**

| | How | Verdict |
|---|---|---|
| **P1. In the owner's personal workspace (chosen)** | `org_id = users.personal_org_id`; every account gets a workspace (register + backfill) | Keeps `org_id` NOT NULL, so Insights, audit, policy and settings resolution work unchanged. Companies don't see the room. Costs one organization row per account |
| P2. `meetings.org_id` nullable for personal rooms | no workspace needed | Every query that scopes by company, plus Insights (`insights.ts:87-88`), the policy (`orgId: string`) and the session records, would need a special case. Rejected |
| P3. In the active company at creation, kept there | no new workspace | The room would vanish, or belong to a company the person left. Company admins would control a "personal" link. Rejected |

**How each browser test gets a valid meeting afterwards**

- **New `tests/e2e/lib/api.mjs`** (`API_URL`, default `http://localhost:4100/api/v1`):
  - `devAccount()`: logs in as `e2e@dmeet.test` / a fixed dev password, and registers the account on a 401.
  - It sets the account's workspace meeting defaults to `{ waitingRoom: false }` with `PATCH /orgs/:id` (owner).
  - `createMeeting({ type, settings })` returns `{ code }`.
  - `hostTicket(code)` returns a ticket signed in as the owner.
  - `guestTicket(code, name)` returns a ticket without auth.
- **`test:pair` (`pair.mjs:3,11`):** `const M = (await createMeeting({ type: 'instant' })).code`, and both users join ticketless. There's no host yet and join-before-host is on, so neither is held in the waiting room (`meeting.ts:229-231`).
- **`test:e2e` (`meeting.test.mjs:11-12`):** creates the meeting the same way. The first user opens `?m=<code>&t=<hostTicket>`, so they are host by ticket (today they're host as the first person in, `meeting.ts:434`). Others join ticketless. A new step opens `?m=zzz-zzzz-zzz` and expects the `meeting-not-found` error.
- **`test:web` (`web.test.mjs:13,94,137,146`):**
  - Ashok signs in through `/login` as the dev account, with the display name "Ashok".
  - On the home page, "New meeting", then "Start an instant meeting", lands on `/<code>`: that becomes `CODE`, which tests the feature itself.
  - The dark Arabic browser then visits a made-up code (the "No such meeting" page: screenshot and axe) and `CODE`'s pre-join.
  - Priya, Ravi and the rest join as guests, as now. The waiting-room step still turns the room on explicitly (`:314`).
- **`test:portal`:** already uses API meetings. It adds personal-room steps (Test plan).
- **`test:prod` (`prod.test.mjs:62-63`):** with no API, `/abc-defg-hij` now shows the "Can't reach DMeet" page. Its heading must be real text in en and ar, and the test checks exactly that.

### Build plan

In layer order. Each step lists its files.

1. **Contracts.**
   - `packages/contracts/src/api.ts`:
     - the error code;
     - the `type` enum and `refine`;
     - `inPersonalWorkspace`;
     - the DTO fields;
     - `regenerateCodeSchema`;
     - `updatePersonalRoomSchema`, which is `updateMeetingSchema` without time fields or co-hosts and refuses `whoCanJoin: 'company'`.
   - `packages/contracts/src/settings.ts`: `MeetingTombstone`, `PolicyRecord`, `isTombstone`, `toMeetingPolicy`, `meetingLife`, `PERSONAL_ROOM_DEFAULTS`, constants.
   - `packages/contracts/src/index.ts`: exports.
2. **Database.** `packages/db/src/schema.ts`: the owner-only partial unique index, the `updated_at` index and the comment. Then:
   1. `npm run db:generate`, which writes `packages/db/drizzle/0002_*.sql`.
   2. Append the personal-workspace backfill SQL (above) to that file by hand, **before it is ever applied**.
   3. Run it twice on a copy of the dev database to prove it's idempotent.
3. **API.**
   - `services/api/src/lib/policy.ts` (new): `publish`, `publishTombstone` and `republishOrgMeetings`, moved out of `routes/meetings.ts`. That file is at 406 lines, so this split brings it back under 400.
   - `services/api/src/lib/valkey.ts`: `publishPolicy(code, PolicyRecord | null, ttlSec?)`, plus the failure counter in `lib/metrics.ts`.
   - `services/api/src/lib/personal-workspace.ts` (new): `ensurePersonalWorkspace(tx, user)`, which locks the user row and creates the workspace and its owner membership if they're missing.
   - `services/api/src/routes/auth.ts:36-49`: register always calls it (invitation and company sign-ups included).
   - `services/api/src/routes/meetings.ts`:
     - refuse `personal_room` in create
     - `inPersonalWorkspace` in create
     - a test that `settings` and `passcode` overrides on instant meetings reach the policy
     - personal-room field rules in `PATCH`
     - list filter
     - refuse delete
     - cancel tombstone
     - by-code 404 and new fields
     - `meetingLife` in join-ticket
     - rate-limit `keyGenerator`
   - `services/api/src/routes/personal-room.ts` (new), registered in `app.ts`:
     - `GET /me/personal-room` (get or create)
     - `PATCH /me/personal-room`
     - `POST /me/personal-room/regenerate-code`

     All three use `requireAuth`.
   - `orgs.ts` doesn't change: deactivation in a company doesn't touch the personal room.
4. **api-client.** `packages/api-client/src/index.ts`: `meetingPreview` 404 → null, `personalRoom(title)`, `updatePersonalRoom()`, `regeneratePersonalRoomCode()`.
5. **Worker.**
   - `services/worker/src/ingest.ts`: end status by reason (pure `instantEndStatus(reason)`), the "ended" tombstone, no revive in `session.started`.
   - `services/worker/src/policy-sync.ts` (new):
     - the sentinel check;
     - a full or incremental resync;
     - expiring never-started instant meetings: status `ended` + tombstone.
   - `services/worker/src/index.ts`: a BullMQ job scheduler every 5 min with a `jobId`.
   - `services/worker/src/metrics.ts`: a resync counter.
6. **Protocol.** `packages/core/src/protocol.ts`: `meeting-not-found` and `service-unavailable`.
7. **DMeet server.**
   - `middleware/src/valkey.ts`: `lookupPolicy` returns `PolicyRecord`, with the legacy `cancelled` mapping.
   - `middleware/src/signaling/admission.ts` (new, with the lookup injectable for tests).
   - `middleware/src/signaling/handlers.ts`: uses it.
   - `middleware/src/meetings/meeting.ts`: `knowsResumeToken()`.
8. **SDK.**
   - `packages/core/src/meeting.ts:686`: the reconnect stop list.
   - `packages/core/README.md`: quick start, `meeting(id)`, the company-meetings section, the error table.
   - `packages/core/CHANGELOG.md`: a minor version: new error codes, and the server no longer creates meetings.
9. **React store.** No change: `joinError` and `endReason` already carry the code.
10. **Shared.**
    - `packages/shared/src/hooks/use-meeting-access.ts`.
    - `packages/shared/src/data/queries.ts`: `usePersonalRoom`, `useUpdatePersonalRoom`, `useRegeneratePersonalRoomCode`, `useStartInstantMeeting` (settings and passcode overrides, the personal-workspace fallback), `useMeetingDefaults`, `queryKeys.personalRoom`.
    - `packages/shared/src/lib/meeting-code.ts` and `packages/shared/src/index.ts`: remove `generateMeetingCode`.
11. **Web.**
    - `apps/web/src/features/meeting-setup/` (new):
      - `MeetingOptionsForm.tsx` and `use-meeting-defaults.ts`, moved from `features/portal/meetings/` (the latter replaces `use-org-defaults.ts`);
      - `MeetingSetupDialog.tsx` (the modes `instant`, `later` and `personal_room`), lazy-loaded;
      - `PasscodeField.tsx`, taken from `MeetingDialog.tsx`.
    - `apps/web/src/routes/new.tsx` (new):
      - Signed in, it creates the meeting with the saved defaults and `replace`s to `/<code>`.
      - `?options=1` opens the dialog first.
      - Signed out, it redirects to `/login?redirect=/new`.
      - It shows a spinner meanwhile and the error toast on failure.
    - `apps/web/src/features/home/HomePage.tsx`, plus new `NewMeetingMenu.tsx`:
      - The menu has three items:
        - Start an instant meeting, with an **Options** gear on the row
        - Create a meeting for later, which opens the full form
        - My personal room
      - When the active company doesn't allow creating, the instant and later items create in the personal workspace and say so ("in your workspace").
      - Signed-out visitors see "New meeting" as a link to sign in.
    - `MeetingsPage.tsx:35-42`: an **Options** button next to "Start instant meeting". `MeetingDialog.tsx` (scheduled) shows the options form open on create.
    - `apps/web/src/routes/$meetingId.tsx` and new `apps/web/src/features/meeting/MeetingGate.tsx`: access check, lazy `MeetingPage`.
    - New `apps/web/src/features/meeting/components/status/MeetingUnavailable.tsx`: not found, ended, cancelled, unreachable with retry. It has the actions "Back to home" and, when signed in, "Start a new meeting".
    - `PreJoinScreen.tsx`: drop its cancelled branch, which moves to the gate. `MeetingPage.tsx`: a server-side `meeting-not-found` join error renders `MeetingUnavailable`.
    - `apps/web/src/features/portal/meetings/PersonalRoomCard.tsx` (new), shown at the top of `MeetingsPage.tsx` **in every company context**. It's the same room everywhere, and it's labelled "Your personal room · in your workspace".
      - It shows the link with Copy, and the buttons Start, Edit (`MeetingSetupDialog` in `personal_room` mode) and Regenerate.
      - Regenerate opens a confirm `Dialog`: "The old link stops working".
      - It warns, as Zoom does, that the room isn't for public or back-to-back meetings.
      - A link, "Insights for this room", switches to the personal workspace.
    - `MeetingDetailPage.tsx` and `MeetingStatusBadge.tsx`: the personal-room label and the "ended" status for expired instant meetings.
12. **i18n.** `packages/i18n/src/locales/en.json` and `ar.json` get these keys:
    - `home.newMenu.{instant,later,personalRoom,options,inWorkspace}`, `home.signInToCreate`
    - `meetingSetup.{instantTitle,laterTitle,personalRoomTitle,startNow,createLink,save,linkReady,joinNow}`
    - `meeting.unavailable.{notFoundTitle,notFoundText,endedTitle,endedText,cancelledTitle,unreachableTitle,unreachableText,retry,startNew,backHome}`
    - `meetings.personalRoom.{title,ofName,copy,start,edit,regenerate,regenerateConfirm,warning}`, `meetings.laterTitle`, `meetings.noSetTime`
    - `errors.meeting-not-found`, `errors.service-unavailable`

    `packages/i18n/src/errors.ts` gets the `KNOWN` entries for both new codes. `meeting-ended` already exists in both.
13. **Reference app and tests.**
    - `frontend/js/meeting.js`: `?t=<ticket>` is passed as `token` (lines 9, 73), with a header comment.
    - `tests/e2e/lib/api.mjs` (new), `pair.mjs`, `meeting.test.mjs`, `web.test.mjs`, `portal.test.mjs`, `prod.test.mjs`.
14. **Docs.**
    - `docs/features.md`: add personal room, instant from home, for-later, "no such meeting", and fail closed. Replace "Guest join for open meetings" and "The first person in an open meeting becomes host".
    - `docs/plan.md`: Status, and a Decisions-log row. It replaces the 2026-12-05 line "open meetings keep working with no account" (`:209`).
    - `docs/feature-gaps.md:71`.
    - `docs/start-locally.md` and `.claude/skills/dmeet-stack`: the browser tests now need the API, PostgreSQL and Valkey.
    - `docs/backend/plan.md:346`: the index is now owner-only and the room lives in the personal workspace. The account-deletion requirement (tombstone the room first) goes into `docs/plan.md`.
    - `deploy/`: no new environment variable. `update.sh` already runs migrations (`update.sh:41`), and that is when the backfill runs. Take the usual backup first.

### Test plan

**Unit tests**

- **`middleware/test/admission.test.ts` (new):**
  - Unknown code with Valkey up: `meeting-not-found`, and no meeting is created in the registry.
  - Unknown code with Valkey down: `service-unavailable`.
  - Code live in memory with Valkey down: admitted under the live policy.
  - Live in memory with the Valkey key missing (wiped): admitted.
  - Each tombstone (`ended`, `cancelled`, `revoked`) beats a valid ticket.
  - A valid ticket with Valkey down: admitted.
  - A resume token known to the live meeting, with a tombstone present: admitted.
  - The legacy `{ cancelled: true }` value: `meeting-ended`.
  - `ticketRequired` without a ticket: `ticket-required`, unchanged.
- **`middleware/test/meeting.test.ts`:** the existing cases that relied on open meetings get a policy fixture.
- **`services/api/test/meeting-life.test.ts` (new):**
  - `meetingLife` for each type and status.
  - The 24-hour boundary for a never-started instant meeting.
  - A personal room and a scheduled meeting with no start time are always joinable.
  - `toMeetingPolicy` sets `ticketRequired` for a passcode or for `whoCanJoin`.
- **`services/api/test/personal-room-rules.test.ts` (new):**
  - `updatePersonalRoomSchema` and the create rules refuse `whoCanJoin: 'company'`, and accept every other option.
  - `PERSONAL_ROOM_DEFAULTS` resolve to waiting room on and join before host off, over workspace defaults that say the opposite.
- **Migration check** (manual, in the build step): on a dev database with an invited user and a company founder, `npm run db:migrate` gives each one a `personal_org_id` and an owner membership. A second run changes nothing, and `last_active_org_id` is unchanged.
- **`services/worker/test/ingest-status.test.ts` (new):** `instantEndStatus` for each `SessionEndReason` (`rtc.ts:119`).
- **`packages/core/test/signaling.test.ts`:** a join that rejects with `meeting-not-found` doesn't retry, while `service-unavailable` retries during a reconnect. Uses a fake WebSocket.
- **`packages/shared/test/helpers.test.ts`:** remove the `generateMeetingCode` case. Add a pure `accessStatus(previewResult)` mapping test: 404 → not-found, network error → unreachable, ended → status.
- **API scoping test.** There's no API test-database harness yet (`services/api/test` holds only `page` and `roles`). These rules are covered in `test:portal` now, and become API tests when that harness exists:
  - a company admin's `PATCH` or `DELETE /meetings/:id` on an employee's personal room gives 404;
  - the room doesn't appear in the company's meetings, audit log or Insights.

**Browser tests**

- **`tests/e2e/web.test.mjs`:**
  1. Signed-out home: "New meeting" goes to `/login`.
  2. Ashok signs in. Home "New meeting", then "Start an instant meeting", lands on the pre-join of a server-made code.
  2b. Ashok opens the **Options** gear on "Start an instant meeting". The full form is shown open. Set "Who can share their screen" to "Hosts only", then Start now. Later, Priya's share button is disabled (`features.screenShare`), which proves the instant overrides reach the server. Screenshot `web-4b-instant-options`, and axe.
  3. The dark Arabic browser visits `/zzz-zzzz-zzz`: the "No such meeting" heading in Arabic, RTL. Screenshot `web-3b-not-found-dark-ar`, and axe.
  4. The rest as now, with Ashok as host by ticket.
  5. At the end, Ashok ends the meeting for everyone. A guest who reloads `/<CODE>` sees "This meeting has ended", after waiting for the worker (poll up to 5 s).
- **`tests/e2e/portal.test.mjs`:**
  1. The owner opens Meetings: the personal-room card shows a code.
  2. Copy the link, then Start: the owner joins as host.
  3. A guest knocks (waiting room on by default) and is admitted.
  4. The owner regenerates: the code changes, the old link shows "No such meeting", and the new link opens the pre-join.
  5. Deleting the personal room isn't offered.
  6. "Create a meeting for later" on the home page opens the full options form. Set a passcode and turn chat off, then create. The link is shown; open it as a guest: the passcode is asked for, and chat is off in the room.
  7. **One room per person:**
     - The invited member (who signed up through an invitation) has a personal workspace in the workspace switcher, and a personal room.
     - Switching the member between the company and "My workspace" shows the **same** code.
     - The owner (a company admin) doesn't see the member's room in "whole company" meetings, the audit log or Insights.
  8. **Deactivation:** the owner deactivates the member in the company. The member's personal-room link still opens the pre-join, for the member signed in, and for a guest.
  9. A company `guest`-role user can still start an instant meeting from the home page ("in your workspace"). It's created in their personal workspace.
  10. In the personal room's Edit dialog there's no "company only" choice under "who can join".
  11. Screenshots in light and dark, en and ar.
- **`tests/e2e/meeting.test.mjs`:** the made-up code is refused with `meeting-not-found`. The host is decided by ticket.
- **`tests/e2e/prod.test.mjs`:** the "unreachable" page has real text in en and ar.

**What to measure**

- Join latency before and after: time from the `join` request to `JoinedResult` at p50 and p95, from the SDK's debug log in `test:pair`. Expect under 2 ms added.
- `POST /join-ticket` p95 with 50 parallel requests (a short script in `tests/e2e/lib`). Target under 50 ms locally.
- Home click to pre-join for an instant meeting. Target under 1 s locally.
- The full resync with 10⁴ seeded meetings. Target under 10 s, with no join slowdown while it runs.

### Open questions

The user answered the earlier questions on 2026-12-09 (see Answers below). These remain, each with a default:

1. **SDK customers before API keys.** Default: they create meetings in the DMeet portal or API and join by code (ticketless for "anyone" meetings, or with a ticket). Daily-style "create room with an API key" waits for the "API keys, customer dashboard" roadmap item. Confirm that's acceptable, because nobody outside DMeet can create a meeting until then.
2. **Companies and personal rooms.** Default: companies can't see or restrict their members' personal rooms in v1. A company setting such as "members may not use personal rooms" is a follow-up, if company admins ask for it.
3. **Company admins restricting meeting creation per role** (like Meet EDU's "Call creation"). Default: a follow-up.

## Answers (2026-12-09)

The user's answers, and what they changed in the Design above.

1. **Instant link lifetime:** until the meeting ends: the host ends it, or everyone leaves (60 s). A link that is never used dies after 24 h. A server restart doesn't end it. This matches the earlier default; no change.
2. **Personal room scope: one per user**, across all companies. The design changed to match:
   - **Where it lives:** the room lives in the owner's personal workspace (`org_id = users.personal_org_id`). The unique index is on `owner_user_id` only.
   - **Every account gets a personal workspace.** `register` creates one for invitation and company sign-ups too (`auth.ts:36-49`). Migration `0002` backfills existing accounts, idempotently, and `ensurePersonalWorkspace()` repairs any gap on demand.
   - **Settings:** platform defaults, then the personal workspace's defaults, then `PERSONAL_ROOM_DEFAULTS`, then the room's own settings. `whoCanJoin: 'company'` isn't offered for a personal room.
   - **It isn't a company meeting.** Company defaults, admins, audit log and Insights don't apply. Its sessions and audit rows belong to the owner's workspace. Joiners count as guests, and there are no co-hosts in v1.
   - **Endpoints:** `GET`, `PATCH` and `POST …/regenerate-code` on `/me/personal-room`, with `requireAuth`. They give the same room whatever company is active.
   - **Deactivated in a company:** no effect on the room.
   - **Account deletion** (not built yet): must tombstone the room first.
3. **Open meetings:** portal and API only, with no dev switch. Tests and the reference app use the API helper (`tests/e2e/lib/api.mjs`). The T1 option is recorded as rejected.
4. **Meeting options on create, like Zoom.** Every create path shows the full options form (`MeetingOptionsForm`, `settings.ts`): who can join, who can share their screen (everyone or hosts only), waiting room, passcode, mute on entry, chat, reactions and the rest.
   - **For later:** always the full form.
   - **Personal room:** its Edit opens the full form.
   - **Instant:** starts at once with the saved defaults. An **Options** button (on the home "New meeting" menu, the portal and `/new?options=1`) opens the form first.
   - The form moves to `features/meeting-setup/` with a new `MeetingSetupDialog`. In create modes it's shown open, not collapsed.
   - The instant API call already accepts `settings` and `passcode` overrides (`api.ts:98-99`, `meetings.ts:223-224`). A browser step proves it: with "Hosts only" sharing, a guest can't share.
5. **Remaining defaults stand:**
   - The personal room starts with the waiting room on and join before host off.
   - Owner, admin and member can create in a company, and everyone can create in their own workspace.
   - Regenerating while the room is live keeps people inside.
   - Vanity links and "instant uses my personal room" are deferred.
   - Scheduled and for-later links don't expire in v1.


Approved by the user on 2026-12-09, as revised (see Answers).

## Built (2026-12-09)

Built as designed and as revised in the Answers, with these differences:

- **Defaults hook in `@dmeet/shared`, not the web app.** `useMeetingDefaults({ personalWorkspace })` replaces `apps/web/.../use-org-defaults.ts`, so React Native gets it too. Limitation: when a company is the active organization, a company guest creating in their personal workspace sees the platform defaults in the form, because the API only reads the active org's defaults. The meeting itself still gets its workspace defaults on the server.
- **Two Valkey writes instead of one.** `publishPolicy(code, policy)` and `publishTombstone(code, tombstone)` (with the 30-day TTL) in `services/api/src/lib/valkey.ts`; `publish(deps, meeting)` in `lib/policy.ts` picks one from `meetingLife()`. The DMeet server reads a legacy `cancelled: true` policy as a tombstone during the change-over.
- **Admission moved to `middleware/src/signaling/admission.ts`** (`admit()`), so its rules have their own unit test (`middleware/test/admission.test.ts`, including "a refused join creates nothing").
- **SDK reconnect test in a new `packages/core/test/reconnect.test.ts`.** When the rejoin is refused for good, `ended.error` is now the refusal (for example `meeting-not-found`) instead of a generic `connection-failed`.
- **Hosts-only sharing is proven by the server's refusal.** The web UI doesn't disable the share button for participants, so `test:web` checks that `startScreenShare()` is refused with `forbidden`. That check runs just before "end for all": run earlier, Priya's call controls went missing afterwards (see Leftovers).
- **Workspace scoping is checked through the API inside `test:portal`** (the member's room in their own workspace, not in the company list, audit log or Insights; 404 for the company admin), not in a separate test.
- **The portal's Meetings page has a "Meeting for later" button** next to the instant buttons, and a meeting for later is edited without a date.
- **Migration** `packages/db/drizzle/0002_personal_room.sql`: the personal-room unique index, `meetings_updated_idx` for the worker's resync, and the personal-workspace backfill (19 accounts locally; a second run changes nothing).

Edge cases left as they are:

- An instant meeting older than 24 hours whose end the worker never stored (for example after a DMeet server crash) still has status `scheduled`, so it counts as ended.
- `revoked` tombstones are not rebuilt by the worker's full resync after a Valkey wipe: the replaced code is then simply unknown (`meeting-not-found`), which is the same answer.

Leftovers:

- After the server refuses a participant's `startScreenShare()`, their call controls disappeared in one `test:web` run. It may be the SDK leaving the publisher in a bad state after a refused screen publish. Worth a bug fix on its own.
- Account deletion isn't built; when it is, it must tombstone the personal room first (plan.md Decisions, 2026-12-09).
