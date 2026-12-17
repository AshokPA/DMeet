# Passwords and email

Status: built (2026-12-17)

Request: change password, forgot password, and real email sending.

**Decision (user, 2026-12-17): start by sending from an ordinary mailbox over SMTP, and switch to an own domain later.** The switch should need new settings only, not new code. The email research below is weighted to that.

External pages were read on 2026-12-17. "(search summary)" means the fact came from a search engine's summary of the linked page, not from reading the page itself. Re-check those before relying on an exact number.

## Research

### Daily

Daily's end users have no accounts. Only the developer dashboard does.

- The dashboard's Account page holds your name, email and password. The docs don't explain how to change the password. ([Using the Daily Dashboard](https://docs.daily.co/docs/guides/architecture-and-monitoring/experiment-in-the-dashboard))
- Changing the email sends a confirmation link, and the change applies once it is clicked. People who sign in with Google or SSO can't change it in Daily. (same page)
- Password sign-in to an account that has no password (Google or SSO) answers "Invalid email or password", not a special error. ([Changelog, June 2026](https://docs.daily.co/changelog#june-24-2026), search summary)
- **Not found:** the forgot-password flow, link lifetime, password rules, effect on other sessions, confirmation email, forced change.
- **SDK / API shape:** none. `daily-js` has no password or account methods (from general knowledge, not checked).

### Zoom

**Change password** ([Managing your password](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061483)):
- Web portal > Profile > Sign-In Password > Edit. Enter the old password, then the new one twice.
- The option is missing for accounts made with Google, Apple or Facebook.
- Rules: 8 to 99 characters, at least one letter and one number, upper and lower case, no single repeated character, no consecutive sequence, no spaces.
- Effect of a self-service change on other devices: not found.

**Forgot password** ([Resetting your forgotten Zoom password](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062436)):
1. Enter your email or phone number on the forgot-password page.
2. Enter the verification code sent by email or SMS.
3. Enter the new password twice and save. Zoom sends a confirmation email.
4. Sign in with the new password, so there is no automatic sign-in.

- The same article also describes reset links: valid for 24 hours, or until you ask for another. Only the newest email works.
- Sessions signed out after a reset: not stated. What the page says for an unknown email: not found.

**Devices:** "Sign me out of all sessions" exists, and it doesn't end active meetings. ([Managing signed-in devices and sessions](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0077145), search summary)

**Admins:**
- An admin can set a member's password, which signs that person out of all devices. They can't do it for owners or other admins. ([Managing user passwords and locked accounts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066204))
- Too many wrong passwords locks the account, and an admin can unlock it. The threshold isn't stated. (same page)
- Policy options: minimum length 8 to 14, no reuse of the last 3 to 12 passwords, expiry after 30 to 120 days, change at first sign-in, weak-password detection, 3 to 8 changes per 24 hours. ([Changing account security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064901))
- If Zoom detects compromised credentials, it signs the user out everywhere and requires a reset. ([Receiving a compromised account notification](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059571), search summary)

**Video SDK:** no end-user accounts, so no password API (see [invite-only-registration.md](invite-only-registration.md)).

### Google Meet (Google Account and Workspace)

**Change password** ([Change or reset your password](https://support.google.com/accounts/answer/41078?hl=en)):
- Security & sign-in > Password. Google may ask you to sign in again first, then you enter the new one.
- Afterwards you are signed out everywhere **except** devices you use to verify it's you, some devices with third-party apps you gave access, and home devices you gave access.

**Forgot password:** account recovery with verification questions and an emailed message, not a plain reset link (same page). Lifetime of the emailed code: not found.

**Rules** ([Create a strong password](https://support.google.com/accounts/answer/32040?hl=en)): 12 characters recommended. Very weak passwords and passwords used before on the account are refused.

**Workspace admins:**
- Policy per unit: minimum length between 8 and 100, "enforce strong password" refuses common and breached ones, optional enforcement at next sign-in, expiry **off** by default. ([Password requirements](https://knowledge.workspace.google.com/admin/users/enforce-and-monitor-password-requirements-for-users))
- An admin can reset a password, require a change at next sign-in, and reset sign-in cookies. A password reset alone doesn't end sessions; resetting the cookies does (Gmail can take up to an hour). ([Manage a user's security settings](https://knowledge.workspace.google.com/admin/security/manage-a-users-security-settings))

### Security guidance (OWASP and NIST)

**Forgot password** ([OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)):

| Topic | Guidance |
|---|---|
| Account discovery | Same message for existing and unknown accounts, in a consistent time |
| Token | Secure random, long enough, single use, expires, stored securely |
| Rate limits | On requests (per account) and on guessing tokens |
| Link address | Never built from the `Host` header; use a fixed or allow-listed domain |
| Referrer | `no-referrer` on the reset page |
| Sign-in | Don't sign the person in automatically |
| Sessions | End existing sessions, or ask whether to |
| Email after | Tell them the password was reset; never include the password |

**Changing and checking** ([OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)):
- Needs an active session **and** the current password.
- Minimum 8 characters with MFA, 15 without. Maximum at least 64.
- No composition rules; allow all characters, including Unicode and spaces.
- Block common and breached passwords.
- Count failed sign-ins per **account**, not only per IP.

**Storage** ([OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)): argon2id with at least 19 MiB, 2 passes, 1 lane. Re-hash at the next sign-in when the cost is raised.

**NIST SP 800-63B-4** ([text](https://pages.nist.gov/800-63-4/sp800-63b.html)):
- At least **15 characters when the password is the only factor**, 8 when used with a second one. Allow at least 64.
- No composition rules and no periodic change. Force a change when there is evidence of compromise.
- Check new passwords against a blocklist, and give the reason for a refusal. Allow paste.
- At most 100 failed attempts in a row per account.
- Recovery codes sent by email last at most **24 hours**. Every recovery triggers a notification that says what to do if it wasn't you.

Neither source gives a short reset lifetime. 30 to 60 minutes is common practice (from general knowledge, not checked).

**Breached-password lists:** the Pwned Passwords range API is free, has no rate limit and needs no key. Only the first 5 characters of a SHA-1 hash leave the server. ([API docs](https://haveibeenpwned.com/API/v3)) An offline list in the API avoids the outside call.

### Sending from an ordinary mailbox (stage 1)

**Can it still be done with a username and password?**

| | Personal Gmail | Google Workspace mailbox | Outlook.com (personal) | Microsoft 365 mailbox |
|---|---|---|---|---|
| Works with plain SMTP today | **Yes, with an app password** | **Yes, with an app password** | **No** | Yes, but ending |
| Detail | Needs 2-Step Verification. Missing with security-key-only 2SV, Advanced Protection, or a work or school account ([App passwords](https://support.google.com/accounts/answer/185833?hl=en)) | Password-only access ended 1 May 2025; OAuth or an app password is required ([Less secure apps](https://knowledge.workspace.google.com/admin/sync/transition-from-less-secure-apps-to-oauth), search summary). The admin may block app passwords | Basic auth ended 16 Sept 2024 ([Microsoft](https://techcommunity.microsoft.com/blog/outlook/keeping-our-outlook-personal-email-users-safe-reinforcing-our-commitment-to-secu/4164184)); app passwords are refused too (community answers, not official). OAuth only | See the dates below. Not compatible with Security defaults ([setup guide](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/how-to-set-up-a-multifunction-device-or-application-to-send-email-using-microsoft-365-or-office-365)) |
| Server and ports | `smtp.gmail.com`, 465 (TLS) or 587 (STARTTLS) ([Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp)) | Same | `smtp-mail.outlook.com`, 587 (community answers, not official) | `smtp.office365.com`, 587; not 465 (setup guide) |
| Daily limit | 500 emails a day ([Gmail limits](https://support.google.com/mail/answer/22839?hl=en)); Nodemailer says 500 **recipients** per rolling 24 h ([guide](https://nodemailer.com/guides/using-gmail), search summary) | 2,000 messages a day; 500 on a trial ([limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace), updated 2026-12-10) | 5,000 recipients, 1,000 of them new contacts, for Microsoft 365 subscribers; lower for others and for new accounts ([limits](https://support.microsoft.com/en-us/office/sending-limits-in-outlook-com-279ee200-594c-40f0-9ec8-bb6af7735c2e), search summary) | 10,000 recipients a day, 30 messages a minute (setup guide) |
| Recipients per message | 100 over SMTP | 100 over SMTP | 500 (subscribers) | Not checked |
| Going over | Blocked for 1 to 24 hours | Blocked up to 24 hours; the account may be suspended | Not found | Not checked |

**Microsoft 365 dates.** Microsoft's own posts disagree, so check before choosing it:
- The newest post (16 Dec 2026) says basic auth for SMTP is turned off by default in a gradual rollout from **the end of January 2027**. An admin can exempt up to 50 mailboxes, until **31 March 2027**. ([Reminder](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078))
- The January 2026 post gave the end of December 2026, with the final removal date to be announced in the second half of 2027. ([Updated timeline](https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835), search summary)
- The original post still shows a full stop on 30 April 2026. ([Original](https://techcommunity.microsoft.com/blog/exchange/exchange-online-to-retire-basic-auth-for-client-submission-smtp-auth/4114750))

**Conclusion: use a Gmail or Google Workspace mailbox with an app password.** Outlook.com would need OAuth code, and Microsoft 365 would work for only a few months.

**App password details:**
- 16 characters. **Changing the Google account's password revokes every app password**, so email stops until a new one is set. ([App passwords](https://support.google.com/accounts/answer/185833?hl=en))
- Google says app passwords "aren't recommended" and are unnecessary in most cases (same page). No end date was found.
- It gives access to the whole mailbox, not only sending (from general knowledge, not checked). Use a mailbox made for DMeet, not a person's own.

**From address and name:**
- Gmail silently replaces a different From address with the signed-in account's address. Another address must first be added and verified as an alias or "Send mail as". ([Nodemailer guide](https://nodemailer.com/guides/using-gmail), search summary; [Send from a different address](https://support.google.com/mail/answer/22370?hl=en))
- The display name can be set freely, for example "DMeet" (from general knowledge, not checked). `Reply-To` can be set.
- Microsoft 365 sends as the signed-in mailbox, or as another one with Send As permission (setup guide).

**From the Google Cloud VM:** outbound port 25 to the internet is blocked; 587 and 465 are not restricted. ([Sending email from an instance](https://docs.cloud.google.com/compute/docs/tutorials/sending-mail)) Google may challenge a first sign-in from a data-centre address (from general knowledge, not checked), so send a test email from the VM at setup.

**Deliverability and terms:**
- Mail sent through Gmail's own servers with the Gmail address as From passes SPF and DKIM for that address (from general knowledge, not checked). No DNS work is needed in stage 1.
- Gmail's rules for all senders: SPF or DKIM, TLS, a spam rate under 0.3%, and no impersonating Gmail From addresses. One-click unsubscribe is only for marketing and subscribed mail. ([Sender guidelines](https://support.google.com/a/answer/81126?hl=en))
- Gmail's policies forbid spam and unsolicited commercial mail, and automation that misleads people. Low-volume account email isn't forbidden in the text. ([Program Policies](https://support.google.com/mail/answer/16734397))
- Many sent messages that bounce can block sending for 24 hours ([Gmail limits](https://support.google.com/mail/answer/22839?hl=en)).
- A free-mail sender asking someone to set a password looks like phishing to some filters and people (from general knowledge, not checked). This is the main reason to move to an own domain.

**What 500 a day means for DMeet:** a meeting can have 500 invitees, so **one large meeting invitation can use the whole day** and block password resets. Security email must go first, and meeting email needs its own cap.

### Moving to an own domain (stage 2)

**A DuckDNS name can't be the sending domain.**
- Its API sets A, AAAA and one TXT value, and that TXT "will apply to all sub-subdomains". ([Spec](https://www.duckdns.org/spec.jsp)) SPF, DKIM and DMARC need different TXT values on different names, so one shared value can't serve them (our conclusion from the spec).
- The MX record is always the same as the A record. ([FAQ](https://www.duckdns.org/faqs.jsp)) Setting a CNAME or another MX: not documented.
- Resend refuses shared or public domains outright. ([Domains](https://resend.com/docs/dashboard/domains/introduction))

**Keeping the mailbox address with a provider isn't a way out.** Brevo swaps free-mail senders for a compliant address of its own ([FAQ](https://help.brevo.com/hc/en-us/articles/17286219877778-FAQs-About-domain-authentication-Brevo-code-DKIM-DMARC), search summary), and Gmail's guidelines forbid impersonating Gmail From addresses. Amazon SES accepts a single verified address, but a Gmail From sent by SES has the same alignment problem.

**What changes at the switch:**

| Step | Where |
|---|---|
| Buy a domain, or use a subdomain of one you own, such as `mail.example.com` | Registrar |
| Add the provider's SPF, DKIM and (usually) bounce MX records, then a DMARC record starting at `p=none` | DNS |
| Change host, port, user, password, From address and Reply-To | Server settings |
| Restart the worker and send a test email | VM |
| Optional later: provider webhooks for bounces and complaints | Code |

So the sender should read everything from settings and speak plain SMTP. Every provider below offers SMTP. The web app can stay on its DuckDNS name; links then point to a different domain than the sender, which is allowed but less trusted.

**Providers, short comparison** (all need a verified domain):

| | Free | First paid tier | Checked |
|---|---|---|---|
| [Resend](https://resend.com/pricing) | 3,000 a month, 100 a day | $20 for 50,000 | Official page |
| [Amazon SES](https://aws.amazon.com/ses/pricing/) | Credits for new AWS customers; new accounts can send only to verified addresses, 200 a day, until [approved](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) | $0.10 per 1,000 | Official page |
| [Postmark](https://postmarkapp.com/pricing) | 100 a month | $15 for 10,000 | Official page |
| [Mailgun](https://www.mailgun.com/pricing/) | 3,000 a month, 100 a day | $15 for 10,000 | Official page |
| [Brevo](https://www.brevo.com/free-smtp-server/) | 300 a day | $9 for 5,000 | Search summary only; the pricing page didn't load |
| [SendGrid](https://www.twilio.com/en-us/products/email-api/pricing) | 100 a day for 60 days, then paid | $19.95 | Search summary only |

**SMTP or provider API:** SMTP keeps one code path for the mailbox, every provider and the local mail catcher. An API adds webhooks and idempotency, but ties the code to one company. Resend also takes an idempotency key as an email header over SMTP ([docs](https://resend.com/docs/dashboard/emails/idempotency-keys)), so SMTP gives up little.

### Sending reliably

- **Duplicates:** SMTP has no idempotency. If the connection drops after the server accepted the message, a retry sends it twice. Harmless for a reset link, as long as both copies carry the same link.
- **Retries:** temporary failures (4xx, timeouts) should be retried; permanent ones (5xx, bad address) should not. A wrong app password or a spent daily limit fails every message, so it should raise an alert, not burn through each job's attempts.
- **Bounces and complaints:** with a mailbox, bounces arrive as emails in that mailbox and nothing is reported to DMeet. Only refusals during the SMTP conversation are visible. Someone has to read that mailbox.
- **Nodemailer** ([SMTP options](https://nodemailer.com/smtp)): `requireTLS` refuses an unencrypted connection, `verify()` tests the sign-in without sending, and the default timeouts are long (2 minutes to connect, 10 minutes idle). Pooled mode has `rateLimit` ([pooled](http://nodemailer.com/smtp/pooled), search summary).
- **Local development:** [Mailpit](https://mailpit.axllent.org/docs/) is a single program that catches every email. SMTP on 1025, web page on 8025, and a REST API that browser tests can read. ([Ports](https://mailpit.axllent.org/docs/configuration/runtime-options/)) It listens on all addresses by default, so bind it to localhost.

### Comparison

| | Daily | Zoom | Google |
|---|---|---|---|
| Who can change it | Dashboard users only | Anyone with a Zoom password | Anyone |
| Current password needed | Not found | Yes | May ask you to sign in again |
| Forgot password | Not found | Emailed code (or link) | Account recovery |
| Lifetime | Not found | 24 h; the newest replaces older ones | Not found |
| Signed in after a reset | Not found | No, sign in again | Not found |
| Other devices after a change | Not found | Self-service: not found. Admin change: all signed out | Signed out, with a few exceptions |
| Confirmation email | Not found | Yes after a reset | Not found |
| Minimum length | Not found | 8 (admins can raise it to 14) | 12 recommended; Workspace minimum 8 |
| Composition rules | Not found | Yes | No, strength check instead |
| Admin sets or forces a password | Not found | Yes | Yes |
| Plans | n/a | Not stated | Workspace for the admin controls |

### What DMeet has today

**Not built:** there is no change-password or forgot-password route, page or client method, and no email is sent. `docs/feature-gaps.md:64` and `docs/plan.md:163` list them. `docs/backend/plan.md:879` already names `POST /auth/password/forgot` and `/auth/password/reset`, and lines 267-268 plan a `verification_tokens` table with `purpose = reset_password`.

**Passwords**
- argon2id at the library default, 19 MiB and 2 passes, which meets OWASP (`services/api/src/lib/crypto.ts:13-15`). `fakeVerify()` spends the same time for unknown emails. No re-hash on sign-in.
- 8 to 128 characters, no composition rule, **no blocklist** (`packages/contracts/src/api.ts:49`). The same minimum is repeated in `RegisterPage.tsx:84` and the texts `auth.passwordHint` and `auth.passwordShort`.
- Stored in `auth_accounts.password_hash`, one row per sign-in method (`packages/db/src/schema.ts:41-54`). There is no "password changed at".
- Re-entering the current password already exists for the Super admin transfer: `PASSWORD_CONFIRM_WRONG` (10104, 403) at 5 tries a minute per person (`services/api/src/routes/members.ts:168-173`).

**Sessions**
- One `auth_sessions` row per device. Refresh tokens are random, stored hashed, last 30 days, rotate on use, and reuse revokes the session (`services/api/src/lib/auth.ts:66-120`). Access tokens last 15 minutes.
- **Revoking works at once:** every signed-in request checks `revoked_at` (`auth.ts:136-140`), so a reset can end every session immediately. `revoke_reason` is free text.
- The device list and "sign out this device" exist (`services/api/src/routes/me.ts:42-69`). "Sign out all others" doesn't.
- **A live meeting isn't affected:** join tickets last 12 hours (`services/api/src/config.ts:76`) and the DMeet server never asks the API about sessions.

**Link tokens:** invitations are the pattern to follow.
- 32 random bytes stored as SHA-256, with an expiry. A conditional update lets exactly one use win, and a new link revokes the old one (`services/api/src/lib/invitations.ts:35-85`).
- Links are built from the `PUBLIC_WEB_URL` setting, never from the request's host (`invitations.ts:65`), so host-header injection isn't a risk if reset links do the same.
- Outside a development machine, `PUBLIC_WEB_URL` isn't checked for being set (it falls back to localhost, `config.ts:8`), although the secrets are.

**Rate limits**
- 300 a minute per IP overall; sign-in and register 10 a minute per IP (`services/api/src/app.ts:44-53`, `routes/auth.ts:18`). Counted in Valkey, and skipped if Valkey is down.
- `perUserLimit()` in `lib/org-scope.ts:24` limits signed-in people.
- **No limit per account or per email** on sign-in, which both OWASP and NIST ask for.

**Email queue**
- The API adds jobs to the BullMQ queue `email` (`services/api/src/lib/valkey.ts:8-31`). The worker only logs them (`services/worker/src/index.ts:135-147`). There are no email texts, HTML or sending library.

| Email | Queued today | Needed |
|---|---|---|
| `invitation` (invite and resend) | Yes, `routes/invitations.ts:41-46` | Real delivery |
| `owner-invitation` | Yes, `routes/platform.ts:74`, `:116` | Real delivery |
| `meeting-invite` | **No.** The name is declared in `valkey.ts:10`, but nothing queues it | New |
| Meeting changed or cancelled | No | New |
| Password reset link | No | New |
| Password changed | No | New |

- Jobs get 5 attempts with waits of 5, 10, 20 and 40 seconds, about 75 seconds in total. That is too short for a mail outage or a spent daily limit.

**Problems to fix before real links go through this queue**
1. **The worker writes the full link to its log** (`services/worker/src/index.ts:144`). A reset link in a log is a way into the account.
2. **Finished jobs keep the link in Valkey:** the last 1,000 completed and 1,000 failed jobs stay, with their parameters (`valkey.ts:30`).
3. **The API's request log includes the path** (`app.ts:64`), and the invitation token is part of the path (`/invitations/:token`). A reset token should travel in the request body instead.
4. **The site's referrer policy is `strict-origin-when-cross-origin`** (`deploy/install.sh:306`). It never sends the path to other sites, but OWASP asks for `no-referrer` on the reset page.

**Languages**
- `users.locale` exists (default `en`) and `PATCH /me` accepts it, but **the web app never saves the chosen language to the account**: `setLanguage` only changes the local preference (`packages/shared/src/stores/preferences.ts:51`). Every email would be in English until that is fixed.
- People invited without an account have no known language.
- Texts live in `packages/i18n` (en and ar, checked for missing keys). The package expects React, and the worker doesn't use it.

**Screens**
- `apps/web/src/features/portal/admin/ProfilePage.tsx` has name, email (read only), companies and devices. There is no password card.
- `apps/web/src/features/auth/LoginPage.tsx` has no "forgot password" link.
- `AuthLayout`, `FormError` and `TextField` can be reused. New public routes go next to `routes/invite.$token.tsx`.

**Errors** ([error-ids.md](error-ids.md), `packages/core/src/error-ids.ts:259-297`)
- Sign-in and account ids use 100xx and 101xx; the last used are 10007 and 10105.
- Ids that would reveal whether an account exists are merged on purpose: 10005 covers an unknown email and a wrong password, and the log keeps the real cause. A list in `packages/core/test/error-registry.test.ts:43` protects those.
- Following the same rule, "forgot password" should answer success for every well-formed email, and unknown, used and expired reset links should share one id.

**Deploy**
- `deploy/install.sh` **rewrites `/etc/dmeet/dmeet.env` from scratch** on each run (lines 176-193), and `update.sh` re-runs it when the install version changes. Mail settings added there by hand would be lost. They need to live in a file the script keeps, like `/etc/dmeet/secrets` or `/etc/dmeet/backup.env`.
- `/etc/dmeet/secrets` is read by bash (line 77), so a value with spaces must be quoted. Google shows app passwords in groups separated by spaces.
- The API, the worker and the DMeet server all load the same `dmeet.env`. Only the worker needs the mail password.
- `services/worker/src/config.ts` has no mail settings yet. It checks settings at startup, so a missing one can be reported there.

### Must have / nice to have

**Must have**

*Change password (signed in)*
- Ask for the current password, limited per person, reusing error 10104.
- Sign out every other device and keep this one. Cancel any open reset link.
- Send a "your password was changed" email with the time and what to do if it wasn't you.
- Write an audit entry.

*Forgot password*
- A link on the sign-in page and a page that asks for the email.
- The same answer, in similar time, for every email. Look up and queue without making the caller wait on the difference.
- A 32-byte token stored only as a hash, single use, short-lived, and replaced by a newer request.
- The link is built from `PUBLIC_WEB_URL`. The token goes in the request body, and the page sends no referrer.
- Limits per email and per IP. The per-email limit must be silent, or it would reveal something.
- After a reset: every session ends, a confirmation email goes out, and the person signs in themselves.
- Deactivated accounts get the same public answer and no link.

*Password rules*
- The same rules at sign-up, change and reset, defined once in `@dmeet/contracts`.
- No composition rules, paste allowed, at least 64 characters accepted (128 today).
- Refuse common passwords, with the reason.
- A limit on failed sign-ins per account, not only per IP.

*Email*
- Send over SMTP with settings only: host, port, user, password, From address, From name, Reply-To.
- Refuse unencrypted connections. Without settings, keep today's logging so development works, but never log a link in production.
- Deliver `invitation` and `owner-invitation`, plus the reset and password-changed emails.
- English and Arabic (right to left), each with a plain-text version. Save the person's language to their account.
- Security email goes ahead of everything else.
- Longer retries, no retry on permanent refusals, a failure metric, and links removed from finished jobs.
- Mail settings that survive `install.sh`, and a test-email command.
- A local mail catcher, used by the browser tests too.

**Nice to have**
- Meeting invitation, change and cancellation emails, with a daily cap so they can't use up the mailbox's limit. A calendar file (`.ics`) is already planned in `docs/backend/plan.md:555`.
- "Sign out all other devices" as its own button (Zoom).
- An admin action that emails a member a reset link, without the admin ever seeing a password.
- Breached-password check through the range API or an offline list (Google Workspace, OWASP).
- Email sent/failed status on the invitation list.
- Re-hash at sign-in when the argon2 cost is raised.
- Provider webhooks for bounces and complaints, once there is an own domain.

**Leave out**
- **Password expiry and composition rules** (Zoom): NIST says not to.
- **Admins typing a member's password** (Zoom, Google): a DMeet account can belong to several companies, so one company's admin would gain access to the others.
- **Security questions and SMS codes:** no phone numbers are stored, and SMS costs money.
- **Our own mail server on the VM:** outbound port 25 is blocked.
- **Outlook.com as the sending mailbox:** it needs OAuth.
- **Change email and email verification:** related, but not in this request. Invited accounts already count as verified.

### Questions for the user

1. **Which mailbox?** Recommended: a new Gmail (or Workspace) mailbox made only for DMeet, with 2-Step Verification and an app password. Who will read its inbox for bounces and replies?
2. **Minimum password length:** keep 8, or raise it? NIST and OWASP say 15 when there is no second factor. 12 for new passwords is a middle way. Existing passwords would keep working.
3. **Other devices after a password change:** always sign them out (recommended), or offer a checkbox?
4. **Reset link lifetime:** 60 minutes (recommended), or longer, up to the 24 hours that Zoom uses and NIST allows?
5. **Meeting invitation emails:** in this build, or after the own domain? With 500 emails a day, one large meeting can use them all. Recommended: after, or now with a cap.
6. **Invitation links:** once email works, do admins still see the link to copy? Recommended: yes, while sending from a free mailbox, in case the email lands in spam.
7. **Own domain:** is there one already, and roughly when should the switch happen?

### Sources

- Daily: [Using the Daily Dashboard](https://docs.daily.co/docs/guides/architecture-and-monitoring/experiment-in-the-dashboard), [Changelog](https://docs.daily.co/changelog#june-24-2026)
- Zoom: [Managing your password](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061483), [Resetting your forgotten password](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062436), [Passwords and locked accounts for admins](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066204), [Account security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064901), [Signed-in devices and sessions](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0077145), [Compromised account notification](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059571)
- Google accounts: [Change or reset your password](https://support.google.com/accounts/answer/41078?hl=en), [Create a strong password](https://support.google.com/accounts/answer/32040?hl=en), [Workspace password requirements](https://knowledge.workspace.google.com/admin/users/enforce-and-monitor-password-requirements-for-users), [Manage a user's security settings](https://knowledge.workspace.google.com/admin/security/manage-a-users-security-settings)
- Security: [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html), [OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), [Pwned Passwords API](https://haveibeenpwned.com/API/v3)
- Gmail: [App passwords](https://support.google.com/accounts/answer/185833?hl=en), [Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp), [Gmail limits](https://support.google.com/mail/answer/22839?hl=en), [Workspace limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace), [Less secure apps](https://knowledge.workspace.google.com/admin/sync/transition-from-less-secure-apps-to-oauth), [Send from a different address](https://support.google.com/mail/answer/22370?hl=en), [Sender guidelines](https://support.google.com/a/answer/81126?hl=en), [Program Policies](https://support.google.com/mail/answer/16734397)
- Microsoft: [Outlook.com basic auth](https://techcommunity.microsoft.com/blog/outlook/keeping-our-outlook-personal-email-users-safe-reinforcing-our-commitment-to-secu/4164184), [Outlook.com limits](https://support.microsoft.com/en-us/office/sending-limits-in-outlook-com-279ee200-594c-40f0-9ec8-bb6af7735c2e), [Microsoft 365 SMTP setup](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/how-to-set-up-a-multifunction-device-or-application-to-send-email-using-microsoft-365-or-office-365), SMTP AUTH timeline: [original](https://techcommunity.microsoft.com/blog/exchange/exchange-online-to-retire-basic-auth-for-client-submission-smtp-auth/4114750), [January 2026](https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835), [December 2026](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078)
- Hosting and DNS: [Google Cloud: sending email](https://docs.cloud.google.com/compute/docs/tutorials/sending-mail), [DuckDNS spec](https://www.duckdns.org/spec.jsp), [DuckDNS FAQ](https://www.duckdns.org/faqs.jsp)
- Providers: [Resend pricing](https://resend.com/pricing), [Resend domains](https://resend.com/docs/dashboard/domains/introduction), [Resend SMTP](https://resend.com/docs/send-with-smtp), [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys), [SES pricing](https://aws.amazon.com/ses/pricing/), [SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html), [Postmark](https://postmarkapp.com/pricing), [Mailgun](https://www.mailgun.com/pricing/), [Brevo free SMTP](https://www.brevo.com/free-smtp-server/), [Brevo domain FAQ](https://help.brevo.com/hc/en-us/articles/17286219877778-FAQs-About-domain-authentication-Brevo-code-DKIM-DMARC), [SendGrid pricing](https://www.twilio.com/en-us/products/email-api/pricing)
- Tools: [Nodemailer SMTP](https://nodemailer.com/smtp), [Nodemailer pooled](http://nodemailer.com/smtp/pooled), [Nodemailer with Gmail](https://nodemailer.com/guides/using-gmail), [Mailpit](https://mailpit.axllent.org/docs/), [Mailpit options](https://mailpit.axllent.org/docs/configuration/runtime-options/)

## Design

### Summary

- **Change password** is a card on the Profile page and `POST /me/password`. It needs the current password, signs out every other device and keeps this one. It needs no migration, library or server-setup change, so it ships first on its own.
- **Email** is sent by the worker over plain SMTP with Nodemailer, from settings only. Moving from a mailbox to an own domain or provider means editing one file on the server and restarting the worker.
- **Forgot password:** the API does the same work for every email address: it queues one job. The worker looks the account up, makes the token and sends the link. So the answer and its timing reveal nothing, and a reset link is never stored in Valkey.
- With no working mailbox everything still starts, and the forgot-password page says email reset isn't available.
- The link leaks, short retries, unsaved language and missing per-account sign-in limit are fixed on the way.

### What the code shows

Every problem listed in the research was checked.

| Problem | Evidence | Fixed in |
|---|---|---|
| Links in the worker log, with the address | `services/worker/src/index.ts:144` | Phase 1 |
| Links kept in finished and failed jobs (1,000 each) | `services/api/src/lib/valkey.ts:30` | Phase 1 |
| Invitation tokens in the API log | `services/api/src/app.ts:64` logs the path; routes at `routes/invitations.ts:136`, `:150` | Phase 1 |
| No failed sign-in limit per account | `routes/auth.ts:18`, `:73` (10 a minute per IP only) | Phase 1 |
| Retries stop after about 75 s | `valkey.ts:30` (5 attempts from 5 s) | Phase 2 |
| Language never saved to the account | `packages/shared/src/stores/preferences.ts:51`; `PATCH /me` accepts it (`contracts/src/api.ts:79`) | Phase 2 |
| Settings lost when the installer runs | `deploy/install.sh:176` rewrites `dmeet.env` | Phase 2 |
| `PUBLIC_WEB_URL` may be missing in production | `services/api/src/config.ts:8` falls back to localhost | Phase 2 |

Four more, not in the research:

1. **A failed query can log a password hash.** Drizzle puts the query's values in the error message and in `params` (`node_modules/drizzle-orm/errors.js:10-16`), and the API logs the whole error (`app.ts:76`). Fixed in phase 1.
2. **A sign-in can outlive a password change.** Sign-in checks the password and only later creates the session (`routes/auth.ts:77`, `:84`). An old password checked just before the change could create a session just after the old ones were revoked. Fixed in phase 1 (see Change password).
3. **Queuing has no time limit.** The email queue's connection sets none (`valkey.ts:28-29`), and the request waits for it (`lib/invitations.ts:70`). With Valkey down, a request could hang. Fixed in phase 1.
4. **Caddy writes no access log** (no `log` directive in `install.sh:291-334`), so link paths aren't recorded there. Nothing to fix.

### Where it lives

| Part | Layer | Change |
|---|---|---|
| Change, forgot and reset | Account data (REST) | `packages/contracts`, `packages/core/src/error-ids.ts`, `services/api`, `packages/api-client` |
| Reset tokens | PostgreSQL | `packages/db`: one new table |
| Look-up, templates, sending | Background | `services/worker`, texts in `packages/i18n/src/emails` |
| Hooks, language sync | Shared | `packages/shared` |
| Screens | Web | `apps/web/src/features/auth`, `features/portal/admin` |
| Settings | Deploy | `deploy/install.sh`, `deploy/lib.sh` |

The DMeet server, StreamHub, the wire protocol and the SDK's methods don't change. The SDK gains error ids only (a changelog line).

### Interfaces

**Protocol:** none.

**REST** (under `/api/v1`)

| Endpoint | Body | Answer | Errors |
|---|---|---|---|
| `POST /me/password` (signed in) | `{ currentPassword: 1–128, newPassword }` | 204 | 10104, 10106, 10107, 41002, 41003, 90001 |
| `POST /auth/password/forgot` (public) | `{ email, locale?: 'en' \| 'ar' }` | 202, no body, the same for every email | 50007, 41002, 90001 |
| `POST /auth/password/reset` (public) | `{ token: 20–200, newPassword }` | 204; no automatic sign-in | 10106, 10108, 41002, 90001 |
| `GET /auth/options` (exists) | | adds `email: boolean` | |
| `GET /platform/email-status` (`platform.manage`) | | `{ state, since, sentLast24h, dailyLimit, waiting }` | 11003 |
| `POST /auth/register` (exists) | adds `locale?` | | |
| Invitation create and resend (exist) | | adds `emailed: boolean` | |

**Contracts**
- `newPassword` is one schema used by sign-up, change and reset: `PASSWORD_MIN_LENGTH = 12`, maximum 128, no composition rules. Sign-in keeps `min(1)` (`api.ts:74`), so **existing short passwords still work**, both to sign in and as the current password.
- New `packages/contracts/src/email.ts`: the `EmailJob` type, now written twice (`valkey.ts:8`, `worker/src/index.ts:135`), plus the Valkey key names and the `MailStatus` type.

```ts
type EmailJob = { locale?: 'en' | 'ar'; expiresAt?: string } & (
  | { template: 'password-reset'; to: string }                    // no link: the worker makes it
  | { template: 'password-changed'; to: string; params: { at: string } }
  | { template: 'invitation' | 'owner-invitation'; to: string;
      params: { link: string; orgName: string; inviterName: string; role?: string } }
);
type MailState = 'ready' | 'log' | 'off' | 'misconfigured' | 'rejected' | 'limited' | 'unreachable';
```

**Error ids**

| Id | Name | Code, status | Cause |
|---|---|---|---|
| 10106 | `PASSWORD_TOO_COMMON` | `invalid-request`, 400 | On the common-password list, or mostly your own email or "dmeet" |
| 10107 | `PASSWORD_UNCHANGED` | `invalid-request`, 400 | The new password equals the current one (change only) |
| 10108 | `PASSWORD_RESET_LINK_INVALID` | `not-found`, 404 | Unknown, used, replaced or expired link, or the account is no longer active. **Merged on purpose** |
| 41003 | `TOO_MANY_PASSWORD_TRIES` | `rate-limited`, 429, `{{minutes}}` | Too many wrong passwords for this email. Same for emails with no account |
| 50007 | `EMAIL_UNAVAILABLE` | `service-unavailable`, 503 | Email isn't working. Same for every email |

- 10108 joins `MERGED_ON_PURPOSE` (`packages/core/test/error-registry.test.ts:43`). The log keeps the exact cause.
- `service-unavailable` is added to `API_ERROR_CODES`; it already has texts.

**Database:** one table, following the name in `docs/backend/plan.md:267`, so email verification can use it later.

```
verification_tokens
  id          uuid pk
  user_id     uuid not null → users.id, on delete cascade
  purpose     text not null            -- 'reset_password' only, for now
  token_hash  text not null unique     -- sha256
  expires_at  timestamptz not null     -- index, for clean-up
  created_at  timestamptz not null
  unique (user_id, purpose)
```

- One row per person. A newer request overwrites it, so the old link stops working. Using it deletes it.
- Clean-up: the nightly job deletes rows 1 day after they expire.

**Migrations and 0005**
- The existing 0005 is **not waiting to be applied**. It is parked in `packages/db/next`, outside the folder the migrator reads (`packages/db/src/migrate.ts:10`), and isn't in the journal. No deploy applies it, with or without this feature.
- The generator will name the new migration `0005_…`, because the journal ends at index 4. So the parked file becomes `0006_drop_legacy_roles.sql`, and the comments that call it 0005 change (`schema.ts:149`, `:176`, `:206`, `:228`; `docs/plan.md`; `docs/backend/plan.md`).
- `schema.ts` still has the legacy columns, so the new migration must contain only the new table. Check the generated SQL for any `DROP`.
- **The normal deploy applies the new one.** `update.sh` and `install.sh` both run `migrate_db` before restarting. That applies every migration in the folder the live database doesn't have yet, so check which ones it has first (see Deploy steps).
- It only adds a table, so the previous release keeps working if you roll back.

**SDK:** none. **api-client:** `changePassword`, `forgotPassword`, `resetPassword`, `emailStatus`.

### How each part works

**Change password**
1. Count the attempt (see Rate limits), then check the current password.
2. Refuse a common or unchanged password.
3. In one transaction:
   - update the hash only if it is still the one just checked;
   - revoke every other session with reason `password_changed`;
   - from phase 3, delete any open reset token.
4. Write an audit entry `user.password_changed`. From phase 2, queue the "password changed" email.

- Two changes at once: one wins, the other gets 10104.
- **The sign-in race:** sign-in creates its session in a transaction that first locks the password row (`FOR SHARE`) and checks the hash is still the one it verified. Either the new session exists before the revocation and is revoked, or the sign-in is refused.

**Forgot password**
1. The API validates the email, checks the limits and reads the mail status. If email isn't working, everyone gets 50007.
2. It adds one `password-reset` job, whether or not the account exists, and answers 202. It never looks the account up.
3. The worker looks up an active account that has a password. If there is none, the job ends with no email.
4. Otherwise it makes the token, writes its hash and sends the link.
5. A retry makes a new token. If the first copy did arrive, only the newest email works, as with Zoom.

**The token**
- 32 random bytes, stored only as SHA-256, valid for 60 minutes from sending.
- The link is `PUBLIC_WEB_URL/reset-password#token=…`. Browsers never send the part after `#` to a server or in a referrer, so the site's referrer policy can stay as it is.
- The page sends the token in the request body, and only when the form is submitted. Mail scanners that open links can't use it up.

**Reset**
1. Find the token; refuse with 10108 before doing any password hashing.
2. Hash the new password.
3. In one transaction: lock the password row, delete the token row if it still matches and hasn't expired, update the hash, revoke **all** sessions (`password_reset`).
4. Audit `user.password_reset`, clear the failed sign-in counters and queue the "password changed" email.

Deleting the token is the single-use gate: of two submits at once, one deletes the row and the other gets 10108. Change and reset lock in the same order (password row, token, sessions), so they can't deadlock.

**Sessions and live meetings**
- Every signed-in request checks `revoked_at` (`lib/auth.ts:136-140`), so other devices lose the portal on their next request.
- **A live meeting isn't cut off.** Join tickets last 12 hours and carry no session (`services/api/src/config.ts:76`, `contracts/src/rtc.ts:16`), and the DMeet server checks only the ticket itself (`middleware/src/signaling/ticket.ts:10`). Someone already in a meeting stays, and an unused ticket still admits to that one meeting for up to 12 hours.
- Recommendation: accept this. It matches Zoom, avoids dropping the real person from their own call, and a host can remove anyone. The confirmation text says so.
- Later option: after a reset, the API writes a cut-off time per user to Valkey, and the DMeet server refuses older tickets and closes that user's connections.

**Sending**
- **One queue.** Priorities: 1 for password emails, 5 for invitations, 10 for meeting emails later. At most 30 emails a minute across all workers.
- **Jobs are removed** when they finish or finally fail, with one log line holding the job id, template and result. Never the address, the link or a database error's values. An invitation's link stays in Valkey only until it is sent or expires.
- **On start,** the worker deletes old finished and failed email jobs, which hold links today.

| Refusal | What happens |
|---|---|
| Temporary (4xx, timeout, no connection) | Retry: 10 attempts from 30 s, doubling, about 4 hours in total |
| This address is refused (5xx for the recipient) | No retry |
| Sign-in refused (wrong or revoked app password) | Whole queue pauses 15 minutes, no attempt is used, state `rejected` |
| Mailbox's daily limit reached | Whole queue pauses 1 hour, state `limited` |
| Job past its `expiresAt` | Dropped: reset after 1 hour, password changed after 24, invitation when its link expires |

- Gmail reports a spent limit with a permanent-looking code (550 5.4.5, from general knowledge, not checked), so it must be recognised before the "address refused" rule.
- BullMQ's pause works only when the worker has a `limiter.max` (`moveToActive-11.lua:62-63`), which the 30-a-minute limit provides. The pause is stored in Valkey, so the worker clears it on start once the mailbox accepts the sign-in.

**Daily limit**
- `MAIL_DAILY_LIMIT` defaults to 400, leaving room under Gmail's 500. The worker counts sent emails over a rolling 24 hours in Valkey.
- Everything except password email stops at 75% (300), so at least 100 a day are kept for passwords. Invitations over that wait and are tried again every hour.
- At most 100 invitation emails a day per company. Beyond that the link is still created, with `emailed: false`.
- Meeting emails later get priority 10 and their own cap, for example 100 a day.

**When email isn't set up**

| Where | What happens |
|---|---|
| Worker, no settings | Starts normally, state `off`, logs "email is off" once. It drops email jobs and never logs a link |
| Worker, settings incomplete or invalid | Starts, state `misconfigured`, logs the name of the bad setting, never its value. It doesn't stop, because the same worker stores Insights data. This is a deliberate exception to the "bad value stops the service" rule |
| Developer machine (not production, and a localhost URL) | State `log`: the link is printed in the worker's terminal, so the flow can be tried |
| API | Reads the state from Valkey, which the worker refreshes every minute and which expires after 3. No state means "not available", so a stopped worker is covered too |
| Forgot-password page | Shows "isn't available right now" instead of the form |
| Invitation dialogs | Keep today's "copy the link and send it yourself" |
| Platform page | DMeet staff see a banner with the state |

While the mailbox is down, support can run `npm run reset-link -w @dmeet/api -- <email>` on the server. It prints a one-hour link and writes an audit entry.

**Language**
- A hook in `@dmeet/shared` saves the app's language to the account when the two differ, so the last app used decides.
- Reset email uses the page's language, "password changed" the account's. Invitations use the invited person's account language if they have one, otherwise the inviter's.

**Templates**
- Plain TypeScript functions in the worker: one HTML layout with inline styles and a plain-text version, no template library.
- Texts are in `packages/i18n/src/emails/{en,ar}.json`, separate from the app's texts so the web download doesn't grow. The key check covers them.
- Arabic sets `lang="ar" dir="rtl"`. Links and addresses stay left to right.
- DMeet's look: warm background, white card, Lagoon button, text logo. No images, so nothing is blocked or tracked.
- Company and person names are escaped, cut to 80 characters and stripped of line breaks, direction characters and `://`, because anyone who can invite controls them.

### Settings and the mailbox password

**On the server: `/etc/dmeet/mail.env`.** The installer creates it once with empty values and never overwrites it.

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=
MAIL_FROM_NAME=DMeet
MAIL_REPLY_TO=
MAIL_DAILY_LIMIT=400
```

- Email counts as "not set up" while `SMTP_USER` and `SMTP_PASSWORD` are both empty.
- **Permissions:** owner `root:root`, mode `600`. systemd reads it as root, and only `dmeet-worker.service` loads it (`EnvironmentFile=-/etc/dmeet/mail.env`). The API and DMeet server never get it.
- **Type the password in an editor** (`sudo nano /etc/dmeet/mail.env`), never in a command. Enter the app password without spaces.
- Port 465 uses TLS from the start; 587 must upgrade to TLS or the send is refused. Unencrypted is allowed only to localhost, for tests.
- **What remains:** the API, the worker and the DMeet server run as the same user (`install.sh:206`, `:230`), so someone who takes over the API process could read the worker's environment. A separate user for the worker would close that; deferred.
- **On a laptop:** `services/worker/.env.local`. Git ignores that name and the deploy archive skips `*.local` (`deploy-gcloud.ps1`). Check at build time that `tsx watch` accepts Node's `--env-file-if-exists`.

**Switching to an own domain later:** set the domain up at the provider and in DNS, change these values, restart the worker, send a test. No code.

### Permissions and security

| Who | What |
|---|---|
| Any signed-in person | Change their own password, with the current one |
| Anyone | Ask for a reset, use a link |
| `members.manage`, `platform.manage` | Invitations, as today |
| `platform.manage` | See the email status |
| Company admins | Nothing new: they can't see, set or reset a member's password |

**Rate limits** (counted in Valkey, skipped if it is down, as `app.ts:47-50` already does)

| What | Limit | When reached |
|---|---|---|
| Change password, per person | 5 a minute | 41002 |
| Wrong passwords, per email and IP | 10 in 15 minutes | 41003 |
| Wrong passwords, per email from anywhere | 100 in 24 hours | 41003 |
| Forgot password, per IP | 5 a minute | 41002 |
| Forgot password, per email | 3 an hour, 6 a day | **Silent:** same 202, no job |
| Reset, per IP | 10 a minute | 41002 |
| Invitation emails, per company | 100 a day | Link only, `emailed: false` |

- Attempts are counted before the password is checked, so parallel guesses can't slip past. Wrong passwords on `/me/password` and the Super admin transfer count too. A correct password or a reset clears the counters.
- The keys hold a keyed hash of the email, never the address.

**What an attacker could try**

| Attack | Result |
|---|---|
| Find out who has an account | Same answers, limits and work for every email. Sign-in already equalises time with `fakeVerify` |
| Lock someone out with wrong passwords | Possible for up to 24 hours from many addresses. A reset clears it, and signed-in devices keep working |
| Flood someone's inbox | At most 6 reset emails a day |
| Use up someone's reset allowance | The emails still reach that person, and the newest link works |
| Guess or replay a token | 256 random bits, single use, 60 minutes |
| Send a link to a fake site | Links use `PUBLIC_WEB_URL`, never the request's host. Production will refuse to start unless it is an https address |
| Spam through invitations | Cleaned names, 100 a day per company, invite permission needed |

**Common passwords** are refused using a list inside the API: about 2,000 entries of 12 or more characters, from an openly licensed list, with its licence noted beside the file. No outside call.

**Stored:** token hashes until a day after expiry; addresses in queued jobs until sent; audit entries as today. Outside a developer machine, logs hold no address, link, token or password.

### Screens and texts

All use `AuthLayout`, `Card`, `TextField`, `Button` and `FormError`, with the existing tokens and entrance motion.

| Screen | Contents |
|---|---|
| Profile, new "Password" card (after the name card) | Current, new, and new again; the hint; "Change password". On success, a toast and cleared fields |
| Sign in | "Forgot password?" under the password field, always shown; it carries the typed email over |
| `/forgot-password` | Email and "Send reset link", then a "Check your inbox" state. Or the "not available" state |
| `/reset-password` | New password twice, then "Password changed" with a "Sign in" button. A bad link shows "This link can't be used" and "Get a new link" |
| Invitation dialogs (People, Platform) | With email on: "We're emailing the invitation. You can also copy the link." |
| Platform page | Status banner, only when email isn't working |

The new password is typed twice because phase 1 has no reset yet: a typing mistake would lock someone out.

| Key | English | Arabic |
|---|---|---|
| `password.title` | Password | كلمة المرور |
| `password.current` | Current password | كلمة المرور الحالية |
| `password.new` | New password | كلمة المرور الجديدة |
| `password.again` | New password again | أعد كتابة كلمة المرور الجديدة |
| `password.hint` | At least {{min}} characters. A few unrelated words work well. | {{min}} حرفًا على الأقل. بضع كلمات لا رابط بينها خيار جيد. |
| `password.mismatch` | The two passwords don't match. | كلمتا المرور غير متطابقتين. |
| `password.change` | Change password | تغيير كلمة المرور |
| `password.changed` | Password changed. Your other devices were signed out. Meetings already in progress continue. | تم تغيير كلمة المرور وتسجيل خروج أجهزتك الأخرى. تستمر الاجتماعات الجارية. |
| `forgot.link` | Forgot password? | نسيت كلمة المرور؟ |
| `forgot.send` | Send reset link | إرسال رابط إعادة التعيين |
| `forgot.sentTitle` | Check your inbox | تحقق من بريدك |
| `forgot.sentText` | If {{email}} has a DMeet account, a link is on its way. It works for 60 minutes. Check spam too. | إذا كان لدى {{email}} حساب في DMeet فسيصله رابط قريبًا. يعمل الرابط مدة 60 دقيقة. تحقق أيضًا من البريد غير المرغوب فيه. |
| `forgot.unavailable` | Password reset by email isn't available right now. Try again later, or contact the DMeet team. | إعادة تعيين كلمة المرور بالبريد غير متاحة حاليًا. حاول لاحقًا أو تواصل مع فريق DMeet. |
| `reset.invalid` | This link can't be used. It may have expired, been used, or been replaced by a newer one. | لا يمكن استخدام هذا الرابط. ربما انتهت صلاحيته أو استُخدم أو حلّ محله رابط أحدث. |
| `reset.done` | Your password was changed. Sign in with the new one. | تم تغيير كلمة المرور. سجّل الدخول بالكلمة الجديدة. |

- The five error ids also need texts. `auth.passwordHint` and `auth.passwordShort` take `{{min}}`.
- **Email texts** (subject, heading, body, button, footer) for four templates in both languages. "Password changed" says when (in UTC), and "If this wasn't you, reset your password now" with a link to `/forgot-password`. Until phase 3 ships, it says to contact the DMeet team instead.
- A native Arabic reader should check all of it.

**Accessibility**
- Real labels; errors tied to their field with focus on the first one; paste allowed.
- `autocomplete` values `current-password`, `new-password` and a hidden `username`, so password managers update the right entry.
- After a state change, focus moves to the new heading, which is announced.
- Email fields stay `dir="ltr"`. Everything works at 390 px and in both themes.

### Scaling

Meeting size doesn't matter here: nothing runs per meeting, packet or stats tick, and StreamHub gets no load. The columns below are the number of people using the feature.

| | 2 people | 50 | 500 | Several servers |
|---|---|---|---|---|
| Messages per action | 1 request, at most 1 job, 1 or 2 emails | same | same: O(1) | same |
| Database | A handful of statements per change or reset, all by index | same | same | Row locks in PostgreSQL decide, whichever API server is used |
| Password hashing | 2 or 3 hashes of 19 MiB per change | same | Spread out by the IP limit and Node's thread pool | Scales with API servers |
| Everyone resets on one day | Fine | 100 emails (link and confirmation) | 1,000 emails: **over the 400 limit**, about 3 days | Limit and pace are shared in Valkey |
| Inviting a whole company | Fine | Fine | 500 invitations: the company cap allows 100 a day; links can be copied | same |
| State | Token and sessions in PostgreSQL; jobs, counters and status in Valkey | same | same | No state in a process |

- **Verdict:** the code holds at 500 people and on several servers. The mailbox doesn't: it covers roughly 200 resets a day. Move to an own domain before inviting a company of more than about 100 people.
- **Restarts:** the API loses nothing, and the worker's jobs wait in Valkey. If Valkey is wiped, waiting emails and counters are lost, and accounts are safe.

### Client performance

- Two small routes, split automatically. The password list stays on the server.
- The language sync sends one request only when the languages differ, using a store selector.
- The hooks have no DOM code, so React Native can reuse them. Only `apps/web` reads the link's `#` part.

### Failure modes

| What fails | Result |
|---|---|
| App password revoked (for example, the Google password changed) | Queue pauses, forgot page says unavailable, staff see the banner. After fixing the file and restarting the worker, sending resumes |
| Daily limit reached | The same, until the limit clears. Reset requests older than an hour are dropped |
| Worker stopped | Status expires within 3 minutes. Until then requests wait in the queue |
| Valkey down | The forgot page gets 50007. Change and reset still work; their emails are skipped with a warning. Queue calls give up after 2 seconds |
| PostgreSQL down | The reset job is retried |
| Connection drops after the mailbox accepted a message | Possibly two emails; the newest reset link works |
| Bounces | Arrive in the mailbox's inbox. Someone must read it |
| Old web page open during a deploy | New fields are optional on both sides |
| Old jobs in the queue | `locale` and `expiresAt` are optional; the default is English |
| Reconnects, late joiners, the host leaving | Not affected |

**Metrics**
- Worker: `dmeet_worker_emails_total{template,result}`, `dmeet_worker_email_queue_waiting`, `dmeet_worker_email_oldest_seconds`, `dmeet_worker_mailbox_ok` (0 or 1), `dmeet_worker_emails_last_24h`.
- API: `dmeet_api_password_tries_limited_total`. Errors by id are counted already.

**Alerts to set once monitoring exists**
- `mailbox_ok` is 0 for 15 minutes.
- The oldest waiting email is over 10 minutes old.
- More than 80% of the daily limit is used.
- More than 5% of emails are refused in an hour.

Nothing in the repo reads `/metrics` automatically today, and email can't report that email is down. Until uptime alerts exist, the Platform banner is the alert.

### Options considered

**How to send**

| | A. SMTP with Nodemailer (chosen) | B. A provider's API | C. Our own SMTP client |
|---|---|---|---|
| Works with a mailbox today | Yes | No: needs a domain | Yes |
| Switch later | Settings only | New code per provider | Settings only |
| Bounce reports | None | Webhooks | None |
| Cost and risk | One library | Tied to one company | We own TLS, encoding and sign-in |

**A** fits the decision to start with a mailbox. B is turned down until there is a domain; its webhooks can be added then without replacing SMTP.

**Where the reset token is made**

| | A. In the worker (chosen) | B. In the API |
|---|---|---|
| Same timing for every email | By design | Needs padding or dummy writes |
| Link stored in Valkey | Never | Until sent |
| A retry | New link, the older one stops | Same link |
| Cost | The worker writes one more table | Simpler code |

**Other choices turned down**
- **Two queues** (password and other): priorities in one queue do the same, and the mailbox's pause and limit apply to both anyway.
- **A 6-digit code instead of a link** (Zoom): needs guess limits and typing, with no benefit here.
- **The breached-password service:** better coverage, but an outside call on every sign-up. It can replace the list later.
- **Locking accounts:** lets anyone lock anyone out until an admin acts. Time limits that a reset clears are safer.
- **React Email or MJML:** a large dependency for four short emails.

**New dependencies**

| Package | Used by | Licence |
|---|---|---|
| `nodemailer` 10 (no dependencies, includes types) | Worker | MIT-0 |
| `smtp-server` 3 (brings `punycode.js`) | Tests and local mail catcher only | MIT-0 |

Mailpit (optional, for looking at emails by hand) isn't added to the repo.

### Build plan

The times are the building agent's writing time. Type checks, tests, fixes and review come on top.

**Phase 1: change password** (about 5 minutes; ships alone)
1. Contracts and error ids: `packages/contracts/src/api.ts`, `packages/core/src/error-ids.ts` (10106, 10107, 41003), the snapshot, then the error docs script and `npx tsup`.
2. API:
   - `routes/me.ts`: the endpoint
   - `lib/passwords.ts` (new): rules, list, change transaction
   - `lib/password-tries.ts` (new): the counters
   - `routes/auth.ts`, `lib/auth.ts`: the sign-in race and counters
   - `routes/members.ts`: the transfer uses the same counter
   - `app.ts`, `logger.ts`: hide invitation tokens and query values
   - `lib/valkey.ts`: remove finished jobs, 2-second limit
3. Worker: `index.ts` logs no link or address outside a developer machine, and clears old jobs on start.
4. `packages/api-client`, then `useChangePassword` in `packages/shared/src/data/queries.ts`.
5. Web: `features/portal/admin/PasswordCard.tsx` (new), `ProfilePage.tsx`, `RegisterPage.tsx`.
6. `en.json`, `ar.json`; `docs/features.md`, `docs/plan.md`, SDK changelog.

**Phase 2: real email** (about 9 minutes)
1. Contracts: `email.ts`, `email` in the options, `emailed`, `locale`; error id 50007.
2. API: `lib/mail-status.ts` (new), `routes/auth.ts`, `routes/invitations.ts`, `routes/platform.ts`, `config.ts` (https `PUBLIC_WEB_URL` in production), "password changed" queued in `routes/me.ts`.
3. Worker: `config.ts`, `mail/{transport,classify,budget,status,render,worker}.ts` (new), `metrics.ts`, `scripts/mail-test.ts`, `tsup.config.ts`.
4. api-client; shared language sync; web: invitation dialogs, Platform banner, `app/providers.tsx`.
5. i18n: app texts, `src/emails/{en,ar}.json`, `package.json` exports, `scripts/check-keys.mjs`.
6. Deploy and docs: `install.sh` (creates `mail.env`, worker unit, `dmeet-mail-test`), `lib.sh` (`INSTALL_VERSION=4`), `deploy/README.md`, `docs/start-locally.md`.

**Phase 3: forgot password** (about 5 minutes)
1. Contracts and error id 10108.
2. Database: `schema.ts`, the migration, the parked file's new name; the token helpers in `packages/db/src/tokens.ts`, used by both the API and the worker.
3. API: `routes/password-reset.ts` (new), `lib/passwords.ts`, `scripts/reset-link.ts`.
4. Worker: `mail/password-reset.ts` (new), `retention.ts`.
5. api-client, shared hooks; web: `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`, two routes, `LoginPage.tsx`.
6. Texts; `docs/plan.md` (retention and decisions), `docs/features.md`, `docs/backend/plan.md`.

### Test plan

**Unit**
- `services/api/test/passwords.test.ts`: lengths 11, 12, 128 and 129; Arabic and spaces; common, own email, unchanged; an 8-character current password is accepted.
- `services/api/test/password-tries.test.ts`: the 10th and 11th try, 100 a day, cleared on success, same for unknown emails, Valkey down lets people in.
- `services/api/test/errors.test.ts`: no invitation token, password hash or query value in any log line.
- `services/worker/test/mail-render.test.ts`: every template in both languages, RTL, escaped and cleaned names, a text version, no missing texts.
- `services/worker/test/mail-classify.test.ts`: each row of the refusal table, with the quota code before "address refused".
- `services/worker/test/mail-send.test.ts`, with a fake SMTP server: sends; refuses a server without TLS; wrong password; 4xx then success; limit and 75% rule; expired job dropped; no secret in the logs.

**API with a fake SMTP server.** The API's app test uses a fake database (`services/api/test/errors.test.ts:31`), and CI has no database. So the checks that need real locks run in the portal test, over HTTP:
- two resets with one token at once give one 204 and one 10108;
- a new request makes the old link fail; a deactivated account gets 202 and no email;
- sign-in with the old password during a change leaves no working session.

**Browser (`tests/e2e/portal.test.mjs`)**, with `lib/mail-catcher.mjs` (new, also `npm run dev:mail`):
1. Change the password on the Profile page; a second browser is signed out, the first isn't.
2. The old password fails and the new one works.
3. Forgot password from the sign-in page: the same screen for a known and an unknown email.
4. Open the emailed link, set a password, sign in; the same link then shows "can't be used".
5. Invite someone and accept from the email. Repeat the reset in Arabic.
6. With the mail status removed, the forgot page shows "not available".
7. Screenshots in both themes and languages and at 390 px; axe on every new screen. Update the `data-testid` list in `apps/web/CLAUDE.md`.

**Measure**
- 200 forgot requests each for known and unknown emails: medians within 2 ms.
- API response time for sign-in before and after.

### Deploy steps

Phase 1 uses the normal `npm run deploy`. It restarts the DMeet server, so not during a meeting.

Phases 2 and 3:
1. Make a Gmail or Workspace mailbox only for DMeet, turn on 2-Step Verification and create an app password.
2. On the server, check the last backup, and which migrations the database has: `sudo -u postgres psql dmeet -c 'select count(*) from drizzle.__drizzle_migrations'`. 5 means up to 0004. Fewer means the next deploy also applies the missing ones.
3. Run `npm run deploy`. The first time, the install version changed, so it runs the full installer, which **restarts every service including the media server and ends live meetings** (`install.sh:350-356`). Email stays off.
4. `sudo nano /etc/dmeet/mail.env`, fill in the values and save. `sudo ls -l /etc/dmeet/mail.env` must show `-rw------- root root`.
5. `sudo systemctl restart dmeet-worker`. Meetings aren't affected.
6. `sudo dmeet-mail-test <your address>`. It sends one email and prints the result, never the password. If Google blocks the first sign-in, approve it in the mailbox's security alerts.
7. Test in both languages, look in spam, and check the Platform page shows no banner.

**To undo:** empty `SMTP_USER` and `SMTP_PASSWORD` and restart the worker; email is off and links can be copied again. The installer sets `REGISTRATION_MODE=invite`, so a hand-made change there is lost, as today.

### Deferred

- Meeting emails (with their own daily cap), bounce webhooks, changing or verifying an email address, two-factor.
- Ending live meetings after a reset; a separate system user for the worker.
- Admins sending a member a reset link; email status in the invitation list; a "sign out all other devices" button.

### Open questions

1. **Which mailbox, and who reads it?** Recommended: a new Gmail or Workspace mailbox only for DMeet, with an app password, and one named person who checks it for bounces and alerts. (New mailbox / an existing one)
2. **Minimum length for new passwords?** Recommended: 12. Existing passwords keep working. (8 / 12 / 15)
3. **Other devices after a change?** Recommended: always signed out; live meetings continue. (Always / a checkbox)
4. **How long does a reset link work?** Recommended: 60 minutes. (30 minutes / 60 minutes / 24 hours)
5. **Meeting invitation emails?** Recommended: after the own domain. (After / now, at most 100 a day)
6. **Do admins still see the invitation link once email works?** Recommended: yes, while sending from a mailbox, in case it lands in spam. (Yes / no)
7. **Own domain: is there one, and when?** Recommended: before inviting any company of more than about 100 people. (Have one / buy one / later)
8. **Ship phase 1 first?** Recommended: yes. It needs only answers 2 and 3. (Yes / all together)

## Answers (2026-12-17)

The user approved the design ("Build all three parts") with:

- Minimum length for new passwords: **12**, with common passwords refused. Existing passwords keep working until changed.
- After a password change: **always sign out** the other devices; the current one stays signed in.
- Reset link lifetime: **60 minutes**, single use.
- Sending: an ordinary mailbox first, an own domain later by settings alone. A new Gmail mailbox only for DMeet was recommended; the user hasn't named one yet, so email stays off until it is set up.
- Recommended defaults, told to the user and not objected to: meeting invitation emails wait for the own domain; admins keep the copyable invitation link.

## Built (2026-12-17)

All three phases are built as designed. Not deployed; no real email has been sent.

**The two open points**
- **Gmail's daily limit:** confirmed on Google's own page ([Gmail SMTP errors and codes](https://support.google.com/a/answer/3726730), read 2026-12-17): `550 5.4.5 Daily user sending limit exceeded`. Other providers' wording is recognised too.
- **`tsx watch` takes Node's `--env-file-if-exists`:** yes (tsx 4.23.15, Node 22.22.3), also when the file is missing.

**Small differences**
- The common-password rule also refuses "password" with little around it (`password123456` isn't among the 2,000).
- `GET /platform/email-status` can also say `stopped`: the worker hasn't reported for 3 minutes.
- A refused sender (`MAIL FROM`) pauses the whole queue like a refused sign-in. A server without encryption counts as "unreachable", so the email is retried, not dropped.
- App passwords pasted with Google's spaces are accepted.
- The invitation and "password changed" emails give times in UTC; the reset email says 60 minutes.
- The mailbox's state lives in Valkey and is tried again when its pause ends, so a fixed mailbox recovers without waiting for an email.
- The reset page has no hidden `username` field: it doesn't know whose link it is.
- A reset clears the day's wrong-password counter and the counter of the address it came from; another address's 15-minute counter runs out by itself.

**Found and fixed on the way**
- A signed-out visit to any `/app` page froze the browser tab: the redirect to sign-in wrapped itself again and again (`PortalLayout.tsx`). A device signed out by a password change would have landed there.
- The Profile page was wider than a 390 px screen.

**Measured** on a developer laptop: 200 forgot requests each, medians 3.5 ms (known email) and 3.6 ms (unknown). Sign-in had a median of 28 ms without the new counter and row lock, and of 30 and 39 ms in two runs with them, so the runs differ more than the change costs.

**Not tested:** a real mailbox (Gmail's answers, spam placement), the installer's new parts on a real server, and how Outlook and phone mail apps draw the emails. A native Arabic reader hasn't checked the texts.
