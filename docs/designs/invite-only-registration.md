# Invite-only registration

Status: built

Request: people can register only through an invitation link, and every invitation link expires 2 days (48 hours) after it is sent. Decided already: nobody can register an account or a new company without an invitation; DMeet staff (`platform_admin`) create new companies in the portal by entering the company name and the Super admin's email, and whoever accepts that invitation becomes the Super admin (`organizations.owner_user_id`); admins can resend for a fresh 2 days.

## Research

### Daily

Daily has no end-user accounts. Its accounts are developer teams in the Daily dashboard, and the people in meetings are the customer's users, admitted per room.

**Dashboard team (closest match to "company members")** ([Using the Daily Dashboard](https://docs.daily.co/docs/guides/architecture-and-monitoring/experiment-in-the-dashboard)):
- Roles: Admin (full access, including API key, billing and team management) and Member (rooms, sessions, API logs). The person who creates the team starts as Admin; a team can have several Admins. The Account page may say "Owner" for Admin.
- Invite: Settings > Add member > copy the invite link. It is **one shared link, not a per-person invite**: anyone who opens it joins. Everyone who joins by link becomes a Member; an Admin then changes the role.
- Lifetime: the link **expires 24 hours after it is created**; open the modal again for a new one.
- Revoke before expiry: not found in the docs. Expired-link page: not found.
- Admins can change roles and remove members, but not their own role or themselves. Members can "Leave team".
- Who creates the team: the developer who signs up on daily.co (self sign-up). A reseller or partner console that creates customer teams: not found.

**Meeting guests (no account)** ([Controlling who joins a meeting](https://docs.daily.co/docs/controlling-who-joins-a-meeting), [Meeting tokens guide](https://docs.daily.co/docs/guides/privacy-and-security/meeting-tokens), [POST /meeting-tokens](https://docs.daily.co/reference/rest-api/meeting-tokens/create-meeting-token)):
- A room is `public` or `private`. A private room is joined with a meeting token, or by knocking when `enable_knocking` is on.
- Tokens are created server-side (`POST /v1/meeting-tokens`, `properties.room_name`, `is_owner`, `nbf`, `exp`) or self-signed ([Self-signing tokens](https://docs.daily.co/docs/guides/privacy-and-security/self-signing-tokens)). Without `room_name` a token works for every room in the domain.
- Join errors ([Error events](https://docs.daily.co/reference/daily-js/events/error-events)): `not-allowed` (private room without a valid token), `nbf-token` (not valid yet), `exp-token` (expired).

**Scaling:** the invite link is a dashboard feature; nothing published on how it is stored. Not found.

### Zoom

**Adding people to a company account** ([Managing users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061789), [Adding existing users to a paid account](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063202)):
- Who: account owner or admins (only the owner changes admin roles).
- Users > Add Users, several emails separated by commas. The email must exist and accept external mail.
- New Zoom users get an **activation email**; people who already have a Zoom account with that email get an **invitation to join the account**. The accept link is "Activate your Zoom Account". A user with a paid account chooses refund or credit transfer; they can't join while they have unpaid invoices.
- Invited people sit on a **Pending** tab. **Pending invitations expire after 30 days** and are removed from the list.
- **Resend** on the Pending tab; each resend resets the timer to another 30 days.
- **Delete** a pending user before they accept to cancel.
- Email must match: the invitation goes to one email and belongs to that Zoom user; accepting with a different email is not described (not found).
- Expired or already-used link page: not found in official docs. Community reports say the admin resends ([community thread](https://community.zoom.com/t5/Team-Chat/I-purchased-zoom-license-for-colleague-They-didn-t-access-their/m-p/77090), not official).
- Bulk: CSV import or SSO ([Batch importing users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068315)).

**Who creates the organisation:**
- Normally self-serve: anyone signs up on zoom.com and becomes owner of their own account (from general knowledge, not checked).
- **Partner provisioning:** the master (primary) account API, for approved partners only, creates sub-accounts: `POST /accounts` with the owner's email; the new sub-account owner gets a confirmation email. Needs Pro or higher with the master account option enabled, scope `account:master` / `account:write:sub_account:master` ([Primary (master) account APIs](https://developers.zoom.us/docs/api/ma/), [forum: master API access](https://devforum.zoom.us/t/zoom-master-api/23959)).

**Domain-based joining:** "Associated domains" (Business and up, off by default) can require new sign-ups with the company domain to join the company account or use another email. Details already in [employee-accounts-and-roles.md](employee-accounts-and-roles.md) ([Getting started with associated domains](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066259)). This is a self-sign-up path; in an invite-only model it has no equivalent.

**Meeting guests:** people join Zoom meetings without an account, subject to the host's settings (from general knowledge, not checked).

**Video SDK** ([Authorize](https://developers.zoom.us/docs/video-sdk/auth/)): no end-user accounts. The customer's server signs a JWT (HMAC SHA256, Video SDK secret) with `tpc` (session name, under 200 chars), `role_type` (1 host, 0 participant), optional `user_key`; `exp` must be at least 1800 s and at most **48 hours** after `iat`. A short-lived signed credential per join, no stored invitation.

### Google Meet (Google Workspace)

**Who creates the organisation:**
- Self-serve: a person signs up for Workspace and verifies the domain; they become the first super admin (see [employee-accounts-and-roles.md](employee-accounts-and-roles.md), [Verify your domain](https://knowledge.workspace.google.com/admin/domains/verify-your-domain-to-unlock-features-for-business-email-accounts)).
- **Reseller provisioning** (closest to "DMeet staff create the company"): the reseller creates the customer with the Reseller API (`customerType` `domain` or `team`), then creates the first user with the Directory API and promotes them to super admin, with a generated temporary password or one the customer sets. The customer must sign in and accept the terms themselves; the reseller may not accept on their behalf ([Order a new customer account](https://developers.google.com/workspace/admin/reseller/v1/how-tos/manage_customers), [Provision a customer codelab](https://developers.google.com/admin-sdk/reseller/v1/codelab/end-to-end)). In the Partner Sales Console: Customers > Create customer, organisation name and domain ([Add a customer](https://support.google.com/channelservices/answer/9548627)).

**Adding employees** ([Add an account for a new user](https://knowledge.workspace.google.com/admin/users/add-an-account-for-a-new-user), [Options for adding users](https://knowledge.workspace.google.com/admin/users/options-for-adding-users)):
- Admins create users in the Admin console (Directory > Users > Add new user), by CSV, or by sync. Employees don't self-register into the company.
- No invitation link: the admin sets or generates a temporary password; "change password at next sign-in" is on by default. A secondary email can receive the account details. CSV-created users get no welcome email.
- Existing personal Google accounts using the company domain ("unmanaged"): the admin sends a **transfer request** ([Transfer tool](https://knowledge.workspace.google.com/admin/users/use-the-transfer-tool-to-migrate-unmanaged-users)). Resend and Cancel are offered; each resend increases a "Requests sent" count; cancel returns the user to "Not yet invited". The user can't decline, only ignore; if they ignore it they must rename their personal account. Expiry of transfer requests: not found.

**Meeting guests** ([Join a meeting](https://support.google.com/meet/answer/9303069), [Tips to set up business meetings](https://knowledge.workspace.google.com/kb/how-to-allow-users-to-join-meetings-without-having-to-knock-000005883)):
- A guest opens the link or enters the code, types a name and clicks Ask to join; someone in the meeting admits them. Hosts on Workspace can set the meeting to open so nobody knocks.
- Guests without a Google account can join meetings hosted by Workspace accounts; hosts on free personal accounts require guests to sign in ([community answer](https://support.google.com/meet/thread/224107623/can-people-without-google-accounts-join-my-personal-account-meeting?hl=en), not official). The Android app requires sign-in; guests use a browser.

### Zoom and Teams: company name

Added 2026-12-09, at the user's request: who types the company or organisation name, and do invited people ever see that field?

- **Microsoft 365 / Teams:** the person who signs up for a business plan enters "your name, business phone number, business size, **company name**, and location". That person "automatically becomes the technical administrator of the organization". Microsoft shows the company name in the admin center and uses it in internal SharePoint URLs. For Business Basic, the page says to contact support to change the business name ([Sign up for Microsoft 365 Business Basic](https://learn.microsoft.com/microsoft-365/admin/setup/signup-business-basic)). Everyone after that is added by an admin (Users > Active users > Add a user, or Add multiple users by CSV). They get a work account in the existing tenant and never enter an organisation name ([Add users and assign licenses](https://learn.microsoft.com/en-us/office365/admin/add-users/add-users)). Teams guests redeem an invitation into the host's tenant and enter no organisation name either (general knowledge, not checked).
- **Zoom:**
  - The basic sign-up asks for an email, a name and a password, not a company name (general knowledge, not checked).
  - An owner or admin changes the account's name later under Account Management > Account Profile. That comes from user reports, not official docs: [Zoom Developer Forum: change the account name](https://devforum.zoom.us/t/how-to-change-the-account-name/121891) and [Zoom Community: change company setting](https://community.zoom.com/phone-4/change-company-setting-in-zoom-profile-55713).
  - Invited users get an activation email, "Activate your Zoom Account", and set only their own name and password ([Managing users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061789)).
- **Both:** the company name is entered once, by whoever founds the organisation (the tenant owner or account owner). Ordinary invitees never see that field. Changing it later is an owner or admin setting, or a support request.

### Comparison

| | Daily | Zoom | Google Meet / Workspace |
|---|---|---|---|
| Who creates the organisation | Developer, self sign-up | Self sign-up; approved partners via master account API | Self sign-up with domain proof; resellers via Reseller API + Directory API |
| First admin | Team creator | Account creator; sub-account owner by email | Whoever verifies the domain; reseller creates and promotes the first user |
| How employees join | One shared link per team | Per-email invitation from owner or admin | Admin creates the account (no link); transfer request for existing personal accounts |
| Link lifetime | 24 hours | 30 days | No link; transfer request expiry not found |
| Resend | Make a new link | Resend, resets to 30 days | Resend transfer request |
| Revoke | Not found | Delete pending user | Cancel transfer request |
| Invited email must match | No (shared link) | Invitation tied to one email | Account created for the email |
| Role on accept | Always Member, change after | Set when adding | Set by admin |
| Expired or used link page | Not found | Not found (removed from Pending) | n/a |
| Domain self-join | No | Associated domains, off by default, Business+ | No (admin-created users) |
| Meeting guests without account | Yes, by room privacy and tokens | Yes (not checked) | Yes, ask to join; admitted by someone in the meeting |
| Short-lived join credential | Meeting token `exp` | Video SDK JWT, 30 min to 48 h | n/a |

### What DMeet has today

- **Sign-up is open.** `POST /auth/register` in [services/api/src/routes/auth.ts](../../services/api/src/routes/auth.ts) always creates a personal workspace (`ensurePersonalWorkspace`), creates a company from `companyName` (`createCompany` in `services/api/src/lib/company.ts`), or joins via `inviteToken`. An invitation already requires a matching email, a `pending` status and `expiresAt` in the future, and marks the email verified.
- **Invitations** in [services/api/src/routes/members.ts](../../services/api/src/routes/members.ts): `POST /orgs/:orgId/invitations` (needs `members.manage`, escalation rule, revokes earlier pending ones for the same email, so a second invite is already a resend), `GET` (pending list), `DELETE` (revoke), public `GET /invitations/:token` (preview with `status`, including `expired`), `POST /invitations/:token/accept` (signed in, email must match). Tokens are 32 random bytes stored as SHA-256. Lifetime: `invitationTtlDays: 7` in [services/api/src/config.ts](../../services/api/src/config.ts) line 68. The email is only queued and logged (no provider; [feature-gaps.md](../feature-gaps.md) line 64).
- **"Ask to join"** in [services/api/src/routes/join-requests.ts](../../services/api/src/routes/join-requests.ts) (`org_domains`, `org_join_requests`, admin UI `apps/web/src/features/portal/admin/JoinRequests.tsx`): assumes a self-registered user with a work email. Listed in [features.md](../features.md) line 143.
- **Web:** `apps/web/src/features/auth/RegisterPage.tsx` (company name field, invite token), `apps/web/src/features/auth/InvitePage.tsx`.
- **Platform admin:** `platform_admin` in `packages/contracts/src/roles.ts` (permission `platform.view`), granted by `services/api/src/scripts/grant-admin.ts`. `apps/web/src/features/portal/admin/PlatformPage.tsx` lists companies and sessions; **there is no "create company" for staff**, and invitations have no `org_id`-less or owner-seat form.
- Plans: [docs/backend/plan.md](../backend/plan.md) §7.1 (self-registration, Google/Microsoft sign-in) and §7.2 (company sign-up, invitation valid 7 days) describe open sign-up; decision D3 ("a personal workspace on sign-up") is in the same file. These conflict with the new decision and need updating.
- Meeting guests: join by meeting code with a join ticket, no account needed (features.md). Not affected by registration, as long as join tickets for guests don't require a user.

### Must have / nice to have

- **Must have**
  - Registration only through a valid invitation token: `/auth/register` without one is refused on the server, and the sign-up page without a token tells people they need an invitation. (Google: employees never self-register; Zoom: per-email invitations.)
  - Invitation tied to one email; the account must use that email (DMeet and Zoom already do this).
  - Fixed lifetime of 48 hours from sending (user decision; Daily uses 24 h, Zoom 30 days; the Zoom Video SDK caps join JWTs at 48 h).
  - Resend gives a fresh 48 hours and invalidates the old link (Zoom resets the timer on resend; DMeet already revokes the previous pending one).
  - Revoke a pending invitation (Zoom Delete, Google Cancel; DMeet has it).
  - A clear page for expired, revoked or already-used links, saying to ask the admin for a new one (none of the three documents this; users expect it).
  - Staff-created companies: a platform admin enters the company name and the Super admin's email; the company exists before anyone accepts, and the accepter takes the owner seat (Zoom master account `POST /accounts` with an owner email; Google reseller creates the customer, then the first super admin, who accepts terms themselves).
  - Pending list shows who was invited, by whom, and when it expires (Zoom Pending tab).
  - Existing accounts invited to another company accept while signed in, without creating a new account (Zoom "accept the account invitation"; DMeet has `/invitations/:token/accept`).
  - Meeting guests keep joining without an account (all three).
  - Audit entries for company created by staff, invitation sent, resent, revoked, accepted.
- **Nice to have**
  - Resend count on the pending list (Google transfer tool).
  - Staff can resend or replace the Super admin invitation if nobody accepted (Zoom partners, Google resellers, from general knowledge, not checked).
  - Bulk invitations by CSV (Zoom, Google).
- **Leave out**
  - A shared, reusable team link (Daily): anyone holding it could register, which defeats invite-only.
  - Domain self-join and "Ask to join" for people without an account (Zoom associated domains): there are no self-registered users any more. Whether existing members of other companies can still "Ask to join" is a decision for the user (see questions).
  - Admin-set temporary passwords (Google): DMeet already lets the invitee set their own password from the link, and there is no email provider yet to send credentials safely.
  - Partner hierarchy with sub-accounts of sub-accounts (Zoom master accounts): DMeet staff are the only provisioners.

### Sources

- [Daily: Using the Daily Dashboard](https://docs.daily.co/docs/guides/architecture-and-monitoring/experiment-in-the-dashboard)
- [Daily: Controlling who joins a meeting](https://docs.daily.co/docs/controlling-who-joins-a-meeting)
- [Daily: Working with meeting tokens](https://docs.daily.co/docs/guides/privacy-and-security/meeting-tokens)
- [Daily: POST /meeting-tokens](https://docs.daily.co/reference/rest-api/meeting-tokens/create-meeting-token)
- [Daily: Self-signing meeting tokens](https://docs.daily.co/docs/guides/privacy-and-security/self-signing-tokens)
- [Daily: Error events](https://docs.daily.co/reference/daily-js/events/error-events)
- [Zoom: Managing users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061789)
- [Zoom: Adding existing users to a paid account](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063202)
- [Zoom: Batch importing users](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068315)
- [Zoom: Getting started with associated domains](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066259)
- [Zoom: Primary (master) account APIs](https://developers.zoom.us/docs/api/ma/)
- [Zoom Developer Forum: Zoom Master API](https://devforum.zoom.us/t/zoom-master-api/23959)
- [Zoom Community: expired license invitation](https://community.zoom.com/t5/Team-Chat/I-purchased-zoom-license-for-colleague-They-didn-t-access-their/m-p/77090)
- [Zoom Video SDK: Authorize](https://developers.zoom.us/docs/video-sdk/auth/)
- [Google: Order a new customer account (Reseller API)](https://developers.google.com/workspace/admin/reseller/v1/how-tos/manage_customers)
- [Google: Provision a customer codelab](https://developers.google.com/admin-sdk/reseller/v1/codelab/end-to-end)
- [Google Channel Services: Add a customer](https://support.google.com/channelservices/answer/9548627)
- [Google Workspace: Add an account for a new user](https://knowledge.workspace.google.com/admin/users/add-an-account-for-a-new-user)
- [Google Workspace: Options for adding users](https://knowledge.workspace.google.com/admin/users/options-for-adding-users)
- [Google Workspace: Transfer tool for unmanaged users](https://knowledge.workspace.google.com/admin/users/use-the-transfer-tool-to-migrate-unmanaged-users)
- [Google Workspace: Verify your domain](https://knowledge.workspace.google.com/admin/domains/verify-your-domain-to-unlock-features-for-business-email-accounts)
- [Google Meet: Join a meeting](https://support.google.com/meet/answer/9303069)
- [Google Workspace: Tips to set up business meetings](https://knowledge.workspace.google.com/kb/how-to-allow-users-to-join-meetings-without-having-to-knock-000005883)
- [Google Meet Community: guests without Google accounts](https://support.google.com/meet/thread/224107623/can-people-without-google-accounts-join-my-personal-account-meeting?hl=en)
- [Microsoft 365: Sign up for Business Basic](https://learn.microsoft.com/microsoft-365/admin/setup/signup-business-basic)
- [Microsoft 365: Add users and assign licenses](https://learn.microsoft.com/en-us/office365/admin/add-users/add-users)
- [Zoom Developer Forum: How to change the account name](https://devforum.zoom.us/t/how-to-change-the-account-name/121891)
- [Zoom Community: Change company setting in Zoom profile](https://community.zoom.com/phone-4/change-company-setting-in-zoom-profile-55713)

## Design

### Summary

Accounts are created only from a valid invitation token, and the API enforces this: `POST /auth/register` refuses a request without one (`invitation-required`), and `POST /orgs` is removed. DMeet staff create a company from the Platform page with a name and the Super admin's email. The company exists at once with no owner, and the API makes one **owner invitation** (`org_invitations.grants_owner = true`). Whoever accepts it takes `organizations.owner_user_id` and the Admin role, and confirms or edits the company name while accepting. Ordinary invitees never see a company field. Every invitation lasts exactly 48 hours. "Resend" makes a new token and kills the old one. Guests still join meetings without an account; the join-ticket path doesn't change. The first staff account on a fresh install comes from a new CLI script, `create-account --staff`.

### Where it lives

- **Account and company data (REST, DMeet API, PostgreSQL)**: all of it. There is no change to the protocol, the DMeet server, StreamHub, the SDK (`@dmeet/core`, `@dmeet/react`) or the worker. The worker's existing invitation retention keeps running (`services/worker/src/retention.ts:12,43`).
- **Packages that change:**

| Package | Change |
|---|---|
| `packages/contracts` | `registerSchema` (`companyName` is only allowed with an owner invitation), `acceptInvitationSchema`, `createCompanySchema`, `ownerInvitationSchema`, `RegistrationOptionsDto`, a new error code `invitation-required`, new fields on `InvitationPreviewDto`, `InvitationDto` and `PlatformOrgDto`, and a `platform.manage` permission |
| `packages/db` | the next migration, `0004_invite_only` (the legacy-column drop that `schema.ts:149,176` calls "0004" takes the number after it): two `org_invitations` columns, a partial unique index, and a clamp on existing pending invitations |
| `services/api` | `config.ts` (`invitationTtlHours: 48`, `REGISTRATION_MODE`). `routes/auth.ts` (the gate, the owner claim). Invitation routes split out of `routes/members.ts` (374 lines today) into `routes/invitations.ts`, with a new resend route. Platform routes moved from `routes/orgs.ts:107-146` into `routes/platform.ts`. `lib/company.ts` (an ownerless create). `scripts/create-account.ts`. `POST /orgs` (`orgs.ts:39-52`) removed |
| `packages/api-client` | `registrationOptions`, `createCompany`, `sendOwnerInvitation`, `revokeOwnerInvitation`, `resendInvitation`, `acceptInvitation(token, body)`. Remove `createOrg` (`index.ts:137-139`) |
| `packages/shared` | hooks `useRegistrationOptions`, `useCreateCompany`, `useSendOwnerInvitation`, `useRevokeOwnerInvitation`, `useResendInvitation`, and `queryKeys.registrationOptions`. Remove `useCreateOrg` (`packages/shared/src/data/queries.ts:89`) |
| `apps/web` | `RegisterPage`, `InvitePage`, `LoginPage` (footer link), `PlatformPage` (+ `NewCompanyDialog`, `OwnerInviteDialog`), `PeoplePage` invitation rows (expiry and Resend), and `CompanyPage` (replace `CreateCompany`) |
| `packages/i18n` | new keys in en and ar, plus `errors.invitation-required` in `KNOWN` |
| `tests/e2e` | `lib/api.mjs` (`ensureAccount` through the CLI), `portal.test.mjs` |

- **Rules kept:**
  - Logic lives in shared hooks, and only the UI lives in the web app.
  - The DMeet server never touches the database (and isn't touched here).
  - Apps never talk to StreamHub.

### Interfaces (protocol / REST / DB / SDK)

**Protocol / SDK:** none. Guests keep `POST /meetings/by-code/:code/join-ticket` with no token (`tests/e2e/lib/api.mjs:52-54`), which needs no account.

**Contracts** (`packages/contracts/src/api.ts`)

- `API_ERROR_CODES` (`api.ts:10-34`) gains `'invitation-required'` (403): an account can only be made from an invitation link.
- `registerSchema` (`api.ts:46-54`):
  - `inviteToken: z.string().min(20).max(200).optional()`. It stays optional in the schema, because whether it is required depends on `REGISTRATION_MODE`, which the route checks.
  - `companyName: z.string().trim().min(2).max(80).optional()`, with a new meaning: accepted **only** with an owner invitation, as the confirmed or edited company name. With anything else it is `invalid-request`. The open "also creates a company" meaning is gone.
- `acceptInvitationSchema = z.object({ companyName: z.string().trim().min(2).max(80).optional() })`: the body of `POST /invitations/:token/accept`. It has no body today, and old clients that send none keep working.
- `createCompanySchema = z.object({ name: z.string().trim().min(2).max(80), ownerEmail: email })`.
- `ownerInvitationSchema = z.object({ email })`: resend or change the Super admin invitation.
- `RegistrationOptionsDto { registration: 'invite' | 'open' }`.
- `InvitationDto` (`api.ts:377-387`) gains `grantsOwner: boolean`. The list may now include recently expired rows (status `'expired'`, computed as in `members.ts:57-60`).
- `InvitationPreviewDto` (`api.ts:389-395`) gains:
  - `grantsOwner: boolean`;
  - `expiresAt: string`;
  - `status`, which already distinguishes `pending | accepted | revoked | expired`, so the page can explain each case.
- `PlatformOrgDto` (`api.ts:642-649`) gains:
  - `ownerless: boolean`;
  - `ownerName: string | null`;
  - `ownerInvitation: { email: string; status: 'pending' | 'expired'; expiresAt: string; createdAt: string; invitedByName: string | null } | null`, the newest owner invitation not accepted or revoked;
  - `claimable: boolean`, meaning a company with no owner and zero members, so staff may resend.
- `PlatformCompanyCreatedDto = { org: PlatformOrgDto; link: string | null }`. `link` is null on an idempotent replay, because the token is stored only as a hash; the UI then offers "Send a new link".
- `roles.ts`:
  - `PERMISSIONS` gains `'platform.manage'` ("DMeet staff: create companies and send their Super admin invitation").
  - `CompanyPermission` becomes `Exclude<Permission, 'platform.view' | 'platform.manage'>`, and `COMPANY_PERMISSIONS` filters both (`roles.ts:44-45`).
  - `permissionsFor` adds both for `platform_admin` (`roles.ts:112`).
  - Keeping "manage" apart from "view" lets a read-only staff role come later without touching routes.

**REST** (`/api/v1`)

| Method and path | Who | Body / reply | Errors |
|---|---|---|---|
| `GET /auth/options` **new** | public, 60/min/IP | `RegistrationOptionsDto` | none |
| `POST /auth/register` (changed) | public, 10/min/IP (`auth.ts:15`) | `registerSchema` → 201 `AuthResponse` | `invitation-required` (invite mode, no token); `not-found` (unknown, revoked, accepted or expired token); `forbidden` (email doesn't match); `invalid-request` (`companyName` without an owner invitation); `conflict` (the account exists: sign in and accept; or the owner seat was taken meanwhile) |
| `POST /invitations/:token/accept` (changed) | signed in, new `perUserLimit(10,'1 minute')` | `acceptInvitationSchema` → `AuthResponse` | as above |
| `GET /invitations/:token` (changed) | public, **new** limit 30/min/IP (none today, `members.ts:312`) | `InvitationPreviewDto` | `not-found` |
| `POST /orgs/:orgId/invitations` (changed) | `members.manage` (as today), **new** `perUserLimit(60,'1 minute')` | as today, but `expiresAt = now + 48 h` (was `config.invitationTtlDays`, `members.ts:264`); `grantsOwner` is always false | as today |
| `GET /orgs/:orgId/invitations` (changed) | `members.manage` | rows with `status = 'pending'`, including expired ones whose `expires_at` is within the last 7 days, newest first, so admins see what lapsed and resend it. A 48 h life plus a 7-day window keeps the list short; cursor paging comes with bulk (CSV) invites | |
| `POST /orgs/:orgId/invitations/:id/resend` **new** | `members.manage`, same limit as invite | One transaction:<ul><li>load the row with `org_id = auth.orgId` and `grants_owner = false`, or `not-found`;</li><li>re-check `assertCanGrant` for its role (`members.ts:81-91`), and that the email isn't now an active member;</li><li>set it to `revoked`, and insert a new row with the same email and role, `invited_by_member_id = auth.member.id` and 48 h.</li></ul>Then queue the email, audit `invitation.resent` `{ email, previousId }` and return `InvitationDto` with `link` | `not-found`, `conflict` (already a member), `forbidden` (escalation) |
| `DELETE /orgs/:orgId/invitations/:id` | as today | also refuses `grants_owner` rows (`not-found`) | |
| `POST /orgs` **removed** | | Only staff make companies | 404 |
| `POST /platform/companies` **new** | `platform.manage`, `perUserLimit(30,'1 hour')`, `Idempotency-Key` (`lib/idempotency.ts`) | `createCompanySchema` → 201 `PlatformCompanyCreatedDto`. One transaction inserts:<ul><li>the `organizations` row (`type 'company'`, `owner_user_id` null, `created_by_user_id` the staff member);</li><li>the two built-in roles;</li><li>the owner invitation (`grants_owner` true, `invited_by_user_id` the staff member, `role_id` the Admin role, 48 h).</li></ul>Then it queues the `owner-invitation` email and audits `org.created_by_staff` `{ name, ownerEmail }` in the new company's log | `invalid-request` |
| `POST /platform/companies/:orgId/owner-invitation` **new** | `platform.manage`, `perUserLimit(30,'1 hour')` | `ownerInvitationSchema` → 201 `{ invitation: InvitationDto; link: string }`. One transaction:<ul><li>`select … for update` the company;</li><li>require `type = 'company'`, `owner_user_id is null` and **zero `org_members` rows**; otherwise `conflict` ("This company already has people. Use set-company-owner");</li><li>revoke its pending owner invitation, and insert a new one (the email may change).</li></ul>Audit `owner_invitation.sent` `{ email, previousEmail }` | `not-found`, `conflict` |
| `DELETE /platform/companies/:orgId/owner-invitation` **new** | `platform.manage` | revokes the pending owner invitation of a claimable company; audit `owner_invitation.revoked` | `not-found` |
| `GET /platform/orgs` (changed) | `platform.view` (as today, `orgs.ts:109-111`) | adds the new `PlatformOrgDto` fields with **one** extra batched query (`org_id in (ids) and grants_owner and status = 'pending'`, joined to the inviter's name) and owner names from `users`, batched like the member counts in `orgs.ts:128-145` | |

**How register works** (`routes/auth.ts:19-58`):

- The rules go into a pure function, `registrationDecision()` in `services/api/src/lib/registration.ts`. It takes `{ mode, invitation, email, companyName, now }` and returns `{ ok: true } | { code }`; the unit tests call it directly.
- After it passes, one transaction runs:
  1. Insert the user (`email_verified_at = now`, as `auth.ts:34` does for invitations) and the password account.
  2. Call `ensurePersonalWorkspace` (kept, because the personal room lives there: `docs/designs/personal-room-and-meeting-creation.md:265`).
  3. Call `joinWithInvitation(tx, invitation, userId, { companyName })`.
  4. Set `last_active_org_id` to the invitation's company.
- With **no** invitation (allowed only in `open` mode), the person gets the personal workspace and nothing else.
- The `createCompany` branch (`auth.ts:41,45-46`) is deleted.

**How `joinWithInvitation` works** (`members.ts:358-374`, moved to `lib/invitations.ts`):

1. **Claim the invitation first:** `update org_invitations set status = 'accepted', accepted_at = now(), accepted_by_user_id = $user where id = $id and status = 'pending' and expires_at > now() returning id`. No row means `not-found`. Two tabs, or a revoke or resend racing an accept, now end with exactly one winner. Today the final update is unconditional (`members.ts:373`).
2. **If `grants_owner`:**
   - `update organizations set owner_user_id = $user, name = coalesce($companyName, name), updated_at = now() where id = $org and owner_user_id is null returning id`. No row means `conflict`.
   - The member row gets the built-in Admin role, with legacy role `'owner'` as in `company.ts:27`.
   - Audit `org.owner_claimed` `{ nameChanged }`.
   - The slug is not recomputed on a rename (it is unique and never shown).
3. **Otherwise:** as today. `companyName` with a member invitation has already been refused by `registrationDecision`.

**DB** (`packages/db/src/schema.ts:168-194`)

| Change | Why |
|---|---|
| `org_invitations.grants_owner boolean not null default false` | marks the Super admin invitation |
| `org_invitations.invited_by_user_id uuid null` | Staff are not members of the company, so `invited_by_member_id` can't name them. The preview's `inviterName` reads either column |
| `create unique index org_invitations_owner_pending_uq on org_invitations (org_id) where status = 'pending' and grants_owner` | One live owner invitation per company. When two staff members resend at once, one gets a unique violation, which becomes `conflict` (`pgCode` / `UNIQUE_VIOLATION`, as in `join-requests.ts:94-96`). It also serves the Platform page's batched lookup |
| `update org_invitations set expires_at = least(expires_at, now() + interval '48 hours') where status = 'pending'` (hand-added to the generated SQL) | No existing 7-day link outlives the new rule, and none dies the moment we deploy |

There are no new tables. The `token_hash` unique index serves token look-ups, and `org_invitations_pending_uq (org_id, email)` serves the list and the revoke-on-reinvite.

**Config** (`services/api/src/config.ts`):

- `invitationTtlDays: 7` (`config.ts:68`) becomes `invitationTtlHours: 48`. It is a constant: the user fixed it, so there's no environment variable.
- `REGISTRATION_MODE: z.enum(['invite', 'open']).default('invite')` becomes `config.registrationMode`:
  - `open` only lets `POST /auth/register` without a token make an account with a personal workspace. Companies are still made only by staff, and `companyName` is still for owner invitations only.
  - The API logs a `warn` at startup when it is `open`.
  - It goes into `deploy/install.sh` (written commented out) and `docs/start-locally.md`.

**CLI** `services/api/src/scripts/create-account.ts`, run with `npm run create-account -w @dmeet/api -- <email> --name "<display name>" [--staff]`:

- The password comes from `DMEET_ACCOUNT_PASSWORD`, or from one line on stdin when that isn't set. It never comes from argv (shell history, `ps`). It must be at least 8 characters, as in `registerSchema`.
- One transaction creates:
  - the user, with `email_verified_at = now`, and `platform_role = 'platform_admin'` with `--staff`;
  - the password account (argon2, `lib/crypto.ts:14`);
  - the personal workspace (`ensurePersonalWorkspace`).
- Audit `user.created_by_cli` (actor `system`), plus `platform_admin.granted` with `--staff`.
- An email that already exists is refused, with a pointer to `grant-admin`.
- `grant-admin.ts:22`'s "Register it first." becomes "Create it with create-account first."
- **Why a CLI and not a first-run web page:** a public "no users yet, become the admin" page on a fresh VM goes to whoever reaches it first. Someone with shell access to the server is already trusted, as for `set-company-owner`.

### Permissions and security

- **Who may do what (checked in the API):**

| Action | Who |
|---|---|
| Make an account | the holder of a pending, unexpired invitation token whose email matches, checked again inside the transaction |
| Create a company, send or revoke a Super admin invitation | `platform.manage` (staff only) |
| Invite, resend or revoke a member invitation | `members.manage` in the active company, with the escalation rule applied again on resend |
| Rename the company | the owner-invitation accept (once), then the Company page with `org.settings` (`orgs.ts:61-75`, `CompanyPage.tsx:44-46`) |

- **No company takeover from the web.** A staff session can send a Super admin invitation only for a company with **zero members**. Once anyone has joined, only the CLI `set-company-owner` changes the seat, a limit that script keeps on purpose (`scripts/set-company-owner.ts:1-6`). A stolen staff session can therefore make empty companies, but can't take over a real one.
- **Token secrecy.** Tokens are 32 random bytes, stored as SHA-256 (`members.ts:249`). The link is shown once, in the create or resend reply. Staff and admins never read an old link back; they resend.
- **Input limits:** names 2–80, emails 254 (`api.ts:42`), tokens 20–200, `displayName` 60.
- **Rate limits:**

| Call | Limit |
|---|---|
| register and login | 10/min/IP |
| invitation preview | 30/min/IP (new) |
| accept | 10/min/user |
| invite and resend | 60/min/user |
| staff create and resend | 30/h/user |

  Today `@fastify/rate-limit` counts in memory (`app.ts:41-45`). Pass `redis: deps.valkey.redis, skipOnError: true` so the limits hold across several API instances and don't block sign-in when Valkey is down. It's one line, included in this build.
- **What a malicious client might try:**

| Attempt | Result |
|---|---|
| Register without a token | `invitation-required` |
| Use someone else's token | `forbidden` (the email must match) |
| Send `companyName` with a member invitation to rename a company | `invalid-request` |
| Replay an accepted token | `not-found` (the conditional claim) |
| Brute-force tokens | 256-bit tokens plus the per-IP limit |
| Call `POST /orgs` | 404 |
| Find out which emails have accounts through "account exists" | `conflict` now needs a valid token for that email first |

- **Privacy and retention:**
  - An invitation stores the email, inviter, role, token hash and times. It is deleted 90 days after `expires_at` (the existing job, see `docs/plan.md` Data retention).
  - Audit rows that name the owner email are kept as long as the company exists (the existing rule).
  - An unclaimed staff-created company stays as an empty row until someone deletes it; deletion is open question 5.

### Scaling (table: 2 / 50 / 500 people, multi-instance)

This is REST onboarding only. There is no live-meeting fan-out, no StreamHub load (handles, renegotiations, bandwidth) and nothing per packet, frame or stats tick.

| | 2-person company | 50-person company | 500-person company | Several API instances |
|---|---|---|---|---|
| Invitations sent | 1–2 | ~50 over days | ~500. At 60/min one admin needs about 9 minutes (CSV bulk invites deferred) | stateless; per-user limits shared through Valkey |
| DB work per invite | 1 transaction (revoke + insert) + 1 audit insert | same | ~500 × that, under 1 write/s: trivial | none extra |
| Register or accept | 1 transaction of ~6 statements + argon2 (~19 MiB, tens of ms of CPU) | same per person | 500 spread over days; argon2 is the cost, already limited per IP | any instance; conditional updates settle races |
| Hot rows | none | none | `organizations` is locked only by the one owner claim and by staff resends | |
| Pending list | a few rows | ≤ ~50 | ≤ ~500 recent rows, served by index `org_invitations_pending_uq (org_id, email)` | |
| Platform list | per page (1–100 companies): 1 extra batched query on the new partial index | | | |
| Fan-out | O(1) per action (one email job) | | | |

A restart loses nothing: there is no in-memory state, and idempotency keys and the email queue live in Valkey.

### Client performance

- **Bundle size:** the register, invite and platform screens are already split by route. The two new Platform dialogs are small and add no dependency.
- **Requests:** `useRegistrationOptions` uses `staleTime: Infinity`, because the mode only changes with a deploy. `/register` and `/login` make one tiny request.
- **Re-renders:** form state stays local, and the Platform table reads the existing paged hook (`usePlatformOrgs`, `queries.ts:158`).
- **React Native:** every new hook lives in `@dmeet/shared` with no DOM, and the SDK is untouched (still ES2020, zero dependencies).
- **Phones:** no CPU, battery or memory concerns.

### Failure modes

| Situation | Behaviour |
|---|---|
| Reconnect partway through, late joiner, host leaves, two hosts race | Not affected: live meetings and the guest join-ticket path don't change |
| The invitation expires while the form is open | Register or accept answers `not-found`. The page refetches the preview and shows the "expired" state ("ask {{inviter}} for a new link") |
| Two tabs accept, or a resend races an accept | The conditional claim (`status = 'pending' and expires_at > now()`) has one winner; the other gets `not-found` |
| Two staff resend the owner invitation | The partial unique index has one winner; the other gets `conflict` |
| Staff resend while the Super admin accepts | Both touch the `organizations` row (the resend with `for update`, the claim with a conditional update). Resend first: the old token is revoked, so the accept gets `not-found`. Claim first: the company now has a member, so the resend gets `conflict` |
| The owner seat is taken meanwhile (support ran `set-company-owner` on an unclaimed company) | `conflict` from the `owner_user_id is null` guard |
| Valkey down | <ul><li>Email queue: a `warn` is logged (as `members.ts:271-273` does today), and the link is still returned to copy.</li><li>Idempotency: `POST /platform/companies` with a key fails (500), and staff retry.</li><li>Rate limiter: `skipOnError` keeps sign-in working.</li></ul> |
| PostgreSQL down | Registration fails (500), as today |
| A cached older web bundle | <ul><li>An old bundle sending `companyName` with no token gets `invitation-required`, shown as the generic message until it reloads.</li><li>Old empty-body accept calls still work.</li><li>Old SDKs are unaffected (no protocol change).</li></ul> |
| Existing data | <ul><li>Open-registered accounts keep signing in, and their workspaces and companies are untouched.</li><li>Pending 7-day links are clamped to 48 h from the deploy.</li><li>Companies that are ownerless today but have members are not claimable from the web: they keep the banner and the CLI path.</li></ul> |

### Options considered (and the recommendation)

1. **Recommended: extend `org_invitations` with `grants_owner`, and make staff-created companies ownerless until claimed.**
   - It reuses the token, preview, register and accept paths that exist (`members.ts:311-351`, `auth.ts:24-28`).
   - It needs one migration (two columns, one index).
   - The rule "only a company with no members can get a web owner invitation" keeps staff power narrow.
   - Small: about 2–3 days with tests. It scales trivially.
2. **Staff create the Super admin's account with a temporary password** (the Google reseller model). There is no email provider to deliver it (`docs/feature-gaps.md:64`), and staff would know a customer's password. Rejected.
3. **A separate "provisioning request" table, with the company created only on accept.** It avoids empty companies, but adds a second invitation kind with its own preview and accept path, and goes against the user's "company created at once". More code for no gain at this scale.

Two smaller choices:
- **`REGISTRATION_MODE` defaults to `invite`**, so self-hosted installs can open account sign-up without a code change.
- **The bootstrap is a CLI, not a first-run page**, for the security reason given under CLI.

### Build plan

The order follows `CLAUDE.md`'s layers. There are no protocol, server or SDK steps.

1. **Contracts:**
   - `packages/contracts/src/api.ts`: the error code, schemas and DTO fields above.
   - `packages/contracts/src/roles.ts`: `platform.manage`.
   - `services/api/test/roles.test.ts`: its cases.
2. **DB:**
   - `packages/db/src/schema.ts`: the two columns and the partial index.
   - `npm run db:generate` makes `packages/db/drizzle/0004_invite_only.sql`. Hand-add the clamp `update` to it, read the SQL, and run `npm run db:migrate`.
   - Update the "dropped in migration 0004" comments (`schema.ts:149,176`) to the next number.
3. **API:**
   1. `services/api/src/config.ts`: `invitationTtlHours`, `REGISTRATION_MODE`, and the startup warning in `index.ts`.
   2. `services/api/src/lib/registration.ts`: `registrationDecision()`.
   3. `services/api/src/lib/invitations.ts`: `invitationStatus`, `invitationDto`, `canStaffInviteOwner`, `createInvitation(tx, …)` (used by invite, resend, staff create and staff resend) and `joinWithInvitation` (conditional claim, owner branch).
   4. `services/api/src/lib/company.ts`: `createCompany(tx, { name, createdByUserId, ownerUserId: string | null })`, with no member row when the owner is null.
   5. `services/api/src/routes/auth.ts`: `GET /auth/options` and the register gate.
   6. `services/api/src/routes/invitations.ts` (moved out of `members.ts`): invite (48 h, limit), list (recent expired rows), resend, revoke, preview (limit), accept (body).
   7. `services/api/src/routes/platform.ts`: moved `/platform/orgs`, plus `POST /platform/companies` and `POST|DELETE /platform/companies/:orgId/owner-invitation`.
   8. `services/api/src/routes/orgs.ts`: delete `POST /orgs`.
   9. `services/api/src/app.ts`: register the routes, and the rate-limit Valkey store.
   10. `services/api/src/scripts/create-account.ts`, plus the `create-account` script in `services/api/package.json`. Fix the message in `grant-admin.ts`.
   11. `services/worker`: the email consumer must accept the `owner-invitation` template (logged only).
4. **api-client** (`packages/api-client/src/index.ts`):
   - add `registrationOptions()`, `createCompany(body, { idempotencyKey })`, `sendOwnerInvitation(orgId, body)`, `revokeOwnerInvitation(orgId)`, `resendInvitation(orgId, id)`, and `acceptInvitation(token, body = {})`;
   - remove `createOrg`.
5. **Shared:**
   - `packages/shared/src/data/queries.ts` / `company-queries.ts`: the hooks under Where it lives, and `queryKeys.registrationOptions`.
   - Mutations invalidate `platformOrgs` or `invitations(orgId)`.
   - Remove `useCreateOrg`.
6. **Web** (DMeet's own design: `AuthLayout`, `Card`, `Badge`, `Dialog`, `TextField`, `Button`, `IconButton` from `components/ui`; Lagoon primary and Coral accent; `animate-enter`; logical spacing for RTL):
   - **`features/auth/RegisterPage.tsx`:**
     - **No token, invite mode:**
       - No form. An `AuthLayout` card, `data-testid="register-invite-only"`.
       - A Lagoon `bg-primary-soft` icon tile (lucide `MailCheck`), title `auth.inviteOnly.title`, and text saying accounts start from an invitation link sent by a company admin.
       - A primary button "Join a meeting with a code" to `/` (where `JoinByCodeForm` is), and an outline "Sign in".
     - **Member invitation:**
       - Name, email (read-only) and password. **No company field**: delete the `register-company` field (`RegisterPage.tsx:128-138`).
       - Delete the `offerJoin` step and the `JoinCompanyCard` import (`:7,27-28,50-56,65-76`).
     - **Owner invitation:**
       - A Coral `accent-soft` `Badge` with lucide `Crown`, "Super admin", above the form, and the subtitle `auth.ownerInvite.subtitle` ("You're setting up {{org}}").
       - A "Company name" `TextField` (`register-company-name`), prefilled with `orgName`, 2–80 characters. Hint `auth.ownerInvite.nameHint`: everyone in the company sees this name, and the Super admin can change it later on the Company page.
       - It is sent as `companyName` only when edited.
     - **Open mode, no token:** the form without any company field.
   - **`features/auth/InvitePage.tsx`:**
     - The invalid state (`:175-183`) gets `data-testid="invite-invalid"` and `data-reason="expired|revoked|accepted|not-found"`, with its own text for each:
       - expired: invitations last 48 hours, ask {{inviter}} for a new link;
       - revoked: this link was replaced or withdrawn;
       - accepted: already used, sign in.
     - A pending invitation shows "Expires {{relative}}" as a caption.
     - Signed in with an owner invitation: the same company-name field (`invite-company-name`) above Accept, passed to `acceptInvitation`.
   - **`features/auth/LoginPage.tsx:41`:** in invite mode with no `invite`, replace the "create account" link with the caption `auth.inviteOnly.loginHint` (new to DMeet: open the invitation link from your admin).
   - **`features/portal/admin/PlatformPage.tsx`:**
     - The Companies header gets a primary `Button` "New company" (lucide `Building2`, `platform-new-company`).
     - It opens `features/portal/admin/platform/NewCompanyDialog.tsx`: company name (`platform-company-name`), the Super admin's email (`platform-owner-email`) and submit (`platform-create-submit`). The result view shows the link (`platform-invite-link`) with a copy button and the caption "Works for 48 hours", the same pattern as the People invite dialog (`PeoplePage.tsx:234-247`).
     - Table rows get `platform-org-row` with `data-org`, and a new "Super admin" column (`platform-owner-status`, `data-status="owner|pending|expired|none"`). It shows the owner's name, or a Coral soft badge "Invited {{email}} · expires {{relative}}", or a warning badge "Expired".
     - Claimable rows get an `IconButton` (lucide `RotateCw`, label "Send a new Super admin link", `platform-resend-owner`). It opens `OwnerInviteDialog` with the email prefilled and editable, plus a "Withdraw" `danger-soft` button.
   - **`features/portal/admin/PeoplePage.tsx`:**
     - Invitation rows show "Expires in {{relative}}" or an "Expired" badge.
     - A "Resend" `Button` (`invitation-resend`) shows the new link in the existing link dialog.
     - The file is 279 lines; if it nears 400, move `InvitationRow` and the invite dialog into `admin/people/Invitations.tsx`.
   - **`features/portal/admin/CompanyPage.tsx`:** in a personal workspace, replace `CreateCompany` (`:15,71-97`) with an information `Card` (`company-invite-only`): DMeet sets up companies, and to join one you ask its admin for an invitation. The rename field stays, behind `org.settings`.
   - **`features/portal/admin/CompanyAdminCards.tsx`:** `DomainsCard`'s text ("People who sign up…", `en.json:786`) is reworded per open question 1.
7. **i18n** (`packages/i18n/src/locales/en.json`, `ar.json`, `src/errors.ts`):
   - New keys:
     - `auth.inviteOnly.{title,text,joinMeeting,loginHint}`
     - `auth.ownerInvite.{badge,subtitle,nameHint,nameLabel}`
     - `auth.invite.{expired,revoked,accepted,expires}`
     - `platform.{newCompany,newCompanyText,ownerEmail,create,linkCaption,ownerColumn,invitedAs,expired,noOwner,resendOwner,resendOwnerText,withdraw,sent}`
     - `members.{resend,resent,expiresIn,expired}`
     - `company.inviteOnly.{title,text}`
     - `errors.invitation-required`, added to `KNOWN`
   - Remove the keys nothing uses any more: `auth.registerSubtitle`, `auth.companyName`, `auth.companyNameHint`, `company.create*`, `joinCompany.registered*`.
   - Write natural Arabic, for example "تحتاج إلى دعوة" for `auth.inviteOnly.title`.
8. **Tests:** see the Test plan.
9. **Docs:**
   - `docs/backend/plan.md`:
     - **D3:** "Yes: every account has a personal workspace; accounts are created only from an invitation."
     - **§7.1** becomes "Registration by invitation": no self-registration, a 48 h link bound to one email, the personal workspace, guests unaffected, and `REGISTRATION_MODE`.
     - **§7.2** becomes "Companies created by DMeet staff": name and Super admin email, ownerless until claimed, the Super admin confirms the name, and the CLI bootstrap.
     - **§7.3** changes "valid for 7 days" to 48 hours, and domain capture follows open question 1.
   - `docs/plan.md`: a Decisions log row, and the Status.
   - `docs/features.md`:
     - Change lines 131, 143 and 146.
     - Add "DMeet staff create a company and send its Super admin invitation", "Resend an invitation (fresh 48 hours)" and "First staff account from the command line (`create-account --staff`)".
   - `docs/start-locally.md:40`: on a fresh database, `create-account --staff`.
   - `deploy/README.md`: the first staff account after install.
   - `deploy/install.sh`: `REGISTRATION_MODE`, written commented out.
   - `apps/web/CLAUDE.md`: list the new `data-testid`s, and drop `register-join-company` and `register-continue`.
   - `CLAUDE.md`'s `services/api` row (which names `grant-admin`): mention `create-account`. The implementer asks the user before editing.

### Test plan

**Unit tests** (`npm run test:unit`; pure functions in the style of `services/api/test/meeting-access.test.ts`)

- **`services/api/test/registration.test.ts` (new)**, on `registrationDecision`:
  - Invite mode with no token gives `invitation-required`; open mode with no token is ok.
  - An unknown, revoked, accepted or expired token gives `not-found`.
  - An invitation exactly at `expiresAt` counts as expired.
  - The email match ignores case.
  - `companyName` with a member invitation gives `invalid-request`; with an owner invitation it is ok.
  - `invitationStatus` is `pending` at 47 h 59 m and `expired` at 48 h.
- **`services/api/test/invitations.test.ts` (new):**
  - `canStaffInviteOwner({ type, ownerUserId, memberCount })` allows only a company with no owner and 0 members, and never a personal workspace.
  - The expiry helper gives `createdAt + 48 h` exactly.
  - `createCompanySchema` and `ownerInvitationSchema` limits (an 81-character name and a 255-character email are refused; values are trimmed).
  - `registerSchema` refuses an 81-character `companyName`.
- **`services/api/test/roles.test.ts`:**
  - `platform_admin` gets `platform.view` and `platform.manage`.
  - Neither is in `COMPANY_PERMISSIONS`.
  - The owner and Admin don't get them.

**Browser test** (`tests/e2e/portal.test.mjs`, `tests/e2e/lib/api.mjs`)

How tests make accounts now:
- A new helper, `ensureAccount({ email, name, password, staff })`, tries `POST /auth/login`. On a 401 it runs `npm run create-account -w @dmeet/api -- <email> --name <name> [--staff]` through `execSync`, with `DMEET_ACCOUNT_PASSWORD` in `env` (the test already shells out to `grant-admin`, `portal.test.mjs:621`), then signs in.
- `devAccount()` (`api.mjs:22-37`) uses it, so `web.test.mjs:125` still works on a fresh database.
- Every other test account comes from an invitation, as in the product.

Steps:
1. **Gate:**
   - `/register` with no token shows `register-invite-only` and no `register-email`.
   - `POST /auth/register` with no token gives `403 invitation-required`.
   - `POST /orgs` gives 404.
2. **Staff create the company** (replaces the owner sign-up at `portal.test.mjs:97-110`):
   - `ensureAccount(STAFF, staff)`, sign in, go to `/app/platform`, and click `platform-new-company`.
   - Fill `platform-company-name` with `COMPANY + ' draft'` and `platform-owner-email` with `OWNER.email`, submit, and read `platform-invite-link`.
   - Check that the row shows `platform-owner-status[data-status="pending"]`. Screenshot `portal-platform-new-company` in light, dark, en and ar, and run axe.
3. **Staff resend:**
   - `POST /platform/companies/:orgId/owner-invitation` (same email). The first link's preview is now `revoked`.
   - Opening the first link shows `invite-invalid[data-reason="revoked"]`.
4. **The Super admin accepts:**
   - The owner opens the new link, then `invite-register`. Check the Crown badge, and that `register-company-name` is prefilled with the draft name.
   - Edit it to `COMPANY` and submit. Check that:
     - the owner lands in `/app` and `owner-badge` shows;
     - the Company page shows `COMPANY`;
     - `GET /platform/orgs` shows the owner's name and `claimable: false`;
     - staff resending now gets `409 conflict`.
5. **Member invitation:**
   - The existing MEMBER flow (`portal.test.mjs:150-165`), now also checking that `register-company-name` and `register-company` are absent.
   - Registering through the API with `companyName` and a member token gives `400 invalid-request`.
6. **Member resend:**
   - Invite someone, click `invitation-resend`, and read the new link.
   - The old link's preview is `revoked`, and the new link registers.
7. **GUEST and LEAD** (`:358`, `:472`): unchanged; they register through invitation tokens.
8. **NEWBIE and OUTSIDER** (`:505-534`):
   - Both are made with `ensureAccount`, since they have no invitation.
   - If open question 1 is "keep", NEWBIE signs in and asks to join from `join-company-card` on Meetings, and the rest of the approval checks stay.
   - The `register-continue` steps are deleted.
9. **Permissions:**
   - A company Admin calling `POST /platform/companies` gets 403.
   - Staff calling `owner-invitation` on a company with members gets 409.
   - Staff calling it on a personal workspace gets 404.
10. **Platform:** STAFF already has access. Keep one `grant-admin` and `--revoke` round trip on a throwaway account to cover the script.
11. **Guests:** the existing guest join-ticket checks in `web.test.mjs` stay green, which proves a meeting guest needs no account.

Also `tests/e2e/prod.test.mjs`: open `/register` in en and ar, and check the invite-only screen shows real text, not keys.

**Performance to measure:**
- `POST /auth/register` p95 stays under 300 ms (it is argon2-bound), from the API's `requestSeconds` histogram.
- `GET /platform/orgs` with `limit=100` makes one extra query. Run `EXPLAIN` on the owner-invitation lookup and check it uses `org_invitations_owner_pending_uq`.

### Open questions

1. **"Ask to join" by domain.**
   - Recommendation: **keep it for people who already have an account**, since an admin's approval is consent, like an invitation. **Remove the offer after sign-up**: invite-only sign-ups already land in their company.
   - Alternative: retire it completely (the `/me/join-requests` routes, `JoinCompanyCard`, the join mode on `DomainsCard`), and keep domains for future SSO.
2. **A personal workspace for invitees.** Recommendation: **yes, always**, at registration and in `create-account`. The personal room lives there.
3. **Staff and an unclaimed company.**
   - Recommendation: staff see the email, the status, the expiry, when it was sent and by whom. They can resend, change the email or withdraw, **only while the company has no members**, and never see an old link.
   - After the claim, only `set-company-owner` (the CLI) changes the seat.
4. **Existing pending 7-day invitations.** Recommendation: the migration clamps them to 48 hours from the deploy.
5. **Deleting an unclaimed company** (a typo, a cancelled deal). Recommendation: defer it to a follow-up. Staff can withdraw its invitation meanwhile.
6. **`REGISTRATION_MODE=open` for self-hosted installs.**
   - Recommendation: include it, defaulting to `invite`. Open mode allows only accounts with a personal workspace; companies stay staff-made.
   - Alternative: leave it out until a customer asks.
7. **Accounts that registered openly.** Recommendation: they keep working unchanged, with no migration.
8. **Plan tiers and seat limits:** out of scope.

## Answers (2026-12-09)

Approved by the user, with these answers to the open questions:

1. **"Ask to join" by domain: remove it** (the user chose this over the recommendation to keep it). Invitations are the only way into a company. Remove the join-request API routes (`services/api/src/routes/join-requests.ts`, including `GET /me/join-requests`), the company-domains settings, the `JoinRequests` / `JoinCompanyCard` UI, their api-client methods, shared hooks, contracts shapes that only they use, their i18n keys and tests, and the features.md lines. Leave the `org_domains` and `org_join_requests` tables in the database for now; drop them in the same later migration as the legacy role columns. Update `docs/designs/employee-accounts-and-roles.md` with a note that Ask to join was retired here.
2. Personal workspace for invitees: yes, always (recommended).
3. What staff see of an unclaimed company: as recommended (email, status, expiry, sent at and by whom; resend, change email or withdraw only while it has no members; never an old link).
4. Existing pending 7-day invitations: the migration cuts them to at most 48 h from the release (recommended).
5. Deleting an unclaimed company: later (recommended).
6. `REGISTRATION_MODE`: add it, default invite-only; open mode allows accounts with a personal workspace only, companies stay staff-made (recommended).
7. Openly registered accounts keep working unchanged (recommended).
8. Plan tiers: out of scope.

## Built (2026-12-09)

Built as designed, with answer 1 applied: "Ask to join" by domain is removed (routes, `DomainsCard`, `JoinRequests`, `JoinCompanyCard`, api-client methods, shared hooks and query keys, contracts shapes, the `domain-not-allowed` error code, i18n keys and tests); the `org_domains` and `org_join_requests` tables stay and are dropped by `packages/db/next/0005_drop_legacy_roles.sql` (renamed from 0004, since 0004 is now `0004_invite_only`). Small differences:

- The pure rules (`registrationDecision`, `invitationStatus`, `invitationExpiresAt`, `canStaffInviteOwner`) live together in `services/api/src/lib/registration.ts`; `lib/invitations.ts` holds the database side (`createInvitation`, `joinWithInvitation`, `invitationDto`, `queueInvitationEmail`). `registrationDecision` takes an explicit `hasToken`.
- `auth.registerSubtitle` is kept (reworded) for the open-mode form instead of being removed. The used-link reason is `auth.invite.accepted`, so the old "Welcome to {{org}}" toast moved to `auth.invite.joined`; the invalid-link texts add `expiredNoInviter` and `notFound`. `members.expires` became `members.expiresIn`, and both link dialogs say how long the link works (`members.linkCaption`, `platform.linkCaption`).
- `useFormat()` in `@dmeet/shared` gained `relative()` ("in 2 days", "tomorrow") for the expiry captions.
- `RegisterPage` treats an unknown mode (API unreachable) as invite-only; a register link with a dead token shows the same "why" card as the invitation page.
- `deploy/install.sh` writes `REGISTRATION_MODE=invite` rather than a commented line, because the documented `env $(cat /etc/dmeet/dmeet.env | xargs)` pattern breaks on comment lines.
- The worker needed no change: its email consumer already logs any template, including `owner-invitation`.
- Fixed while testing: the API's rate-limit answer was a plain object, which `@fastify/rate-limit` throws, so an exceeded limit came back as 500 instead of 429 `rate-limited`. It now throws an error with the status. The browser-test helper `call()` waits out a 429.
