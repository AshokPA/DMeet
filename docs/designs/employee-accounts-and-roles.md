# Employee accounts and roles

Status: built

> **Note (2026-12-09):** "Ask to join" by work email domain (the `org_domains` and `org_join_requests` tables, `/orgs/:orgId/domains`, `/orgs/:orgId/join-requests`, `/me/company-suggestions`, `/me/join-requests`, `DomainsCard`, `JoinRequests` and `JoinCompanyCard`) was retired by [invite-only registration](invite-only-registration.md): accounts are made only from invitations, so there is nobody self-registered to ask. The tables stay until migration 0005 (with the legacy role columns, which moved from 0004 to 0005 because 0004 is now `invite_only`). Employees no longer register on their own: they open an invitation link.

Scope, in the user's words (lightly cleaned up): employees register with their work email and no company name; they still get the portal, can create meetings and have a personal meeting room; they see only the tabs they need; the Meetings tab also lists meetings they're invited to. Admin users: only one user can be super admin; admins set users' roles; admins can create roles based on company rules; the default roles are admin and employee.

## Research

### Daily

Daily is an API product, so its "roles" are for the customer's developer team, not for end users ([Using the Daily Dashboard](https://docs.daily.co/docs/guides/architecture-and-monitoring/experiment-in-the-dashboard)):

- **Two fixed roles:** Admin (full access, including the API key, billing and team management) and Member (rooms, sessions, API logs). A team can have several Admins. There are no custom roles.
- **Invites:** Settings > Add member gives one shared invite link. It expires after 24 hours, and anyone who opens it joins as a Member. An Admin promotes them afterwards from the members table.
- **Self-protection:** Admins can't change their own role or remove themselves.
- **Domains, owner role, end-user directory, meeting lists:** none. Daily has no concept of company employees; the customer's app owns users. Daily's in-call roles (`canAdmin`, `canSend`, `canReceive`) are per participant and per meeting ([Permissions](https://docs.daily.co/docs/daily-js/guides/permissions)), which is a different feature.
- **What it means for our SDK:** nothing in `@dmeet/core` is affected. This is a DMeet-app and DMeet-API feature.

### Zoom

**Roles** ([Using role management](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064983)):
- Every user has exactly one role: owner, admin, a custom role, or member. Group admin is separate from the account role.
- Owner and member permissions can't be changed; admin permissions can.
- Custom roles need Pro, Business, Education or Enterprise. Admin Center > Users > Roles > Add Role: a name and description, then the Role Settings tab with a **View** and an **Edit** checkbox per portal page (users, groups, roles, meetings, recordings, settings, reports and so on). Scope can be the whole account or selected groups.
- Only the owner can create the first roles. Zoom recommends the owner creates a role with the Role Management privilege so that someone else can manage roles too.
- Members are added and removed from a role's Role Members tab (one by one or in bulk).
- In the role articles for other Zoom products, default roles "can't be deleted, but you can duplicate these roles" as a starting point ([Zoom Contact Center role management](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061941)). What happens to the users of a deleted custom role: not found. A limit on the number of roles: not found.

**The one owner** ([Changing the account owner](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064127)):
- An account has one owner. Only the owner can transfer ownership (Account Profile > Change Owner, with the owner's password), and only to an existing admin. The old owner becomes an admin.
- **Owner unavailable (Pro):** an admin can request ownership. The owner has 7 days (168 hours) to respond; with no answer, ownership moves to that admin automatically.
- Owner's login lost and no admin can reach their email: recovery through the account's billing information.

**Associated domains** (company email joins the company account) ([Getting started with associated domains](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066259), [Account and user consolidation explainer](https://library.zoom.com/admin-corner/account-and-endpoint-management/account-and-user-consolidation-explainer)):
- Needs Business, Enterprise or Education, owner or admin privileges, and a domain the company owns. Public domains such as gmail.com and outlook.com can't be added.
- Admin Center > Account > Account Profile > Associated Domains > Add domains > Verify. Methods: a DNS TXT record, an HTML file, a meta tag, or manual approval by Zoom Support. Verification takes from an hour to several days. Removing a verified domain needs Zoom Support.
- Options after verification:
  - **Manage users with the same domain:** new sign-ups with the domain are asked to use another email; existing outside users must change their email.
  - **Allow users with the same domain to consolidate into this account:** existing users are prompted to join the company account or change their login email.
  - **Allow users with the same domain to sign up:** off by default. A new user signs up, gets an activation email, and is then prompted to join. Needs "Manage users with the same domain".
- Users can skip the prompt 3 times; on the 4th they must join or change email, and skipping again locks the account. Users can't be forced to consolidate; they can always change their email instead.
- The admin sees only a count of affected users, not names or emails. Zoom suggests waiting 2–4 weeks for people to consolidate.
- Email verification: a sign-up gets an activation email before they can use the account (same source).

**Meetings list:**
- Web portal Meetings > **Upcoming** (next 90 days by default, date range adjustable) and **Previous** ([Viewing scheduled meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060655)). Whether it includes meetings you're only invited to: not stated.
- Desktop app: Home shows the day's meetings; with calendar integration the Meetings and Calendar tabs are merged (6.2.0 and up) and list "meetings that you have scheduled or have been invited to" ([Using the merged Meetings and Calendar tabs](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0075226)). So invited meetings come from the **calendar**, not from Zoom's own meeting records.
- A meeting where you're only the **alternative host** doesn't appear in your upcoming list on desktop, mobile or web; you join from the invitation. Seeing them needs scheduling privilege and the admin setting "Display meetings scheduled for others" ([Designating an alternative host](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067027), [Display meetings scheduled for others](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059692)).

**API shape** ([Privileges and role management](https://developers.zoom.us/docs/api/references/privileges/)): roles are managed through the REST API (`/roles`: list, create, get, update, delete, and `/roles/{roleId}/members`) by the owner or a user with role-management permission, Pro or higher. The Video SDK has no account roles (from general knowledge, not checked for the endpoint list).

### Google Meet (Google Workspace)

**Roles** ([Prebuilt administrator roles](https://knowledge.workspace.google.com/admin/users/prebuilt-administrator-roles), [Create, edit and delete custom admin roles](https://knowledge.workspace.google.com/admin/users/create-edit-and-delete-custom-admin-roles), [Administrator privilege definitions](https://knowledge.workspace.google.com/admin/users/administrator-privilege-definitions)):
- Users without an admin role are ordinary users; admin roles are added on top.
- Prebuilt roles: Super Admin (everything; only super admins create and assign admin roles and manage other admins), Groups Admin, User Management Admin (non-admin users only; can't assign admin privileges or change an admin account), Help Desk Admin (resets non-admin passwords), Services Admin, Mobile Admin, Storage Admin, read-only role viewers and others.
- **Custom roles:** only super admins create, edit and delete them: Account > Admin roles > Create new role, a name and description, then privileges picked from a fixed tree (some can be limited to Create, Read, Update or Delete). Roles can be limited to organizational units. Some privileges need others (creating users also needs update and OU read) ([Manage roles, Directory API](https://developers.google.com/admin-sdk/directory/v1/guides/manage-roles)).
- **Limit:** 750 custom roles per organization.
- **Deleting a role:** you can't delete a role you hold, and all admins must be unassigned from it first (so a role with members can't be deleted).
- A custom-role holder "can never make changes to your or any other administrator account".
- A user can hold several roles; the console shows a slider per role and the combined privileges ([Make a user an admin](https://knowledge.workspace.google.com/admin/users/make-a-user-an-admin)).

**Super admin:**
- The person who signs up and verifies the domain becomes super admin ([Verify your domain to unlock features](https://knowledge.workspace.google.com/admin/domains/verify-your-domain-to-unlock-features-for-business-email-accounts)).
- Google requires at least one and **recommends at least two** super admins, each a separate person, so one can recover the other ([Security best practices for administrator accounts](https://knowledge.workspace.google.com/admin/users/security-best-practices-for-administrator-accounts)). Each super admin should also have a separate daily account.
- Transfer: give the new person super admin first, then they remove it from the old one ([Make a user an admin](https://knowledge.workspace.google.com/admin/users/make-a-user-an-admin)). A rule that blocks removing the last super admin: not stated.
- Recovery with no other super admin: Google Support, after the admin proves DNS ownership of the domain (same best-practices page).

**Domains and employees:**
- Using Workspace requires proving the domain with a DNS TXT record ([Verify your domain with a TXT record](https://knowledge.workspace.google.com/admin/domains/verify-your-domain-with-a-txt-record)). Admins then create users in the domain (or sync them); employees don't self-register into the company.
- People who earlier made a personal Google account with a company email are "unmanaged accounts". After domain verification the admin sees them (up to 24 hours later) and sends a transfer invitation; the user accepts or must rename their account. Admins can't force it. A default for conflicts: invite automatically, replace, or preserve ([Transfer unmanaged personal accounts](https://support.google.com/a/answer/11112794?hl=en), [Use the transfer tool](https://support.google.com/a/answer/6178640?hl=en)).

**Meetings list:**
- The Meet homepage lists the day's meetings from **Google Calendar**: only events in the primary calendar that have a Meet link, with "Happening now" for live ones; select one and **Join now** ([Use the Google Meet homepage](https://support.google.com/meet/answer/17302648?hl=en)). Meet has no meeting list of its own; invited meetings are Calendar events where you're a guest.
- Calendar guests of a business-organized meeting join directly; others knock (see [personal-room research](personal-room-and-meeting-creation.md), "Trusted" access).

### Microsoft Teams / Microsoft 365 / Entra ID

**Global Administrator:**
- "Microsoft recommends that you assign the Global Administrator role to fewer than five people"; the Entra overview shows an alert at five or more ([Best practices for Microsoft Entra roles](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/best-practices)). Also keep privileged role assignments under 10 ([Privileged roles and permissions](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/privileged-roles-permissions)).
- Keep **two** cloud-only emergency ("break-glass") accounts permanently assigned Global Administrator ([Manage emergency access accounts](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/security-emergency-access)).
- Keep at least one Privileged Authentication Administrator in case a Global Administrator is locked out ([About admin roles in the Microsoft 365 admin center](https://learn.microsoft.com/en-us/microsoft-365/admin/add-users/about-admin-roles?view=o365-worldwide)).
- So Microsoft has no single "owner": it recommends a small number, never one.

**Teams admin roles** ([Use Teams administrator roles](https://learn.microsoft.com/en-us/microsoftteams/using-admin-roles)): Teams Administrator (whole Teams service, meeting, messaging and calling policies), Teams Communications Administrator (meetings and calling only), Communications Support Specialist and Engineer (troubleshooting), Teams Devices Administrator, Teams Telephony Administrator, Teams Reader. These are Entra built-in roles ([Entra built-in roles](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/permissions-reference)).

**Custom roles** ([Create a custom role](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/custom-create), [Service limits](https://learn.microsoft.com/en-us/entra/identity/users/directory-service-limits-restrictions)):
- Built from a fixed permission list, only in some categories (app registrations, enterprise apps, consent, devices, users, groups).
- At most **100 custom roles** per organization, and 150 custom role assignments per user or group, so a user can hold several roles.
- API: `unifiedRoleDefinition` (create the role) and `unifiedRoleAssignment` (assign it).

**Tenant through the email domain:**
- A tenant verifies its domains with DNS. "Self-service sign up for email-verified users" lets a person join a tenant by proving their email, if the email's domain matches one of the tenant's verified domains. It's a single tenant-wide switch (`allowEmailVerifiedUsersToJoinOrganization` in the authorization policy) ([Self-service sign up for email-verified users](https://learn.microsoft.com/en-us/entra/identity/users/directory-self-service-signup)).
- If no tenant owns the domain, self-service sign-ups land in an **unmanaged** ("shadow") directory with no Global Administrator. Someone proves DNS ownership later to take it over and becomes Global Administrator ("admin takeover") ([Admin takeover of an unmanaged directory](https://learn.microsoft.com/en-us/entra/identity/users/domains-admin-takeover)).

**Teams Calendar:**
- Shows "everything that was scheduled in Teams, Exchange, and Outlook", in Day, Work week (default), Week and Month views. Invitees RSVP with Accept, Decline, Tentative or Follow, for one occurrence or the series, with an optional note; the organizer gets an email ([Manage your calendar in Microsoft Teams](https://support.microsoft.com/en-us/teams/meetings/manage-your-calendar-in-microsoft-teams)).
- Declined meetings are hidden unless "Show declined events" is on; accepting unmutes the meeting chat ([Basic tasks with Teams Calendar](https://support.microsoft.com/en-au/accessibility/teams/basic-tasks-using-a-screen-reader-with-microsoft-teams-calendar)).
- Lobby option "Who can bypass the lobby" includes "People who were invited" and "People in my org"; the default is "People in my org and guests" ([Configure the lobby for sensitive meetings](https://learn.microsoft.com/en-us/microsoftteams/configure-lobby-sensitive-meetings)).

### Slack (precedent for "only one super admin")

([Understand the primary owner role](https://slack.com/help/articles/360038161033-Understand-the-primary-owner-role))
- **Exactly one Primary Owner per workspace.** You become it by creating the workspace, or when the current primary owner transfers it to you.
- Only the primary owner can delete the workspace or transfer primary ownership (on Free, Pro and Business+). Below them, any number of Owners and Admins do the day-to-day work (invitations, channels).
- If the primary owner leaves without transferring, Slack "may be able to help" but doesn't guarantee it. Slack says to add the transfer to offboarding.

### Comparison

| | Daily | Zoom | Google Workspace / Meet | Microsoft 365 / Teams | Slack |
|---|---|---|---|---|---|
| Top role | Admin (several) | **Owner, exactly one** | Super Admin (one or more; 2+ recommended) | Global Administrator (fewer than 5 recommended; 2 break-glass) | **Primary Owner, exactly one** |
| Who is top at first | Team creator | Account creator | Whoever verifies the domain | Tenant creator or domain takeover | Workspace creator |
| Transfer | n/a | Owner only, to an existing admin; old owner becomes admin | Add new super admin, then remove old | Assign the role | Primary owner only |
| Top person unavailable | n/a | Admin requests; auto-transfer after 7 days (Pro); billing proof | Another super admin, or Google Support + DNS proof | Break-glass accounts | Slack support, not guaranteed |
| Built-in roles | Admin, Member | Owner, Admin, Member | Super Admin + about 15 prebuilt admin roles; everyone else a user | Many built-in Entra and Teams roles | Primary owner, owner, admin, member, guests |
| Built-in roles editable | No | Admin yes; owner and member no | Prebuilt: not stated | No (built-in) | No |
| Custom roles | No | Yes (Pro+): View/Edit per page, scope | Yes: privilege tree, OU scope | Yes: fixed permission categories | Enterprise only (system roles) |
| Roles per user | One | **One** | Several | Several | One |
| Custom role limit | n/a | Not found | 750 | 100 | Not checked |
| Delete a role with members | n/a | Not found | Must unassign everyone first | Not checked | n/a |
| Company-email auto-join | No | Associated domains: prompt to join (3 skips), sign-up option off by default; Business+ | Admin creates users; unmanaged accounts get a transfer invitation | Email-verified self-service join, tenant-wide switch | Not checked |
| Domain proof | n/a | TXT, HTML file, meta tag, or support | TXT | DNS | Not checked |
| Invited meetings list | n/a | From calendar integration; alternative-host meetings not in Upcoming | Meet home lists Calendar events with a Meet link | Teams Calendar (Exchange); RSVP | n/a |
| RSVP | n/a | Through calendar | Through Calendar | Accept, Tentative, Decline, Follow | n/a |

### What DMeet has today

**Roles and permissions** (`packages/contracts/src/roles.ts`):
- Fixed company roles `owner`, `admin`, `member`, `guest` (`ORG_ROLES`, line 7). One role per membership.
- Nine fixed permissions (`PERMISSIONS`, lines 14–33): `meetings.create`, `meetings.manage_all`, `insights.view_own`, `insights.view_all`, `members.view`, `members.manage`, `org.settings`, `audit.view`, `platform.view`.
- The role-to-permission table is hard-coded (`BY_ORG_ROLE`, lines 36–41). `owner` and `admin` have the **same** permissions; they differ only in `canAssignRole` (lines 54–58): owners give any role, admins can't create or change owners.
- No custom roles, no roles table.

**Platform admin** (DMeet staff, across every company):
- `users.platform_role` = `none` or `superadmin` (`packages/db/src/schema.ts:29-30`, `PLATFORM_ROLES` in `roles.ts:11`), which adds `platform.view`.
- Granted only from the command line: `services/api/src/scripts/grant-admin.ts` (`--revoke` to remove), audited as `platform_admin.granted`.
- This is a different thing from the user's "super admin" of a company, but it is **named `superadmin`** in code.

**Registration** (`services/api/src/routes/auth.ts:17-62`, `registerSchema` in `packages/contracts/src/api.ts:38-46`):
- Everyone gets a personal workspace (`ensurePersonalWorkspace`, line 37).
- With `companyName`: a new company, with the person as `owner`. With `inviteToken`: they join that company with the invitation's role. Otherwise: only the personal workspace.
- **Nothing looks at the email domain.** An employee who registers with a work email and no company name gets only a personal workspace and is not connected to their company.
- **Email verification:** `users.email_verified_at` exists, but is set only when signing up through an invitation (line 32). There is no verification flow, and no email provider: the email queue only logs (`docs/features.md:155`, `docs/feature-gaps.md:64`). Domain auto-join depends on verified email, so it needs this first.

**Companies, members, invitations** (`services/api/src/routes/orgs.ts`):
- `POST /orgs` creates a company with the creator as `owner` (lines 62–78). `organizations.created_by_user_id` records the creator (`schema.ts:94`).
- `PATCH /orgs/:orgId/members/:memberId` (lines 116–160): change role, status, title, department. You can't change your own role or status. Only owners touch owners. A company must keep **at least one** owner (lines 124–130), so **several owners are allowed today**; there is no "exactly one".
- Invitations by link with a role (lines 164–269), 7-day expiry from config, the email is queued but not sent. Accepting needs the same email.
- No `org_domains` table, no domain verification, no join requests, no admin-created users or CSV import.

**Meetings and invitees** (`services/api/src/routes/meetings.ts`, `schema.ts:173-228`):
- `meetings` with an owner; `meeting_hosts` holds co-hosts chosen in advance (`role` default `cohost`).
- `GET /meetings` (lines 60–87) lists meetings in the **active company only**, where you're the owner or a co-host (or all of them with `?all=true` and `meetings.manage_all`), excluding the personal room. It needs `meetings.create`.
- **There are no invitees.** No `meeting_invitees` table, no RSVP. A person who is only invited (not a co-host) never sees the meeting in their list.
- Joining (`POST /meetings/by-code/:code/join-ticket`, lines 235+) works out host, co-host or participant from ownership, `meeting_hosts` and company membership (`relation()`, lines 191–203). Company members skip the passcode. An invited employee can already join with the link; they just can't find it in the portal.

**Personal room:** built (`services/api/src/routes/personal-room.ts`, `PersonalRoomCard.tsx`; design in [personal-room-and-meeting-creation.md](personal-room-and-meeting-creation.md)). One per person, in their personal workspace.

**Portal tabs** (`packages/shared/src/lib/portal-access.ts`, `apps/web/src/features/portal/nav.ts`, `PortalLayout.tsx`):
- Pages: `meetings`, `insights`, `people`, `company`, `audit`, `platform`, `profile`, shown from permissions.
- A `member` sees Meetings, Insights (own), People (directory, read-only) and Profile. Owner and admin also see Company and Audit log. Platform admins see Platform.
- `meetings` is shown whenever there is an active org (line 15), but `GET /meetings` needs `meetings.create`, which `guest` doesn't have: a company guest sees a Meetings tab whose list fails (403).
- No Calendar, Recordings or Settings tab. No Roles page. People page: `apps/web/src/features/portal/admin/PeoplePage.tsx` (role menu from `ORG_ROLES` and `canAssignRole`, deactivate, invite dialog).

**Plans already written:**
- `docs/backend/plan.md` §7.1 step 4: on sign-up, show pending invitations and, if the email domain belongs to a company with domain capture on, offer "Join Acme" or add the person automatically. §7.1 step 2: email verification with a code or link before hosting meetings.
- §7.2 and §7.3: verify the company domain with a DNS TXT record; domain capture modes. Planned `org_domains` table with `capture_mode` `off | suggest | auto_join | request_access` (lines 303–305); `org_members.source` includes `domain`.
- §8.2: `meeting_invitees` (user or email, `required | optional`, response `needs_action | accepted | declined | tentative`) and `meeting_hosts.role` `co_organizer | alternative_host | presenter` (lines 351–353).
- Roles: "`owner`, `admin`, `member`, `guest`. Custom roles later" (line 55); custom roles and domain capture are in the enterprise phase (line 1073). Calendar view, RSVPs and reminders are phase 6 (lines 1055–1066).
- `docs/plan.md:155` lists email verification and sending as still to do; `docs/plan.md:158` calendar as not started.

**Summary against the request:**

| Request | Today |
|---|---|
| Register with work email, no company name | Works, but only a personal workspace; no link to the company |
| Employee has the portal, creates meetings, has a personal room | Yes (in the personal workspace; in a company as `member`) |
| Limited tabs | Partly: tabs follow fixed permissions; no per-role tab choice |
| Meetings tab includes invited meetings | No: only owned and co-hosted; no invitees |
| Create admin users | Yes: owner or admin changes a member's role to `admin` |
| Only one super admin | No: several owners allowed; "superadmin" in code is DMeet staff |
| Admin sets roles for users | Yes, from the fixed list |
| Admin creates roles | No |
| Default roles admin and employee | Close: `admin` and `member` (plus `owner`, `guest`) |

### Must have / nice to have

- **Must have**
  - **One company owner per company** (the user's "super admin"), as Zoom's account owner and Slack's primary owner: the creator gets it; only the owner can transfer it, and only to an existing admin, who becomes owner while the old owner becomes admin; nobody can remove, demote or deactivate the owner. This replaces today's "at least one owner".
  - **Owner recovery** when the owner has left: at least Zoom's "admin requests ownership, auto-transfer after N days" or a DMeet platform-admin action, audited. All of Google, Microsoft and Zoom have a path; Slack's lack of one is a known weakness.
  - **Keep the company owner and the DMeet platform admin separate**, in names too. The code calls the platform role `superadmin`; the UI should not call the company owner "super admin" while that exists, or the code name should change.
  - **Built-in roles that can't be deleted:** Admin and Employee (today `admin` and `member`), with Owner above them as a single seat rather than an assignable role. Zoom, Google and Microsoft all ship fixed built-in roles.
  - **Custom roles as named sets of a fixed permission list**, created by the owner and by admins with a "manage roles" permission (Zoom's model; Google allows only super admins). The permission list starts from today's `PERMISSIONS`, plus any new ones (such as `roles.manage`).
  - **Admins can't change the owner or other admins' admin status beyond their rights**, as Google's "custom admins can never change an administrator account" and today's `canAssignRole`.
  - **A role with members can't be deleted** until they're moved (Google), or its members fall back to Employee. One of the two, stated and audited.
  - **Tabs follow permissions** (already the model in `portalPages()`): an employee sees Meetings and Profile (plus Insights for own meetings, People if allowed); admins also see People management, Roles, Company and Audit log.
  - **Meeting invitees and an invited-meetings list:** invitees from the company directory and by external email; the Meetings tab shows Upcoming and Past for meetings you own, co-host **or are invited to**. Zoom, Meet and Teams all show invited meetings (through their calendars).
  - **Invited company employees join without a passcode and skip the lobby** if the meeting allows "invited people" (Teams' "People who were invited"; Meet's Calendar guests). The join ticket already decides role from records, so invitees just become one more relation.
  - **Linking a work-email sign-up to the company**, at least through invitations (exists) and pending invitations shown at sign-up for that email (planned §7.1).
- **Nice to have**
  - **Verified domain auto-join** (Zoom associated domains, Microsoft email-verified join): the company verifies its domain with a DNS TXT record; sign-ups with that domain are offered to join, join automatically, or request access. Off by default (Zoom). Needs email verification first, which needs an email provider. Public mail domains (gmail.com, outlook.com) must be refused. Zoom puts this on Business and up.
  - **Join requests** approved by an admin (planned `request_access` mode).
  - Several roles per user, privileges combined (Google, Microsoft). Zoom gives one role per user, which is simpler; see questions.
  - RSVP (accept, decline, tentative) for invitees, with "show declined" (Teams). Planned for phase 6.
  - Role scope limited to departments or groups (Zoom groups, Google OUs).
  - A limit on custom roles (Google 750, Microsoft 100). Something like 50–100 per company is in line.
  - "Duplicate role" as a starting point (Zoom).
  - Separate View and Edit per page (Zoom), instead of one permission per area.
- **Leave out**
  - Several top-level owners (Microsoft's "fewer than five" Global Admins): the user asked for exactly one. Admins with `members.manage` cover the backup role, and owner recovery covers the rest.
  - Forcing existing accounts into a company (Zoom locks the account after 3 skips): too aggressive before DMeet has SSO, and every DMeet account already keeps its personal workspace.
  - Shadow or unmanaged companies created from a domain (Microsoft): DMeet already gives every user a personal workspace, so there is nothing to take over.
  - Calendar sync with Google and Microsoft: its own feature (phase 6 in `docs/backend/plan.md`), not needed to list invited meetings from DMeet's own records.
  - Anything in `@dmeet/core`: account roles are app and API concerns, not part of the sellable SDK or the `dmeet.v1` protocol.

### Sources

Daily
- [Using the Daily Dashboard](https://docs.daily.co/docs/guides/architecture-and-monitoring/experiment-in-the-dashboard)
- [Permissions (in-call)](https://docs.daily.co/docs/daily-js/guides/permissions)

Zoom
- [Using role management](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064983)
- [Using Zoom Contact Center role management](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061941)
- [Changing the account owner](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064127)
- [Getting started with associated domains](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066259)
- [Advanced associated domain configurations](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068363)
- [Account and user consolidation explainer](https://library.zoom.com/admin-corner/account-and-endpoint-management/account-and-user-consolidation-explainer)
- [Viewing scheduled meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060655)
- [Using the merged Meetings and Calendar tabs](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0075226)
- [Designating an alternative host](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067027)
- [Enabling or disabling Display meetings scheduled for others](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059692)
- [Privileges and role management (API)](https://developers.zoom.us/docs/api/references/privileges/)

Google
- [Prebuilt administrator roles](https://knowledge.workspace.google.com/admin/users/prebuilt-administrator-roles)
- [Create, edit and delete custom admin roles](https://knowledge.workspace.google.com/admin/users/create-edit-and-delete-custom-admin-roles)
- [Administrator privilege definitions](https://knowledge.workspace.google.com/admin/users/administrator-privilege-definitions)
- [Make a user an admin](https://knowledge.workspace.google.com/admin/users/make-a-user-an-admin)
- [Manage roles (Directory API)](https://developers.google.com/admin-sdk/directory/v1/guides/manage-roles)
- [Security best practices for administrator accounts](https://knowledge.workspace.google.com/admin/users/security-best-practices-for-administrator-accounts)
- [Verify your domain with a TXT record](https://knowledge.workspace.google.com/admin/domains/verify-your-domain-with-a-txt-record)
- [Verify your domain to unlock features](https://knowledge.workspace.google.com/admin/domains/verify-your-domain-to-unlock-features-for-business-email-accounts)
- [Transfer unmanaged personal accounts](https://support.google.com/a/answer/11112794?hl=en)
- [Use the transfer tool to migrate unmanaged users](https://support.google.com/a/answer/6178640?hl=en)
- [Use the Google Meet homepage](https://support.google.com/meet/answer/17302648?hl=en)

Microsoft
- [Best practices for Microsoft Entra roles](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/best-practices)
- [Privileged roles and permissions in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/privileged-roles-permissions)
- [Manage emergency access admin accounts](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/security-emergency-access)
- [About admin roles in the Microsoft 365 admin center](https://learn.microsoft.com/en-us/microsoft-365/admin/add-users/about-admin-roles?view=o365-worldwide)
- [Microsoft Entra built-in roles](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/permissions-reference)
- [Use Microsoft Teams administrator roles](https://learn.microsoft.com/en-us/microsoftteams/using-admin-roles)
- [Create a custom role in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/custom-create)
- [Microsoft Entra service limits and restrictions](https://learn.microsoft.com/en-us/entra/identity/users/directory-service-limits-restrictions)
- [Self-service sign up for email-verified users](https://learn.microsoft.com/en-us/entra/identity/users/directory-self-service-signup)
- [Admin takeover of an unmanaged directory](https://learn.microsoft.com/en-us/entra/identity/users/domains-admin-takeover)
- [Manage your calendar in Microsoft Teams](https://support.microsoft.com/en-us/teams/meetings/manage-your-calendar-in-microsoft-teams)
- [Basic tasks using a screen reader with Teams Calendar](https://support.microsoft.com/en-au/accessibility/teams/basic-tasks-using-a-screen-reader-with-microsoft-teams-calendar)
- [Configure the Teams meeting lobby for sensitive meetings](https://learn.microsoft.com/en-us/microsoftteams/configure-lobby-sensitive-meetings)

Slack
- [Understand the primary owner role](https://slack.com/help/articles/360038161033-Understand-the-primary-owner-role)

## Design

### Summary

We'll add per-company roles. Each company gets two built-in roles, **Admin** (fixed: every company permission) and **Employee** (its permissions can be edited), and admins can add custom roles. A role is a named set of permissions taken from one fixed, growing list (`PERMISSIONS`). Every member holds exactly one role.

Above the roles sits a single **owner seat**, `organizations.owner_user_id`, which the UI calls **"Super admin"**. Only the owner can transfer it, only to an admin, and with their password. If the owner is gone, DMeet staff recover the seat with an audited command-line script.

Employees who sign up with a work email and no company name keep their personal workspace and personal room. If a company has listed their email domain, they can **ask to join** it, and an admin approves. Automatic join on a verified domain waits for email verification.

Meetings get **invitees**: company people and outside emails. The Meetings tab lists every meeting you organize, co-host or are invited to, across all your companies.

The permission list and the roles model are built so that chat (planned) only adds permission names, with no change to the data model. None of this touches the SDK, the `dmeet.v1` protocol or the DMeet server.

The other products are used only for behaviour and permission rules. Every screen is designed in DMeet's own system (`apps/web/CLAUDE.md`).

### Where it lives

- **Account and company data (REST, the DMeet API and PostgreSQL):** all of it.
- **Live meeting (DMeet server):** no change. The join ticket already carries `role`, `kind` and `bypassLobby`, worked out by the API (`packages/contracts/src/rtc.ts:16-29`). The server trusts them (`middleware/src/signaling/admission.ts:58-75`), so the invitee and company-only rules need nothing new there. It never reads company roles.
- **Background (the worker):** retention for join requests and for outside-email invitees of old meetings (`services/worker/src/retention.ts`).
- **Media (StreamHub):** none.
- **Client only:** none. The UI only hides what the API already refuses.

| Package | What changes |
|---|---|
| `packages/contracts` | `roles.ts`: permission list (grouped by area), built-in role keys, escalation rules. `api.ts`: role, member, invitee, join-request and domain schemas and DTOs, and new error codes. `settings.ts`: `lobbyBypass` value `invited`. |
| `packages/db` | `schema.ts` + migration `0003_roles_owner_invitees.sql` with backfill. |
| `services/api` | `lib/auth.ts` (permissions come from the role), `lib/me.ts`, new `lib/company.ts`, new `lib/invitees.ts`, new `lib/idempotency.ts`. `routes/orgs.ts` is split into `routes/members.ts`, `routes/roles.ts` and `routes/join-requests.ts`. Also `routes/meetings.ts`, `lib/meeting-dto.ts`, `routes/auth.ts`, `lib/personal-workspace.ts`, and new `scripts/set-company-owner.ts`. |
| `packages/api-client` | New methods. |
| `services/worker` | Retention for the two new kinds of rows. |
| `packages/shared` | `portalPages()` (adds `roles`, reserves `chat`, fixes `meetings`), query hooks, `useIsOwner()`, `roleLabel()`. |
| `apps/web` | Roles page, People page (role menu from roles, join requests), Company page (domains, transfer), meeting form invitees, Meetings list relation badges, "Join your company" card. |
| `packages/i18n` | en + ar keys. |
| Docs | `docs/features.md`, `docs/plan.md` (Decisions, Retention), `docs/backend/plan.md` §8. `packages/core/README.md` doesn't change. |

Rules kept:
- The DMeet server never touches the database.
- Apps never talk to StreamHub.
- Logic goes in contracts and shared; UI goes in the web app.

### Interfaces (protocol / REST / DB / SDK)

#### Protocol and SDK

No change. No new `DMeetError` codes, and no change to `JoinTicketClaims` (so `v` stays 1).

#### Names

| Concept | Code name | UI (en / ar) |
|---|---|---|
| The one top seat of a company | `owner`: `organizations.owner_user_id`, `isOwner` in DTOs | **Super admin** / المسؤول الأعلى |
| Built-in role | `key: 'admin'` | Admin / مسؤول |
| Built-in role | `key: 'employee'` | Employee / موظف |
| DMeet staff | `users.platform_role = 'platform_admin'` (renamed from `'superadmin'`) | Platform admin / مسؤول المنصة (key `roles.superadmin` renamed to `roles.platformAdmin`) |

Why:
- "Super admin" is the user's word, so the UI uses it.
- The platform value `superadmin` appears in only six places:
  - `packages/contracts/src/roles.ts:11,45`
  - `services/api/src/scripts/grant-admin.ts:19`
  - `apps/web/src/features/portal/PortalLayout.tsx:124`
  - `services/api/test/roles.test.ts:15`
  - the comment at `packages/db/src/schema.ts:29`
- So renaming it to `platform_admin` is cheap, and afterwards no code name means two things.

#### Permissions (`packages/contracts/src/roles.ts`), built to take chat later

- **The list.** `PERMISSIONS` (today lines 14–33) stays one flat list of `'<area>.<action>'` strings and gains `'roles.manage'`: create, edit and delete roles, and edit Employee.
- **Areas.** A new `PERMISSION_AREAS` record groups them for the UI and for the API's company-only checks: `meetings`, `insights`, `people` (`members.*`, `roles.manage`), `company` (`org.settings`, `audit.view`). Each area has an order and an i18n key. The Roles editor draws one section per area from this record, so a new area needs no UI code beyond its labels.
- **Company permissions.** `COMPANY_PERMISSIONS` = `PERMISSIONS` without `platform.view`. Only these can go in a role.
- **Built-in roles.** `BUILT_IN_ROLES = ['admin', 'employee']`.
  - `ADMIN_PERMISSIONS = COMPANY_PERMISSIONS`. It is computed, not stored, so any permission added later goes to Admin automatically.
  - `EMPLOYEE_DEFAULT_PERMISSIONS = ['meetings.create', 'insights.view_own', 'members.view']`. This is today's `member` (line 39), so the migration changes nobody's access.
- **New-permission defaults.** `NEW_PERMISSION_DEFAULTS: Partial<Record<Permission, 'employee'>>` says which new permissions should also go to every company's existing Employee role. A release that adds one ships a one-line data migration (`UPDATE org_roles SET permissions = array_append(...) WHERE key = 'employee'`). That's a data change, not a model change.
- **Replaced functions.** `ORG_ROLES`, `BY_ORG_ROLE` and `canAssignRole` (lines 7, 36–41, 54–58) are replaced by pure functions, used by the API (where they're enforced) and the UI (to hide options):
  - `permissionsFor({ isOwner, roleKey, rolePermissions } | null, platformRole)`:
    - the owner gets `COMPANY_PERMISSIONS`;
    - `admin` gets `ADMIN_PERMISSIONS`;
    - otherwise the stored list, filtered to known `COMPANY_PERMISSIONS`, so an unknown or removed string grants nothing;
    - `platform_admin` adds `platform.view`.
  - `canGrantRole({ actorIsOwner, actorPermissions, targetIsOwner, targetIsSelf, currentRolePermissions, newRolePermissions })` is true only if:
    - the actor has `members.manage`;
    - the target is not themselves and not the owner;
    - the actor is the owner, **or** both the current and the new role's permissions are subsets of the actor's.
  - `canEditRole({ actorIsOwner, actorPermissions, roleKey, currentPermissions, nextPermissions })`:
    - Admin is never editable;
    - otherwise the owner may edit, or a `roles.manage` holder whose permissions include both the current and the next sets.

**How chat fits later (nothing built now).**
- **Company-wide chat permissions** become new strings in the same list, under a new `chat` area. For example:
  - `chat.direct` (start one-to-one and group chats);
  - `channels.create`;
  - `channels.manage` (archive, rename, set posting rules for any public channel);
  - `channels.view_private_all` (compliance);
  - `chat.retention` (company message retention).
- **Nothing else changes.** `org_roles.permissions` is a `text[]` checked in code, so no column or table changes. Admin gets them automatically, Employee gets the ones marked in `NEW_PERMISSION_DEFAULTS`, the Roles editor shows a new "Chat" section from `PERMISSION_AREAS`, and the subset rules apply as they are.
- **Rights inside one channel** (channel owner, moderator, member, who may post) are a different scope: per channel, not per company. They belong to the chat feature's own `channel_members.role`, the same split as in-meeting host and co-host versus company roles today. Company permissions decide what you may do anywhere, such as creating a channel or managing any channel. Channel roles decide what you may do in one channel. The chat design should keep that split.

#### Database (`packages/db/src/schema.ts`, migration 0003)

**`org_roles`** (new):

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk `uuidv7()` | |
| `org_id` | uuid → organizations, on delete cascade | Not null |
| `key` | text, null | `admin`, `employee`, or null for custom roles |
| `name` | text, not null | Built-ins are shown with a localized label from `key` |
| `description` | text, null | ≤ 200 characters |
| `permissions` | text[], not null, default `{}` | Checked against `COMPANY_PERMISSIONS` in code; ignored for `admin` |
| `created_by_user_id` | uuid, null | |
| `created_at`, `updated_at` | timestamptz | |

Indexes:
- unique `(org_id, key) WHERE key IS NOT NULL`
- unique `(org_id, lower(name))`

**Changed tables:**
- `organizations`:
  - add `owner_user_id uuid → users`, plus index `organizations_owner_idx`;
  - null only for a company left with no owner after migration, which needs recovery.
- `org_members`:
  - add `role_id uuid → org_roles ON DELETE RESTRICT`, plus index `org_members_role_idx`;
  - `role_id` is null only for a personal workspace's owner;
  - `role` text (line 110) becomes nullable and is no longer read; it's dropped in migration 0004, one release later, so this release can be rolled back;
  - `source` gains `request`.
- `org_invitations`:
  - add `role_id uuid → org_roles ON DELETE RESTRICT`;
  - `role` text becomes nullable and is no longer read.
- `meeting_hosts`: add index `meeting_hosts_user_idx (user_id)`. Its primary key `(meeting_id, user_id)` (line 227) can't serve "meetings I co-host" in `services/api/src/routes/meetings.ts:67-70` or `services/api/src/routes/insights.ts:29-33`, which today means a sequential scan.

**`meeting_invitees`** (new):

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `meeting_id` | uuid → meetings, cascade | |
| `org_id` | uuid | The meeting's org |
| `user_id` | uuid → users, cascade, null | Set only for a linked colleague (see the invitee rules below) |
| `email` | citext, not null | Lower-cased |
| `added_by_user_id` | uuid | |
| `created_at` | timestamptz | |

Indexes:
- unique `(meeting_id, email)`
- `(user_id, meeting_id) WHERE user_id IS NOT NULL`
- `(email) WHERE user_id IS NULL`

RSVP columns come with the calendar. PostgreSQL 18 adds a column with a default without rewriting the table.

**`org_domains`** (new):

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `org_id` | uuid → organizations, cascade | |
| `domain` | citext | |
| `join_mode` | text | `off` or `request` now; `auto` later |
| `verified_at` | timestamptz, null | Always null in v1 |
| `verification_token` | text, null | Reserved for a DNS TXT check |
| `created_by_user_id` | uuid | |
| `created_at` | timestamptz | |

Indexes:
- unique `(org_id, domain)`
- `(domain)`
- later, unique `(domain) WHERE verified_at IS NOT NULL`

**`org_join_requests`** (new):

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `org_id` | uuid → organizations, cascade | |
| `user_id` | uuid → users, cascade | |
| `status` | text | `pending`, `approved`, `declined` or `cancelled` |
| `role_id` | uuid, null | |
| `decided_by_user_id` | uuid, null | |
| `decided_at` | timestamptz, null | |
| `created_at` | timestamptz | |

Indexes:
- unique `(org_id, user_id) WHERE status = 'pending'`
- `(org_id, status, created_at)`
- `(user_id)`

**Migration 0003 backfill.** Hand-written SQL appended to the generated file, as in `packages/db/drizzle/0002_personal_room.sql`. It's idempotent and runs inside the migration transaction, with the API stopped.

1. **Built-in roles:** an `admin` row and an `employee` row (with the default permissions) for every `type = 'company'` org.
2. **Guest role:** where a company has `guest` members or pending `guest` invitations, a **custom** role named "Guest" with no permissions. New companies don't get one.
3. **Owner seat:** one per company, chosen with `DISTINCT ON (org_id)`, in this order of priority:
   1. an active `owner` who is `organizations.created_by_user_id` (line 94);
   2. any active `owner`, earliest `joined_at`, then `id`;
   3. an active `admin`, earliest first;
   4. any active member, earliest first;
   5. none, so the seat stays null and needs recovery.

   Personal workspaces take the owner from `users.personal_org_id`.
4. **`org_members.role_id`:**
   - `owner` or `admin` → Admin (the seat holder also has Admin, so after a transfer they're simply an admin);
   - `member` → Employee;
   - `guest` → Guest;
   - personal workspace members → null.
5. **`org_invitations.role_id`:** the same mapping. A pending `owner` invitation becomes Admin.
6. **Audit:** one `audit_logs` row per company whose seat was chosen by rule rather than being its only owner. It has `actor_type 'system'`, action `org.owner_assigned`, the target user, and metadata `{ source: 'migration_0003', rule, formerOwnerUserIds }`.
7. **Platform role rename:** `UPDATE users SET platform_role = 'platform_admin' WHERE platform_role = 'superadmin'`.

#### REST (`/api/v1`; zod in `packages/contracts/src/api.ts`)

Every `/orgs/:orgId/...` route uses `activeOrg(req, permission)` (`services/api/src/routes/orgs.ts:32-36`). Company-only routes refuse personal workspaces with `forbidden`.

| Method and path | Permission | Body / query (limits) | Response | Errors |
|---|---|---|---|---|
| `GET /orgs/:orgId/roles` | `members.view`, `members.manage` or `roles.manage` | | `RoleDto[]` (bounded: ≤ 50 custom + 2) | |
| `POST /orgs/:orgId/roles` | `roles.manage` | `{ name: 1–40, description?: ≤ 200, permissions: COMPANY_PERMISSIONS[] ≤ 50, unique }`; `Idempotency-Key` | `201 RoleDto` | `forbidden` (escalation), `conflict` (name taken or reserved), `limit-reached` |
| `PATCH /orgs/:orgId/roles/:roleId` | `roles.manage` | `{ name?, description?, permissions?, updatedAt }` | `RoleDto` | `forbidden`, `conflict`, `not-found` |
| `DELETE /orgs/:orgId/roles/:roleId?reassignTo=` | `roles.manage`, plus `members.manage` when people must move | | 204 | `forbidden` (built-in, escalation), `role-in-use` |
| `GET /orgs/:orgId/members` | `members.view` | Now paged: `?cursor&limit&q` (`q` ≤ 100, name or email prefix), keyset on `(display_name, id)` | `Page<MemberDto>` | |
| `PATCH /orgs/:orgId/members/:memberId` | `members.manage` | `{ roleId?, status?, title?, department?, updatedAt? }` (`role` removed) | `MemberDto` | `forbidden` (self, owner, escalation), `conflict` |
| `POST /orgs/:orgId/invitations` | `members.manage` | `{ email, roleId? }` (default Employee) | `InvitationDto` | `forbidden` |
| `POST /orgs/:orgId/owner/transfer` | owner only | `{ memberId, password: ≤ 128 }`; 5/min per user | `AuthResponse` | `password-wrong`, `forbidden` (target isn't an active Admin), `conflict` |
| `GET` / `POST /orgs/:orgId/domains` | `org.settings` | `{ domain: hostname ≤ 253, joinMode: 'off' \| 'request' }`; ≤ 10 per company | `DomainDto[]` / `201 DomainDto` | `domain-not-allowed`, `limit-reached`, `conflict` |
| `PATCH` / `DELETE /orgs/:orgId/domains/:id` | `org.settings` | `{ joinMode }` | | |
| `GET /orgs/:orgId/join-requests` | `members.manage` | `?status&cursor&limit` | `Page<JoinRequestDto>` | |
| `POST /orgs/:orgId/join-requests/:id/approve` | `members.manage` | `{ roleId? }` (default Employee; escalation rule applies) | `MemberDto` | `not-found`, `conflict` |
| `POST /orgs/:orgId/join-requests/:id/decline` | `members.manage` | | 204 | |
| `GET /me/company-suggestions` | signed in | | `CompanySuggestionDto[]` (≤ 5) | |
| `POST /me/join-requests` | signed in; 10/hour per user | `{ orgId }` (must be one of your suggestions; checked on the server) | `201 MyJoinRequestDto` | `not-found`, `limit-reached` (5 pending), `conflict` (pending, or declined in the last 7 days) |
| `GET /me/join-requests`, `DELETE /me/join-requests/:id` | signed in | | | |
| `GET /meetings` | signed in (was `meetings.create`) | `+ view: 'mine' \| 'company'` (`all=true` still means `company`) | `Page<MeetingDto>` | `forbidden` (`company` without `meetings.manage_all`) |
| `GET /meetings/:id` | signed in, with access | | `MeetingDto` | `not-found` |
| `POST` / `PATCH /meetings` | unchanged | `+ invitees: email[] ≤ 500`, unique (a co-host in the list is dropped) | | `invalid-request` |

DTOs:
- `RoleDto`: `{ id, key, name, description, permissions, builtIn, editable, deletable, memberCount, updatedAt }`.
- `RoleRefDto`: `{ id, key, name }`.
- `MembershipDto` and `MeResponse`: add `roleRef` and `isOwner`. The legacy `role` field stays **one release**, worked out as owner, then `admin` if the key is admin, else `member`. That keeps a tab still running the previous bundle working, and it's removed with migration 0004.
- `MemberDto`: adds `roleRef`, `isOwner` and `emailVerified`.
- `InvitationDto` and `InvitationPreviewDto`: `roleRef` replaces `role`.
- `OrgDto`: adds `ownerless`.
- `MeetingDto`: adds `orgName`, `myRelation: 'organizer' | 'cohost' | 'invited' | 'manager'`, `invitees: InviteeDto[]` (only when `canManage`) and `inviteeCount`.
- `InviteeDto`: `{ email, userId, displayName }`.
- `JoinRequestDto`: `{ id, userId, displayName, email, emailVerified, status, createdAt }`.
- `CompanySuggestionDto`: `{ orgId, orgName, requestStatus }`.
- `DomainDto`: `{ id, domain, joinMode, verified, createdAt }`.

New error codes go in `API_ERROR_CODES` (`packages/contracts/src/api.ts:10-26`), `STATUS` (`services/api/src/lib/errors.ts:4-19`) and `KNOWN` in `packages/i18n/src/errors.ts`, with en and ar text:

| Code | HTTP | Note |
|---|---|---|
| `role-in-use` | 409 | |
| `limit-reached` | 409 | |
| `password-wrong` | 403 | Not 401, so the client doesn't treat it as an expired sign-in |
| `domain-not-allowed` | 400 | |

#### Meeting changes

**`GET /meetings` with `view=mine`** (the default) covers all your companies. It lists the meetings that aren't a personal room (as today, line 76) and where either:
- you are the owner or a co-host, **and** the meeting's org is one of your active memberships (a deactivated person loses their company meetings); or
- you're a linked invitee, in any org.

How it's built:
- A `UNION` of three indexed id sets (`meetings_owner_start_idx`, `meeting_hosts_user_idx`, the invitee user index), joined to `meetings` by primary key.
- Then the same upcoming and past filter and order as today (lines 66, 71, 77).
- `view=company` is today's `all=true`.
- `toDtos` (`services/api/src/lib/meeting-dto.ts:38-88`) loads defaults for each org, replacing the use of `rows[0]` at line 55.

**`load()`** for one meeting (today it requires the active org, `meetings.ts:51-58`) looks the meeting up by id. The same access rules apply, or `manage_all` in the meeting's org while that org is active; otherwise 404. `PATCH` and `DELETE` still require `canManage` (`meeting-dto.ts:33-35`).

**Invitee resolution** (`lib/invitees.ts`):
- An email is **linked** (`user_id` set) only if it belongs to an active member of the meeting's org, or of a company the organizer is an active member of. That covers personal-workspace meetings with colleagues.
- Every other email is stored unlinked. So the API never reveals whether an outside address has an account, and nobody can claim an invitation by registering someone else's unverified address.
- Changes are applied as a diff, so future RSVP data survives an edit.

**Join ticket** (`meetings.ts:191-203, 235-279`). `relation()` adds `invited`: one indexed lookup, done only when the caller isn't already host or co-host.
- **Passcode:** skipped for `member || invited` (line 247). The preview's `passcodeRequired` (line 221) follows the same rule.
- **Company only:** `whoCanJoin = 'company'` admits `member || invited`.
- **Lobby bypass:** `bypassLobby` (line 255) follows `lobbyBypass` in this order: `organizers` < `invited` < `company` < `everyone`. `invited` covers hosts and invitees. `company` also adds members.
- **Valkey policy:** unchanged. The DMeet server compares `lobbyBypass` only with `'everyone'` (`admission.ts:82`), and invitee changes never republish the policy.

### Permissions and security

| Action | Who (checked in the API) |
|---|---|
| See roles | `members.view`, `members.manage` or `roles.manage` |
| Create, edit, delete custom roles; edit Employee | `roles.manage`, only with permissions you hold (`canEditRole`). Admin is fixed. Employee can't be renamed or deleted. |
| Give someone a role, including Admin | `members.manage` + `canGrantRole`. Nobody grants a permission they lack, nobody moves someone who has more than they do, nobody changes their own role or status (as today, `orgs.ts:121`), and nobody touches the owner. |
| Change, deactivate or remove the owner | Nobody, including the owner. They transfer first. This replaces the "at least one owner" count (`orgs.ts:124-130`). |
| Transfer the seat | The owner only, to an active Admin, after re-entering their password. A conditional `UPDATE organizations SET owner_user_id = :to WHERE id = :org AND owner_user_id = :me`, then audit `org.owner_transferred`. The old owner keeps Admin. |
| Recover the seat | DMeet staff only: `npm run set-company-owner -w @dmeet/api -- <org-slug> <email> --reason "<ticket>"`, modelled on `services/api/src/scripts/grant-admin.ts`. It sets the target to Admin and writes audit `org.owner_recovered` with `actor_type 'support'`. There's no web endpoint, so a stolen platform session can't take over companies. |
| Domains | `org.settings`. Only the domain of the actor's own email, never one on `PUBLIC_EMAIL_DOMAINS` (gmail.com, outlook.com, hotmail.com, live.com, yahoo.com, icloud.com, proton.me, and so on). Platform admins skip the own-domain rule. |
| Join requests | Anyone signed in, only to companies suggested for their email domain (checked on the server). Approved by `members.manage`, with a role the approver could grant. |
| Invited meetings | Your own relation to the meeting; no permission needed. |

**Limits**

| Item | Limit |
|---|---|
| Role name | 1–40 characters, unique per company ignoring case |
| Reserved role names | Admin, Employee, Super admin, Owner, Platform admin, and their Arabic labels |
| Role description | ≤ 200 |
| Custom roles | 50 per company (Microsoft 100, Google 750) |
| Domains | 10 per company |
| Pending join requests | 5 per user, and 7 days after a decline before asking the same company again |
| Invitees | 500 per meeting (the `maxParticipants` ceiling, `settings.ts:30`) |
| Permissions per role | ≤ 50, so the list can grow with chat |

**Rate limits** (the global 300/min per IP stays, `services/api/src/app.ts:38`):

| Route | Limit |
|---|---|
| Owner transfer | 5/min per user |
| `POST /me/join-requests` | 10/hour per user |
| Role writes | 30/min per user |

**What a malicious client could try**
- **Escalation through a custom role.** Blocked by the subset rule and the no-self rule.
- **Editing your own role.** It can't add a permission you don't already hold.
- **Taking the seat.** Every path refuses an owner target, and the transfer is conditional and needs the password.
- **Guessed ids from another company.** Every query filters on `auth.orgId`, or on your own relation for meetings, and answers 404.
- **Registering as `ceo@acme.com`.** Without email verification:
  - Join requests still need an admin, who sees **"Email not verified"**. `emailVerified` comes from `users.email_verified_at`, which today is set only by invitation sign-up (`services/api/src/routes/auth.ts:32`).
  - **Pending invitations are not listed at sign-up in v1.** Anyone could register a victim's address first and accept their invitation, which today needs the secret link.
- **Outside invitees.** They're unlinked and get no privileges in v1.
- **Claiming another company's domain.** Only your own email's domain, and never a public mail domain.

**Privacy and retention**
- Invitee emails live with the meeting.
- The worker deletes **unlinked** invitee rows of meetings cancelled or over for more than **365 days**, the same period as session summaries.
- Audit metadata for invitees holds counts and user ids, never outside emails.
- Decided join requests are deleted **90 days** after `decided_at`, like invitations (`services/worker/src/retention.ts:40`).
- Add these rows to `docs/plan.md` "Data retention".

**Audit actions**
- `role.created`
- `role.updated` (`{ added, removed }`)
- `role.deleted` (`{ reassignedTo, moved }`)
- `member.role_changed` (`{ fromRoleId, toRoleId }`)
- `org.owner_transferred`, `org.owner_recovered`, `org.owner_assigned`
- `domain.added`, `domain.updated`, `domain.removed`
- `join_request.created`, `join_request.approved`, `join_request.declined`
- `meeting.invitees_changed` (`{ added, removed, linked }`)

### Scaling

This feature adds no live-meeting traffic: only API reads per request, and one lookup per join ticket.

| | 2-person call | 50-person meeting | 500-person meeting | Many meetings, several instances |
|---|---|---|---|---|
| Fan-out | None (no protocol change) | None | None | None |
| Join tickets | +1 indexed lookup for non-hosts | 50 × that | A join wave in about 1 minute adds about 500 short index lookups, small next to the existing `byCode`, `effectiveSettings` and `relation` queries | Any API instance answers (stateless) |
| Invitee writes | ≤ 2 rows | ≤ 50 | ≤ 500 rows in one transaction (diff) | |
| Valkey | No new keys; role edits never republish policies | | | Idempotency keys for role creates, as for meetings |
| DMeet server state and restart | Unchanged; roles never reach it | | | |
| StreamHub | None | | | |

**Permission check on each request**
- `resolveAuth` (`services/api/src/lib/auth.ts:104-130`) stays at **3 round trips**. The member query becomes one join, `org_members` ⋈ `org_roles` ⋈ `organizations`, through `org_members_org_user_uq` and two primary-key lookups.
- No cache. Role edits and deactivations must apply on the next request, as deactivation does today (`orgs.ts:143-149`), and permissions stay out of the JWT for the same reason.
- If p95 latency ever shows a problem, a 5-second in-process cache keyed by `(orgId, roleId)` can be added without changing an interface.

**At 10k employees**
- **Members list:** paged with prefix search. Today `orgs.ts:105-114` returns everyone, and the People page and the invitee picker can't hold 10k rows.
- **Role member counts:** a `count(*)` grouped by `role_id` on `org_members_role_idx`, about 1 ms.
- **Invited meetings:**
  - About 500 invitee rows per person per year, so 5M rows per year in total (about 0.5 GB with indexes).
  - One person's list reads hundreds to a few thousand ids from three index ranges, then sorts and pages them: milliseconds.
  - Offset pagination (`meetings.ts:63-64`) is fine for one person's list.
- **Hot rows:** none.
- **Inviting the whole company:** exceeds the 500 cap. It waits for groups and the calendar; `whoCanJoin = company` already admits everyone.

**Chat later**
- Adding chat permissions doesn't change any of this: the role row is still one `text[]`.
- Chat's per-message permission checks should resolve the role once per socket connection and refresh it on a `role.updated` or `member.role_changed` signal. They shouldn't resolve it per message. That's a note for the chat design.

### Client performance

- **Bundle:**
  - The Roles page is a new route (`app.roles.tsx`), split automatically by TanStack Router.
  - The permission editor and the invitee chips are built from `@/components/ui` primitives.
  - No new dependencies.
- **Re-renders:**
  - `useCan()` already selects only `me.permissions` (`packages/shared/src/auth/auth.tsx:60-63`).
  - `useIsOwner()` selects one field.
  - `portalPages(me)` stays memoized (`PortalLayout.tsx:70`).
  - Member rows share one `useRoles(orgId)` result.
- **Memory:** member pages of 50; at most 500 invitee chips.
- **React Native:** all rules, labels, page visibility and hooks live in `@dmeet/contracts` and `@dmeet/shared`, with no DOM. The SDK is untouched.
- **Phones:** no polling. The join-request count refreshes on focus.

### UI in DMeet's design

Behaviour comes from the research; the screens follow `apps/web/CLAUDE.md`. That means semantic tokens only, Lagoon `primary` and Coral `accent` on warm neutrals, the `components/ui` primitives, `animate-enter` with a stagger, the `lift` card utility, and `sheen` on primary buttons. All motion is off under reduced motion. Layouts are logical (`ms/me`), so Arabic mirrors.

- **Sidebar** (`apps/web/src/features/portal/nav.ts`):
  - Order: Meetings, *(Chat, reserved)*, Insights, People, Roles, Company, Audit log, Platform, Profile.
  - `PORTAL_PAGES` gets `roles` now. The `chat` slot is documented in `portal-access.ts` but not added until chat exists, so no empty tab ships.
  - Icons: Roles `KeyRound`; Platform keeps `ShieldCheck`.
- **Roles page:**
  - A list of `Card`s with `lift`, entering with `animate-enter`:
    - Admin shows a `Badge` "Built-in" and a lock `IconButton` with a tooltip;
    - Employee shows "Built-in";
    - custom roles show their member count as a `Badge`.
  - "New role" is the primary `Button` with `sheen`.
  - The editor is a `Dialog` with a `TextField` for name and description, then one section per permission area (from `PERMISSION_AREAS`). Each row is a `Switch` with a label and a hint in `Description`. A permission the editor doesn't hold is shown disabled, with a tooltip saying why.
  - Delete opens a `Dialog` with a `Select` for "Move people to", and a `bg-danger` confirm.
- **People page:**
  - The role menu (`Popover` + `Menu`) lists only roles the viewer may grant.
  - The owner's row carries a Coral `accent-soft` "Super admin" `Badge` and no menu.
  - Search is a `TextField` with a debounce.
  - Join requests sit in a section above the table: each row has an `Avatar`, name and email, a warning-tone `Badge` "Email not verified", and Approve (with a role `Select`) and Decline buttons.
- **Company page:**
  - A "Work email domains" `Card`: domain chips with a `SegmentedControl` for "Off" or "Ask to join".
  - A "Super admin" `Card`, shown only to the owner: "Transfer" opens a `Dialog` with an Admin `Select` and a password `TextField`.
  - An ownerless company shows a warning banner to admins.
- **Meetings page:**
  - Cards get a relation `Badge`: "Organizer" in primary-soft, "Co-host", or "Invited" in accent-soft. The company name appears as `Caption` when it isn't the active company.
  - The "Whole company" `Switch` stays.
  - A "Join your company" `Card` appears at the top when there are suggestions: the company name, an "Ask to join" primary button, then a "Request sent" state with `animate-live`'s dot.
- **Meeting form:** an "Invite people" field of chips, using the same pattern as co-hosts (`MeetingDialog.tsx:55,140`), with suggestions from the member search when the person has `members.view`. The lobby option adds "Organizers and invited people".
- **Sign-up:** after registering without a company, `RegisterPage.tsx` shows the "Join your company" card when there are suggestions; otherwise it goes straight to the portal.
- **Test ids:**
  - Roles and People: `roles-page`, `role-card`, `role-new`, `role-dialog`, `role-perm-<key>`, `role-save`, `role-delete`, `role-reassign`, `owner-badge`, `join-request-row`, `join-request-approve`, `members-search`.
  - Company: `domain-add`, `transfer-owner`, `transfer-password`.
  - Meetings: `meeting-invitees`, `meeting-relation`, `join-company-card`, `join-company-request`.
  - Add them to `apps/web/CLAUDE.md`'s list.

### Failure modes

- **Reconnect partway through a meeting:** unaffected. In-call roles come from the ticket.
- **Changes after a ticket is issued:** a removed invitee, or someone whose role was cut, keeps a valid ticket for up to 12 h (`joinTicketTtlSec`, `services/api/src/config.ts:69`), as with removing a co-host today. Cancelling still tombstones the code. Documented, not changed.
- **Late joiner:** nothing new.
- **The owner leaves:** deactivating or removing them is refused, so they transfer first. If they're gone, staff run `set-company-owner`. Admins keep the company running meanwhile.
- **No owner after migration:** `OrgDto.ownerless` turns on the banner. Everything else works.
- **Two admins at once:**
  - **The same member:** the `PATCH` sends `updatedAt`, and a stale edit gets `conflict`.
  - **Demoting each other:** both writes are allowed (they're equal) and both are audited. The owner can fix it.
  - **Editing a role:** the role row is locked with `SELECT … FOR UPDATE`, and the `updatedAt` check applies.
  - **Deleting a role during an assignment:** `ON DELETE RESTRICT` plus a count under the lock returns `role-in-use`.
- **Two transfers at once:** the conditional update lets exactly one win.
- **Valkey down:** only the role-create idempotency key needs it. That fails with a 5xx, as for meetings, and the unique name is a second guard. Join tickets behave as today.
- **PostgreSQL down:** the API fails as today. Live meetings continue.
- **Older clients:**
  - The SDK is untouched.
  - The previous web bundle keeps working through the legacy `role` field for one release.
  - Its `{ role }` bodies are stripped by zod, so an invitation defaults to Employee and a role change does nothing. That's lower privilege, never higher.
  - An older DMeet server ignores `lobbyBypass: 'invited'` safely.
- **Several owners at migration:** a deterministic rule, plus an audit row per company.

### Options considered (and the recommendation)

**Roles**

| | A. Fixed roles + an owner flag | **B. Per-company roles table, one role each, owner seat on the company** | C. Several roles per person |
|---|---|---|---|
| "Admins create roles" | No | Yes | Yes |
| Chat permissions later | New fixed roles needed | Add strings to the list | Add strings |
| Complexity | Low | Medium | High (union logic in every escalation check and the UI) |
| Similar to | Daily | Zoom, Slack | Google, Microsoft |
| Time | 2 days | About 1.5 weeks with the rest | +1 week |
| Way forward | Dead end | `role_id` can move to a join table later | |

**Recommend B.**

**Owner seat**
- A column, `organizations.owner_user_id`, guarantees "exactly one" by construction, and a transfer is a single conditional update.
- `org_members.is_owner` with a partial unique index needs two updates.
- A role with key `owner` needs a count check, the same kind of check as today's bug.

**Recommend the column.**

**Work-email sign-ups**

| | Invitation only (today) | **Invitation + domain join requests** | Verified-domain auto-join |
|---|---|---|---|
| Needs | Nothing | 2 tables | An email provider, email verification, a DNS check |
| Safe without verification | Yes | Yes (an admin decides) | No |

**Recommend the middle option now.** It reuses `org_domains` for auto-join later.

**Invited meetings**
- One option lists the active company only.
- The other lists **"My meetings" across all your companies and invitations**.

**Recommend the second.** An invitation is personal, so you shouldn't have to switch company to find it.

**Deferred, and why:**
- Verified domains, auto-join and listing invitations at sign-up need email verification.
- Admin-requested ownership with auto-transfer: the owner would never hear about it without email.
- RSVP, a calendar view and invitation emails belong to the calendar phase.
- Groups and "invite the whole company" belong to the enterprise phase.
- Role scope by department.
- All chat permissions: only the slot is designed now.

### Build plan

Layer order comes from CLAUDE.md. There is no protocol, server or SDK step.

1. **Contracts**
   - `packages/contracts/src/roles.ts`:
     - `roles.manage`;
     - `PERMISSION_AREAS`, `COMPANY_PERMISSIONS`, `BUILT_IN_ROLES`, `ADMIN_PERMISSIONS`, `EMPLOYEE_DEFAULT_PERMISSIONS`, `NEW_PERMISSION_DEFAULTS`;
     - `permissionsFor`, `canGrantRole`, `canEditRole`;
     - `PUBLIC_EMAIL_DOMAINS` and `RESERVED_ROLE_NAMES`;
     - `PLATFORM_ROLES = ['none', 'platform_admin']`;
     - remove `ORG_ROLES` and `canAssignRole`, keeping a `LegacyOrgRole` type for one release.
   - `packages/contracts/src/api.ts`: the new schemas and DTOs, `listMeetingsQuery.view`, and the four error codes.
   - `packages/contracts/src/settings.ts`: `lobbyBypass` gains `invited`.
2. **Database**
   - `packages/db/src/schema.ts`.
   - `npm run db:generate`, then append the backfill to `packages/db/drizzle/0003_roles_owner_invitees.sql`.
   - Check it on a copy of the dev database: several owners, a guest, a personal workspace, and a platform admin.
3. **API core**
   - `services/api/src/lib/auth.ts`:
     - `AuthContext` becomes `{ member, roleRef, isOwner, permissions }`;
     - one joined query;
     - `requireOrg` no longer needs `role`.
   - `services/api/src/lib/me.ts`: `roleRef`, `isOwner`, and the legacy `role`.
   - New `services/api/src/lib/company.ts`: `createCompany(tx, userId, name)` creates the org, its two roles, the seat and the Admin membership. Used by `routes/orgs.ts:62-78` and `routes/auth.ts:44-51`.
   - `services/api/src/lib/personal-workspace.ts`: sets `owner_user_id`; `role_id` stays null.
   - `services/api/src/lib/errors.ts`.
   - `services/api/src/scripts/grant-admin.ts`: the `platform_admin` value.
4. **API routes**
   - New `services/api/src/routes/roles.ts`.
   - New `services/api/src/routes/members.ts`: members, invitations and the transfer, moved out of `orgs.ts`. `orgs.ts` keeps company, audit and platform, so each file stays under about 400 lines.
   - New `services/api/src/routes/join-requests.ts`: suggestions, requests and domains.
   - Register them in `services/api/src/app.ts`.
   - New `services/api/src/lib/idempotency.ts`, lifted from `meetings.ts:94-106`.
5. **API meetings**
   - New `services/api/src/lib/invitees.ts`.
   - `services/api/src/routes/meetings.ts`: list `view`, `load()` access, `relation().invited`, the passcode, company-only and lobby rules, and a pure `joinDecision()` for tests.
   - `services/api/src/lib/meeting-dto.ts`.
   - `services/api/src/lib/meeting-update.ts`: the invitee diff goes in the same transaction as the co-host change.
6. **Recovery script:** `services/api/src/scripts/set-company-owner.ts`, plus an npm script in `services/api/package.json`.
7. **Worker:** `services/worker/src/retention.ts`, two batched deletes.
8. **API client** (`packages/api-client/src/index.ts`):
   - roles: `roles`, `createRole`, `updateRole`, `deleteRole`;
   - ownership: `transferOwnership`;
   - domains: `domains`, `addDomain`, `updateDomain`, `removeDomain`;
   - join requests, admin side: `joinRequests`, `approveJoinRequest`, `declineJoinRequest`;
   - join requests, your side: `companySuggestions`, `myJoinRequests`, `requestToJoin`, `cancelJoinRequest`;
   - changed signatures: `members(orgId, { q, cursor })` and `meetings(scope, view, page)`.
9. **Shared**
   - `packages/shared/src/lib/portal-access.ts`:
     - `roles` is shown for a company with `roles.manage`;
     - `meetings` whenever `me` exists, which fixes the guest 403 (today line 15);
     - `people` needs a company and `members.view` or `members.manage`;
     - a comment documents the future `chat` slot.
   - New `packages/shared/src/lib/role-label.ts`.
   - `packages/shared/src/auth/auth.tsx`: `useIsOwner()`.
   - `packages/shared/src/data/queries.ts`:
     - `queryKeys` gains `roles`, `joinRequests`, `domains`, `companySuggestions` and `myJoinRequests`, each with its hooks;
     - `useMembers` becomes paged with search;
     - `useMeetings(scope, view)`.
   - Exports in `packages/shared/src/index.ts`.
10. **Web** (follows "UI in DMeet's design" above)
    - `nav.ts`.
    - `routes/app.roles.tsx` + `features/portal/admin/RolesPage.tsx` (+ `RoleDialog.tsx`).
    - `PeoplePage.tsx`: the role menu replaces lines 71–72, plus join requests and search. Split `JoinRequests.tsx` out of it.
    - `CompanyPage.tsx`: the domains and Super admin cards.
    - `MeetingDialog.tsx` and `features/meeting-setup/MeetingOptionsForm.tsx`.
    - `MeetingsPage.tsx`.
    - New `features/portal/meetings/JoinCompanyCard.tsx`.
    - `RegisterPage.tsx`.
    - `PortalLayout.tsx:119-124`.
    - `InvitePage.tsx:39`.
    - The new test ids in `apps/web/CLAUDE.md`.
11. **i18n** (`packages/i18n/src/locales/en.json` + `ar.json`):
    - roles: `roles.owner` ("Super admin" / "المسؤول الأعلى"), `roles.employee` and `roles.platformAdmin`;
    - permission labels: `permissionAreas.*`, and `permissions.<key>.label` and `.hint`;
    - new screens: `rolesPage.*`, `joinRequests.*`, `domains.*`, `ownership.*` and `invitees.*`;
    - meetings: `meetingOptions.lobbyBypassOption.invited` and `meetings.relation.*`;
    - the four `errors.*` keys, also registered in `packages/i18n/src/errors.ts`.
12. **Docs**
    - `docs/features.md` (the Accounts section).
    - `docs/plan.md`:
      - Decisions rows: the one-role model and owner seat, the platform rename, invitees and `invited` bypass, join requests before verification, and "chat permissions join the same list";
      - retention rows;
      - migration 0004 as a next-release step.
    - `docs/backend/plan.md` §8.
    - `docs/start-locally.md` (`set-company-owner`).

### Test plan

**Unit tests**

`services/api/test/roles.test.ts` (rewritten):
- `permissionsFor`:
  - the owner gets every permission except `platform.view`;
  - Admin also gets a permission added later;
  - Employee gets its stored list, with unknown strings and `platform.view` dropped;
  - `platform_admin` adds `platform.view`.
- `canGrantRole`:
  - an admin may grant any role;
  - someone without `insights.view_all` can neither grant a role that has it nor move a person who has it;
  - nobody can change themselves or the owner.
- `canEditRole`:
  - Admin is locked;
  - Employee can be edited within your own permissions.
- Every `COMPANY_PERMISSIONS` entry belongs to exactly one `PERMISSION_AREAS` area. This guards future chat entries.
- Reserved names and public domains are refused.

`services/api/test/invitees.test.ts` (new):
- the diff;
- co-hosts dropped from invitees;
- unique, lower-cased emails;
- the 500 cap.

`services/api/test/meeting-access.test.ts` (new), on `joinDecision`:
- an invitee skips the passcode;
- `company` admits invitees;
- the four `lobbyBypass` values.

`packages/shared/test/helpers.test.ts`:
- a member with no permissions (an old guest) sees Meetings and Profile, and no People;
- Employee sees Meetings, Insights, People and Profile;
- Admin also sees Roles, Company and Audit;
- a personal workspace has no People, Roles or Audit;
- `roleLabel`.

**Migration check** (scripted, not in CI). Load a fixture with:
- 2 owners, with the creator deactivated;
- an admins-only company;
- a guest;
- a pending owner invitation;
- a platform admin.

Run 0003 twice, then assert: one seat per company by the rule, the audit rows, the role ids, and `platform_admin`.

**Browser test** (`tests/e2e/portal.test.mjs`), added after the invitation and guest steps (around lines 335–356):
1. The owner's People page shows `owner-badge` on themselves and no role menu on that row.
2. Roles page:
   1. Admin is locked and Employee is there.
   2. Create "Team lead" with `meetings.create` and `insights.view_all`.
   3. Screenshots `portal-roles` in light, dark and Arabic, with axe.
3. The owner makes the member an Admin. After a reload, the member sees Roles, Company and Audit. Through the API, the member's PATCH of the owner's role → 403, and a transfer → 403.
4. A user holding "Team lead" (no `roles.manage`) gets 403 on `POST /roles`.
5. Deleting "Team lead" while someone holds it → `role-in-use`. With `reassignTo` set to Employee → 204, and the user is now an Employee.
6. The migrated guest (a "Guest" role with no permissions) sees the Meetings tab, the list loads (the bug fix), and there's no People tab.
7. Domains and join requests:
   1. The owner adds an `acme.test`-style domain in "Ask to join" mode. `gmail.com` → `domain-not-allowed`.
   2. A new `new@acme.test` registers without a company and sees `join-company-card`, then asks to join.
   3. The owner sees the request with "Email not verified" and approves it as Employee.
   4. The new user can switch to the company.
8. Invitees:
   1. The owner schedules a passcode meeting with the employee and `outsider@example.com` as invitees.
   2. With their personal workspace active, the employee sees it with the "Invited" badge.
   3. The employee's link asks for no passcode and, with `invited` bypass, skips the waiting room.
   4. An account registered as `outsider@example.com` doesn't see it and is asked for the passcode.
9. Transfer:
   1. A wrong password → `password-wrong`.
   2. The right one moves the badge, and the old owner is now an Admin.
   3. The audit log has `org.owner_transferred`.
10. The Arabic step adds `portal-roles-ar`.

**Performance** (a seed script under `tests/perf/`, run by hand: 10k members, 50 roles, 5M invitee rows):
- `EXPLAIN ANALYZE` of `GET /meetings?view=mine` for a heavy user is under 20 ms, with no sequential scan on `meeting_hosts`.
- `resolveAuth` p95 is under 3 ms (the API's `/metrics` histogram).
- `GET /members?q=` is under 15 ms.
- A burst of 500 join tickets stays within 10% of the baseline.

### Open questions

The user hasn't answered these yet. Each has a default that the design already uses; please confirm or change it.

1. **Name of the top seat.** The UI says "Super admin" (المسؤول الأعلى), the code says `owner`, and DMeet staff become `platform_admin` ("Platform admin"). Why: it's the user's word, and the rename removes the one clash.
2. **Transfer.** Only the owner can transfer, only to an existing Admin, and with their password. The old owner becomes an Admin. Why: the heir is already trusted, and a stolen session can't give the company away.
3. **Recovery.** DMeet staff run `set-company-owner` with a written reason, and it's audited. An admin request with automatic transfer after 7 days comes once email works. Why: without email the owner would never see the request.
4. **One role per person.** Default yes. Why: simple escalation rules and UI; several roles per person can come later.
5. **Can the built-in roles be edited?** Admin is fixed. Employee's permissions can be edited, but it can't be renamed or deleted. Why: no lockout, and company rules differ.
6. **Who creates roles and makes admins.** The owner and anyone with `roles.manage`, only with permissions they hold. Anyone with `members.manage` gives roles within their own permissions, so **admins can make and remove other admins**, but never the owner. The alternative is that only the Super admin grants or removes Admin.
7. **Deleting a role people hold.** Refused unless the admin picks where to move them, and the move is audited.
8. **Guest.** New companies get only Admin and Employee. Existing guests move to a custom "Guest" role with no permissions.
9. **Employee's default tabs.** As today's member: Meetings, People (read-only), Insights (own meetings) and Profile. Admins also see Roles, Company and Audit log. An admin can make Employee stricter.
10. **Work-email sign-ups.** For v1: a personal workspace and room, plus "ask to join" for companies that listed your domain, approved by an admin who sees "Email not verified". Pending invitations at sign-up and automatic join wait for email verification. Is it acceptable that the invitation link stays the only automatic path until then?
11. **Domain rule.** An admin may add only their own email's domain, never a public mail domain, up to 10. The alternative is any domain, approved by DMeet staff.
12. **Invited meetings.** "My meetings" lists everything across all your companies, with the company name shown. The whole-company view stays per active company.
13. **What invitees get.** Linked colleagues skip the passcode, may join "company only" meetings, and skip the waiting room with the new "Organizers and invited people" option or a wider one. Outside invitees are recorded only, with no email and no privileges, until email verification and sending exist.
14. **Invitee cap.** 500 per meeting. Inviting the whole company waits for groups and the calendar.
15. **Chat permissions.** None are built now. When chat comes, its company-wide permissions (for example `channels.create`, `channels.manage`) join the same list under a "Chat" area and go to Admin automatically. Each new one is marked for whether Employee gets it by default. Per-channel roles stay in the chat feature. Confirm this split.

### Answers (2026-12-09)

The user approved the design with every default in Open questions. They chose:

- **Who makes Admins:** the Super admin and Admins can both promote and demote Admins. Nobody can change the Super admin.
- **Joining a company for now:** "Ask to join" when the company has listed its email domain, approved by an Admin, plus invitation links. Joining automatically by domain waits for email verification.
- **Employee tabs:** Meetings (your own, co-hosted and invited), People (read-only), Insights for your own meetings, and Profile. Admins can change this by editing the Employee role.
- **Everything else:** the defaults stand, including:
  - one role per person;
  - Admin is fixed, and Employee can be edited but not renamed or deleted;
  - a role in use can't be deleted until its people are moved;
  - the Super admin can be transferred only to an Admin, with a password;
  - only DMeet staff can recover a company for now;
  - invited meetings show across all companies;
  - at most 500 invitees per meeting.

## Built (2026-12-09)

Built as designed, in the build plan's order. Where it differs, or where the design left a detail open:

- **Migration 0004** (dropping `org_members.role` and `org_invitations.role`) is written in `packages/db/next/0004_drop_legacy_roles.sql`, outside `packages/db/drizzle`, so `db:migrate` can't apply it by accident. Next release: move it in and run `db:generate`. Until then the API still writes the legacy `role` (`legacyRole()`), so this release can be rolled back.
- **Migration check:** `packages/db/scripts/check-migration-0003.ts` loads the fixture from the test plan into a scratch database (`dmeet_mcheck`, created as the `postgres` user in WSL, because the `dmeet` user can't create databases), runs 0003 twice and checks the seats, audit rows, role ids and `platform_admin`. On the dev database a second `db:migrate` and a second run of the backfill left the data unchanged.
- **Legacy `role` on the DTOs:** kept on `MemberDto` as well as on memberships, for one release, like the column.
- **Employee:** its permissions are editable, but its name and description aren't (both are shown translated).
- **Deactivating someone** follows the same rule as changing their role: only if you could give their role.
- **Deleting a role** also moves its open invitations, to the role chosen in `reassignTo`, or Employee when nobody holds it.
- **Transfer dialog:** lists the Admins on the first page of the directory (50 people, sorted by name). In a bigger company an Admin further down the list doesn't appear there yet (a search or a role filter on `GET /members` would fix it); the API accepts any active Admin.
- **`GET /me/join-requests`** returns your latest 50 with no cursor (`check.sh` flags it as LOOK F18). Pending requests are capped at 5 and a decline blocks asking again for 7 days, so a person has few.
- **Invitees** are linked to an account only when they're added. A colleague who joins the company later stays an outside invitee until the meeting is saved again with them.
- **"Show the whole company's meetings"** is shown only while a company is active, because "My meetings" already spans every workspace.
- **`.claude/skills/dmeet-review/check.sh`:** the "every company route checks access" rule now also accepts `activeCompany(req`. That helper calls `requireCompany`, which calls `requireOrg`.
- **Not built:** the performance seed under `tests/perf/` (10k members, 50 roles, 5M invitee rows, `EXPLAIN ANALYZE` of `view=mine`). The indexes it would check are in 0003 (`meeting_hosts_user_idx`, `meeting_invitees` on `user_id`, `org_members_role_idx`).
