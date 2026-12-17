# DMeet error ids

Written by `packages/core/scripts/error-docs.ts` from `packages/core/src/error-ids.ts`; do not edit by hand.

Every error DMeet reports has a five-digit id. The first two digits are the category. An id never changes meaning and is never reused. Apps show the translated text for the id (`errors.<id>` in `packages/i18n`) with a small "Error 20107 · Ref 7KQ2M9XD4P" line; the ref is the same string as in the server log line. `code` is the older string code, kept for apps written before ids.

Reserved for the rest of the suite: 60-69 messaging and chat, 70-79 calendar, 80-89 one-to-one and group calls. Every other range not listed is reserved too.

## 10 Sign-in and accounts

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 10001 | `SIGN_IN_REQUIRED` | `unauthorized` | 401 | No access token on a route that needs one, or no refresh cookie to renew the sign-in. | Please sign in to continue. |
| 10002 | `SESSION_ENDED` | `unauthorized` | 401 | The session is unknown, was signed out or revoked, or is past its expiry. | You were signed out. Sign in again to continue. |
| 10003 | `ACCESS_TOKEN_EXPIRED` | `unauthorized` | 401 | The access token's time ran out or it can't be read. The api-client refreshes it by itself. | Your sign-in expired. Sign in again to continue. |
| 10004 | `ACCOUNT_NOT_ACTIVE` | `unauthorized` | 401 | The account was deactivated or deleted while one of its sessions was still alive. | This account is no longer active. Ask your company admin if you think this is a mistake. |
| 10005 | `WRONG_EMAIL_OR_PASSWORD` | `unauthorized` | 401 | Unknown email or wrong password. Merged on purpose: separate ids would tell a stranger which emails have an account. The server log keeps which one it was. | The email or password is not right. |
| 10006 | `ACCOUNT_DEACTIVATED` | `forbidden` | 403 | The right password was given, but the account is deactivated. | This account is deactivated. Ask your company admin to turn it back on. |
| 10007 | `NOT_SIGNED_IN_CLIENT` | `unauthorized` |  | The api-client has no access token for a call that needs one, so it didn't call the API. | Please sign in first. |
| 10101 | `ACCOUNT_EXISTS` | `conflict` | 409 | Registering with an email that already has an account. Answered only after the invitation checks out. | An account with this email already exists. Sign in instead. |
| 10102 | `INVITATION_REQUIRED` | `invitation-required` | 403 | Registration is invite-only, and the request named no invitation. | Accounts are made from an invitation link. Ask your company admin for one. |
| 10103 | `COMPANY_NAME_NOT_ALLOWED` | `invalid-request` | 400 | `companyName` was sent without a Super admin invitation (only that one names the company). | Only a Super admin invitation can set the company name. |
| 10104 | `PASSWORD_CONFIRM_WRONG` | `password-wrong` | 403 | The password re-entered to confirm a sensitive action (transferring the Super admin seat) is wrong. | That password is not right. |
| 10105 | `DEVICE_SESSION_NOT_FOUND` | `not-found` | 404 | Signing out a device session that doesn't exist or isn't yours. | That device isn't signed in any more. Reload the list. |
| 10106 | `PASSWORD_TOO_COMMON` | `invalid-request` | 400 | A new password that is on the list of common passwords, or is mostly the account's own email or "dmeet". | This password is too easy to guess. Choose one that isn't common and isn't based on your email. |
| 10107 | `PASSWORD_UNCHANGED` | `invalid-request` | 400 | Changing your password to the one you already have. | That's your current password. Choose a different one. |
| 10108 | `PASSWORD_RESET_LINK_INVALID` | `not-found` | 404 | Resetting a password with a link that is unknown, used, replaced by a newer one or expired, or whose account is no longer active. Merged on purpose: separate ids would tell a stranger about an account. The server log keeps the exact cause. | This link can't be used. It may have expired, been used, or been replaced by a newer one. |

## 11 Companies, people, roles and invitations

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 11001 | `COMPANY_NOT_CHOSEN` | `forbidden` | 403 | The session has no active company or workspace, and the route needs one. | Choose a company first. |
| 11002 | `COMPANIES_ONLY` | `forbidden` | 403 | The active workspace is a personal one, and the route exists only for companies. | This is only for companies. Switch to your company to use it. |
| 11003 | `PERMISSION_MISSING` | `forbidden` | 403 | Your role lacks the permission this route needs. | Your role doesn't allow this. Ask your company admin if you need it. |
| 11004 | `SWITCH_COMPANY_FIRST` | `forbidden` | 403 | The company in the URL isn't the session's active company. | Switch to that company first. |
| 11005 | `NOT_MEMBER_OF_COMPANY` | `forbidden` | 403 | Switching to a company you don't belong to. | You're not a member of that company. |
| 11006 | `COMPANY_NOT_FOUND` | `not-found` | 404 | No company has this id (or it's a personal workspace where a company is needed). | We couldn't find that company. |
| 11101 | `MEMBER_NOT_FOUND` | `not-found` | 404 | No member with this id in the active company. | We couldn't find that person. Reload the list. |
| 11102 | `MEMBER_CHANGED_MEANWHILE` | `conflict` | 409 | Concurrent edit: the member's `updatedAt` doesn't match the one the client loaded. | Someone else changed this person at the same time. Reload, then try again. |
| 11103 | `CANNOT_CHANGE_OWN_ACCESS` | `forbidden` | 403 | Changing your own role or status. | You can't change your own role or status. Ask another admin. |
| 11104 | `SUPER_ADMIN_PROTECTED` | `forbidden` | 403 | Changing the Super admin's role or status (only a seat transfer changes it). | Nobody can change the Super admin. They can transfer the seat on the Company page first. |
| 11105 | `ROLE_GRANT_NOT_ALLOWED` | `forbidden` | 403 | Giving a role with permissions you lack, giving a role to yourself, or giving one to the Super admin. | You can only give roles with permissions you have yourself, and never to yourself or the Super admin. |
| 11106 | `ONLY_SUPER_ADMIN_TRANSFERS` | `forbidden` | 403 | Someone other than the Super admin tries to transfer the seat. | Only the Super admin can transfer the seat. |
| 11107 | `TRANSFER_TARGET_NOT_ACTIVE_ADMIN` | `forbidden` | 403 | The seat transfer names yourself, an inactive member, or someone who isn't an Admin. | The Super admin seat can only go to an active Admin. |
| 11108 | `SUPER_ADMIN_SEAT_CHANGED` | `conflict` | 409 | The Super admin seat moved between loading and transferring it. | The Super admin seat changed meanwhile. Reload, then try again. |
| 11201 | `ROLE_NOT_FOUND` | `not-found` | 404 | No role with this id in the active company. | We couldn't find that role. Reload the list. |
| 11202 | `ROLE_NAME_TAKEN` | `conflict` | 409 | The role name is already used in this company, or is reserved for a built-in role. | A role with this name already exists, or the name is reserved. Choose another name. |
| 11203 | `ROLE_PERMISSIONS_EXCEED_YOURS` | `forbidden` | 403 | Creating or editing a role with permissions you don't have yourself. | A role can only hold permissions you have yourself. |
| 11204 | `ADMIN_ROLE_FIXED` | `forbidden` | 403 | Changing the permissions of the built-in Admin role. | The Admin role always has every permission. |
| 11205 | `BUILT_IN_ROLE_NAME_FIXED` | `forbidden` | 403 | Renaming a built-in role. | Built-in roles keep their name. |
| 11206 | `BUILT_IN_ROLE_UNDELETABLE` | `forbidden` | 403 | Deleting a built-in role. | Built-in roles can't be deleted. |
| 11207 | `ROLE_DELETE_EXCEEDS_YOURS` | `forbidden` | 403 | Deleting a role whose permissions you don't have yourself. | You can only delete roles whose permissions you have yourself. |
| 11208 | `ROLE_REASSIGN_SAME_ROLE` | `invalid-request` | 400 | Deleting a role and moving its people to that same role. | Choose a different role to move people to. |
| 11209 | `ROLE_IN_USE` | `role-in-use` | 409 | Deleting a role people still hold, without naming a role to move them to. | {{count}} people have this role. Choose a role to move them to first. |
| 11210 | `ROLE_REASSIGN_NEEDS_MANAGE` | `forbidden` | 403 | Moving people to another role while deleting one, without permission to manage people. | Moving people to another role needs permission to manage people. |
| 11211 | `ROLE_REASSIGN_TARGET_EXCEEDS_YOURS` | `forbidden` | 403 | Moving people to a role whose permissions you don't have yourself. | You can only move people to a role whose permissions you have yourself. |
| 11212 | `ROLE_JUST_ASSIGNED` | `role-in-use` | 409 | Race: someone was given the role while it was being deleted. | Someone was just given this role. Try again. |
| 11213 | `ROLE_CHANGED_MEANWHILE` | `conflict` | 409 | Concurrent edit: the role's `updatedAt` doesn't match the one the client loaded. | Someone else changed this role at the same time. Reload, then try again. |
| 11214 | `CUSTOM_ROLE_LIMIT` | `limit-reached` | 409 | The company already has the maximum number of custom roles. | A company can have at most {{max}} custom roles. Delete one first. |
| 11301 | `INVITATION_NOT_FOUND` | `not-found` | 404 | An admin action names an invitation id that doesn't exist in this company. | We couldn't find that invitation. Reload the list. |
| 11302 | `INVITATION_NO_LONGER_VALID` | `not-found` | 404 | The invitation link is unknown, expired, revoked or already used. | This invitation is no longer valid. Ask for a new link. |
| 11303 | `INVITATION_FOR_OTHER_EMAIL` | `forbidden` | 403 | The invitation is for another email than the one registering or signed in. | This invitation is for {{email}}. Sign in or sign up with that email. |
| 11304 | `ALREADY_A_MEMBER` | `conflict` | 409 | Inviting someone who is already an active member. | {{email}} is already a member. |
| 11305 | `COMPANY_ALREADY_HAS_SUPER_ADMIN` | `conflict` | 409 | Accepting a Super admin invitation for a company whose seat was taken meanwhile. | This company already has a Super admin. |

## 12 Meetings and personal rooms

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 12001 | `MEETING_NOT_FOUND` | `not-found` | 404 | The meeting doesn't exist, or it isn't visible to you. Merged on purpose: permission is checked before existence, so a guessed id can't reveal that a meeting exists. | We couldn't find that meeting. |
| 12002 | `MEETING_CHANGED_MEANWHILE` | `conflict` | 409 | Concurrent edit: the meeting's `updatedAt` doesn't match the one the client loaded. | Someone else changed this meeting at the same time. We loaded the latest: check it, then save again. |
| 12003 | `MEETING_CANCELLED_NO_EDIT` | `meeting-cancelled` | 410 | Editing a meeting that was cancelled. | This meeting was cancelled, so it can't be changed. |
| 12004 | `CANNOT_EDIT_MEETING` | `forbidden` | 403 | Editing a meeting you don't organize, co-host or manage. | Only the organizer, co-hosts and admins can change this meeting. |
| 12005 | `CANNOT_CANCEL_MEETING` | `forbidden` | 403 | Cancelling a meeting you don't organize, co-host or manage. | Only the organizer, co-hosts and admins can cancel this meeting. |
| 12006 | `COHOSTS_MUST_BE_MEMBERS` | `invalid-request` | 400 | A co-host email doesn't belong to an active member of the company. | Co-hosts must be members of the company: {{emails}} |
| 12007 | `TOO_MANY_INVITEES` | `invalid-request` | 400 | More invitees than a meeting allows. | Invite at most {{max}} people. |
| 12101 | `PERSONAL_ROOM_NOT_FOUND` | `not-found` | 404 | You have no personal room in the active workspace. | We couldn't find your personal room. Reload the page. |
| 12102 | `PERSONAL_ROOM_NOT_CREATABLE` | `invalid-request` | 400 | `POST /meetings` with `type: personal_room`: personal rooms are made by DMeet. | Your personal room is made for you. Open it from Meetings. |
| 12103 | `PERSONAL_ROOM_NOT_COMPANY_ONLY` | `invalid-request` | 400 | Setting a personal room to "company members only". | A personal room is for anyone or signed-in people, not one company. |
| 12104 | `PERSONAL_ROOM_UNDELETABLE` | `invalid-request` | 400 | Cancelling (deleting) a personal room. | A personal room can't be deleted. Regenerate its link instead. |

## 13 Insights and reports

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 13001 | `INSIGHTS_NOT_IN_ROLE` | `forbidden` | 403 | Your role includes no Insights permission. | Your role doesn't include Insights. |
| 13002 | `SESSION_NOT_FOUND` | `not-found` | 404 | The meeting session doesn't exist, or you may not view it. Merged on purpose, so a guessed id can't reveal that a session exists. | We couldn't find that session. |

## 14 Platform administration

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 14001 | `COMPANY_ALREADY_HAS_PEOPLE` | `conflict` | 409 | DMeet staff send a Super admin invitation for a company that already has an owner or people. | This company already has people. Its Super admin can only change with set-company-owner. |
| 14002 | `OWNER_LINK_SENT_MEANWHILE` | `conflict` | 409 | Race: another staff member sent a new Super admin link at the same moment. | Someone else just sent a new link. Reload, then try again. |

## 20 Joining a meeting

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 20001 | `MEETING_CODE_UNKNOWN` | `meeting-not-found` |  | No meeting has this code: it was never made in DMeet, or its link was replaced. | There's no meeting with this code. Check the link. |
| 20002 | `MEETING_ENDED` | `meeting-ended` | 410 | The host ended the meeting, or its link ended with it. | This meeting has ended. |
| 20003 | `MEETING_CANCELLED` | `meeting-ended` (API: `meeting-cancelled`) | 410 | The meeting was cancelled (`meeting-ended` on the WebSocket, `meeting-cancelled` in the API). | This meeting was cancelled. |
| 20004 | `MEETING_ENDED_WHILE_JOINING` | `meeting-ended` |  | The meeting ended (or your connection closed) while you were being put into the media room. | This meeting ended while you were joining. |
| 20005 | `MEETING_LOCKED` | `meeting-locked` |  | A host locked the meeting: nobody new can join. | This meeting is locked. Ask the host to unlock it. |
| 20006 | `MEETING_FULL` | `meeting-full` |  | The meeting has as many people (in it and waiting) as its settings allow. | This meeting is full. |
| 20007 | `REMOVED_FROM_MEETING` | `denied` |  | A host removed this signed-in user and blocked them from rejoining this live session of the meeting. | A host removed you from this meeting, so you can't rejoin it. |
| 20101 | `JOIN_TICKET_REQUIRED` | `ticket-required` |  | The meeting needs a join ticket (sign-in, company only or passcode), and the join had none. | This meeting needs you to sign in or enter a passcode first. |
| 20102 | `JOIN_TICKET_INVALID` | `ticket-invalid` |  | The join ticket's signature is wrong or it has expired. Merged on purpose: telling them apart helps only someone forging tickets. The server log keeps which one it was. | Your meeting pass expired. Reload the page and try again. |
| 20103 | `JOIN_TICKET_OTHER_MEETING` | `ticket-invalid` |  | The join ticket was issued for another meeting code. | This meeting pass is for another meeting. Reload the page and try again. |
| 20104 | `SIGN_IN_TO_JOIN` | `sign-in-required` | 401 | The meeting is for signed-in people, and the request has no account. | Sign in to join this meeting. |
| 20105 | `COMPANY_MEMBERS_ONLY` | `company-only` | 403 | The meeting is for its company's members, and you aren't one. | Only people in this company can join. |
| 20106 | `PASSCODE_REQUIRED` | `passcode-required` | 403 | The meeting has a passcode, and none was given. | Enter the meeting passcode. |
| 20107 | `PASSCODE_WRONG` | `passcode-wrong` | 403 | The passcode given doesn't match the meeting's. | That passcode is not right. Check it with the organizer. |
| 20108 | `NAME_REQUIRED` | `invalid-request` | 400 | A join ticket was asked for without a display name (and there is no account name to use). | Enter your name. |
| 20201 | `NOT_ADMITTED` | `denied` |  | A host turned down your request to join from the waiting room. | The host didn't let you in. |
| 20202 | `REJOIN_SENT_TO_WAITING_ROOM` | `denied` |  | On reconnect, the meeting put you in its waiting room instead of back in (for example it was locked). | You couldn't get back in: the meeting moved you to its waiting room. Join again. |
| 20203 | `JOIN_CANCELLED` | `connection-failed` |  | You left (or the connection closed) while waiting to be let in. | Joining was cancelled. |

## 21 In-meeting actions and moderation

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 21001 | `NOT_IN_MEETING` | `not-joined` |  | A request arrived before joining, or after leaving or being removed. | You're not in the meeting any more. Rejoin to continue. |
| 21002 | `HOSTS_AND_COHOSTS_ONLY` | `forbidden` |  | A host or co-host action from a participant. | Only hosts and co-hosts can do this. |
| 21003 | `HOST_ONLY_END` | `forbidden` |  | Ending the meeting for everyone, by someone who isn't the host. | Only the host can end the meeting for everyone. |
| 21004 | `HOST_ONLY_ROLES` | `forbidden` |  | Changing someone's role, by someone who isn't the host. | Only the host can change roles. |
| 21101 | `CHAT_OFF` | `forbidden` |  | Chat is turned off in this meeting's settings, and someone sent a chat message. | Chat is turned off in this meeting. |
| 21102 | `REACTIONS_OFF` | `forbidden` |  | Reactions are turned off in this meeting's settings, and someone sent one. | Reactions are turned off in this meeting. |
| 21103 | `UNMUTE_NOT_ALLOWED` | `forbidden` |  | A host turned off self-unmute, and a participant who wasn't asked to speak tried to unmute. | A host turned off unmuting. Raise your hand to ask to speak. |
| 21104 | `CHAT_BLOCKED` | `forbidden` |  | A host or co-host turned off chat for this one participant, and they sent a message (public or private). | A host turned off chat for you. You can still read messages. |
| 21105 | `CANNOT_BLOCK_MODERATOR_CHAT` | `forbidden` |  | A host or co-host tried to turn off chat for a host or co-host (or themselves): they can always chat. | Hosts and co-hosts can always chat. |
| 21201 | `PARTICIPANT_NOT_FOUND` | `not-found` |  | The person an action names isn't in the meeting (they left). | That person has left the meeting. |
| 21202 | `WAITING_PERSON_GONE` | `not-found` |  | Admitting or denying someone who is no longer waiting: already let in or turned away (maybe by another host), or they left. | That person is no longer waiting. Another host may have let them in. |
| 21203 | `CANNOT_REMOVE_SELF` | `invalid-request` |  | A host or co-host tries to remove themselves (that's leaving). | You can't remove yourself. Use Leave instead. |
| 21204 | `COHOST_CANNOT_REMOVE_HOST` | `forbidden` |  | A co-host tries to remove the host. | Co-hosts can't remove the host. |
| 21205 | `CANNOT_CHANGE_OWN_ROLE` | `invalid-request` |  | The host tries to change their own role (hand over host to someone else instead). | You can't change your own role. Make someone else host instead. |
| 21301 | `SCREEN_SHARE_HOSTS_ONLY` | `forbidden` |  | Screen sharing is for hosts and co-hosts in this meeting, and a participant tried to share. | Only hosts can share their screen in this meeting. |
| 21302 | `COHOST_CANNOT_STOP_HOST_SHARE` | `forbidden` |  | A co-host tried to stop the host's screen share. | Co-hosts can't stop the host's screen share. |
| 21303 | `COHOST_CANNOT_STOP_HOST_VIDEO` | `forbidden` |  | A co-host tried to turn off the host's camera. | Co-hosts can't turn off the host's camera. |

## 30 Camera, microphone and screen capture

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 30001 | `CAMERA_BLOCKED_BY_BROWSER` | `media-permission-denied` |  | `NotAllowedError`: the site's camera permission is set to Block in the browser. | Your browser blocks the camera for this site. Allow it in the site settings (the icon next to the address), then try again. |
| 30002 | `CAMERA_BLOCKED_BY_SYSTEM` | `media-permission-denied` |  | `NotAllowedError` "by system": the operating system's privacy settings block the camera for the browser. | Your computer's privacy settings block the camera for this browser. Allow it there, then try again. |
| 30003 | `CAMERA_PROMPT_DISMISSED` | `media-permission-denied` |  | `NotAllowedError` "dismissed": the permission prompt was closed without a choice. Asking again can work. | The camera request was closed without an answer. Try again and choose Allow. |
| 30004 | `CAMERA_NOT_ALLOWED_HERE` | `media-permission-denied` |  | `SecurityError`: the page isn't secure (https), or an iframe lacks `allow="camera"`. | The camera can't be used on this page. Open DMeet directly over https. |
| 30005 | `CAMERA_IN_USE` | `media-error` |  | `NotReadableError` / `TrackStartError`: another app holds the camera (common on Windows), or a driver fault. | Your camera is busy. Close other apps that use it, then try again. |
| 30006 | `CAMERA_NOT_FOUND` | `media-device-not-found` |  | `NotFoundError` / `DevicesNotFoundError`: there is no camera at all. | No camera was found. Connect one, then try again. |
| 30007 | `CAMERA_SELECTED_MISSING` | `media-device-not-found` |  | `OverconstrainedError` on `deviceId`: the chosen camera was unplugged. | The camera you chose is not connected. Pick another one in Settings. |
| 30008 | `CAMERA_SETTINGS_UNSUPPORTED` | `media-device-not-found` |  | `OverconstrainedError` on another constraint: the camera can't do the requested size or frame rate. | Your camera can't use these settings. Pick another camera in Settings. |
| 30009 | `CAMERA_START_ABORTED` | `media-error` |  | `AbortError`: the browser stopped starting the camera. | Starting the camera was interrupted. Try again. |
| 30010 | `CAMERA_FAILED` | `media-error` |  | Any other camera failure. The browser's own error is the `cause`. | Your camera couldn't start. Try again, or pick another camera in Settings. |
| 30101 | `MICROPHONE_BLOCKED_BY_BROWSER` | `media-permission-denied` |  | `NotAllowedError`: the site's microphone permission is set to Block in the browser. | Your browser blocks the microphone for this site. Allow it in the site settings (the icon next to the address), then try again. |
| 30102 | `MICROPHONE_BLOCKED_BY_SYSTEM` | `media-permission-denied` |  | `NotAllowedError` "by system": the operating system's privacy settings block the microphone for the browser. | Your computer's privacy settings block the microphone for this browser. Allow it there, then try again. |
| 30103 | `MICROPHONE_PROMPT_DISMISSED` | `media-permission-denied` |  | `NotAllowedError` "dismissed": the permission prompt was closed without a choice. Asking again can work. | The microphone request was closed without an answer. Try again and choose Allow. |
| 30104 | `MICROPHONE_NOT_ALLOWED_HERE` | `media-permission-denied` |  | `SecurityError`: the page isn't secure (https), or an iframe lacks `allow="microphone"`. | The microphone can't be used on this page. Open DMeet directly over https. |
| 30105 | `MICROPHONE_IN_USE` | `media-error` |  | `NotReadableError` / `TrackStartError`: another app holds the microphone, or a driver fault. | Your microphone is busy. Close other apps that use it, then try again. |
| 30106 | `MICROPHONE_NOT_FOUND` | `media-device-not-found` |  | `NotFoundError` / `DevicesNotFoundError`: there is no microphone at all. | No microphone was found. Connect one, then try again. |
| 30107 | `MICROPHONE_SELECTED_MISSING` | `media-device-not-found` |  | `OverconstrainedError` on `deviceId`: the chosen microphone was unplugged. | The microphone you chose is not connected. Pick another one in Settings. |
| 30108 | `MICROPHONE_SETTINGS_UNSUPPORTED` | `media-device-not-found` |  | `OverconstrainedError` on another constraint: the microphone can't do the requested settings. | Your microphone can't use these settings. Pick another microphone in Settings. |
| 30109 | `MICROPHONE_START_ABORTED` | `media-error` |  | `AbortError`: the browser stopped starting the microphone. | Starting the microphone was interrupted. Try again. |
| 30110 | `MICROPHONE_FAILED` | `media-error` |  | Any other microphone failure. The browser's own error is the `cause`. | Your microphone couldn't start. Try again, or pick another microphone in Settings. |
| 30201 | `SCREEN_SHARE_CANCELLED` | `media-permission-denied` |  | `NotAllowedError` from `getDisplayMedia` without "system": the person closed the screen picker. | Screen sharing was cancelled. |
| 30202 | `SCREEN_SHARE_BLOCKED_BY_SYSTEM` | `media-permission-denied` |  | "Permission denied by system": the operating system blocks screen recording for the browser (macOS Screen Recording). | Your computer's privacy settings block screen sharing for this browser. Allow screen recording there, then try again. |
| 30203 | `SCREEN_SHARE_NOT_ALLOWED_HERE` | `media-permission-denied` |  | `SecurityError`: the page isn't secure, or an iframe lacks `allow="display-capture"`. | Screen sharing can't be used on this page. Open DMeet directly over https. |
| 30204 | `SCREEN_SHARE_NOT_SUPPORTED` | `media-error` |  | There is no `getDisplayMedia` here (most mobile browsers, or React Native without screen capture). | This browser or device can't share its screen. Try a computer with a recent browser. |
| 30205 | `SCREEN_SHARE_UNREADABLE` | `media-error` |  | `NotReadableError`: the screen could not be read (a protected window, or an OS fault). | Your screen couldn't be captured. Pick another window or screen, then try again. |
| 30206 | `SCREEN_SHARE_FAILED` | `media-error` |  | Any other screen sharing failure. The browser's own error is the `cause`. | Screen sharing couldn't start. Try again. |
| 30301 | `DEVICE_SWITCH_FAILED` | `media-error` |  | Swapping the camera or microphone track on the sending connection failed (`replaceTrack`). | Couldn't switch to that device. Try again, or pick another one. |
| 30401 | `VIDEO_EFFECT_NOT_SUPPORTED` | `media-error` |  | This browser or device can't run background effects. `reason` says why: no-webgl2, software-renderer, mobile-browser, no-worker or no-wasm. | Background effects aren't supported on this browser or device. |
| 30402 | `VIDEO_EFFECT_BLOCKED_BY_CSP` | `media-error` |  | The page's Content-Security-Policy blocks the effects engine: `'wasm-unsafe-eval'` or `worker-src` is missing. | This site's security settings block background effects. Contact your DMeet admin. |
| 30403 | `VIDEO_EFFECT_LOAD_FAILED` | `media-error` |  | The effects engine's model, WebAssembly or worker couldn't be downloaded (offline, or a wrong asset URL). | Couldn't load background effects. Check your connection and try again. |
| 30404 | `VIDEO_EFFECT_IMAGE_INVALID` | `media-error` |  | The background image couldn't be read: a type other than JPEG, PNG or WebP, a corrupt file, or a URL that failed. | Couldn't read that background image. Choose a JPEG, PNG or WebP image. |
| 30405 | `VIDEO_EFFECT_IMAGE_TOO_LARGE` | `media-error` |  | The background image is over the size limit (`maxMb`). | That background image is over {{maxMb}} MB. Choose a smaller one. |
| 30406 | `VIDEO_EFFECT_START_FAILED` | `media-error` |  | Any other failure while starting a background effect. The camera was turned off so the raw background isn't sent. | Your background couldn't start, so your camera was turned off. Turn it on again, or try another background. |
| 30407 | `VIDEO_EFFECT_STOPPED` | `media-error` |  | A running background effect failed (GPU context lost, frames stalled). The camera was turned off so the raw background isn't sent. | Your background effect stopped, so your camera was turned off. Turn it on again, or choose the effect again. |

## 31 Sending and receiving media

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 31001 | `MEDIA_SERVER_UNREACHABLE` | `media-server-error` |  | The DMeet server couldn't open a session on the media server. | The meeting's media service isn't answering. Try again in a moment. |
| 31002 | `MEDIA_ROOM_CREATE_FAILED` | `media-server-error` |  | The media server refused to create the meeting's media room. | The meeting's audio and video couldn't be set up. Try again in a moment. |
| 31003 | `MEDIA_ROOM_JOIN_FAILED` | `media-server-error` |  | The media server refused to put you into the meeting's media room. | Your audio and video couldn't connect to the meeting. Try again in a moment. |
| 31004 | `PUBLISH_FAILED` | `media-server-error` |  | The media server refused your media offer (`publish`). | Your audio and video couldn't be sent. Try again in a moment. |
| 31005 | `PUBLISH_NO_ANSWER` | `media-server-error` |  | The media server accepted your offer but sent no answer. | Your audio and video couldn't be sent: the meeting didn't answer. Try again. |
| 31006 | `NO_SUBSCRIBER_OFFER` | `invalid-request` |  | `subscriber-answer` without a subscriber offer to answer. | The video connection got out of step. It will fix itself in a moment. |
| 31007 | `MEDIA_NOT_CONNECTED` | `not-joined` |  | A media request while you have no media connection on the server (it was lost, or is being rebuilt). | Your audio and video are reconnecting. Try again in a moment. |
| 31101 | `START_SENDING_FAILED` | `media-error` |  | The browser couldn't make or apply the offer/answer for sending media. | Your audio and video couldn't start sending. Try again, or rejoin. |

## 40 Connection and network

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 40001 | `SERVER_UNREACHABLE` | `connection-failed` |  | The WebSocket to the DMeet server never opened. | Couldn't reach the meeting server. Check your connection. |
| 40002 | `CONNECTION_CLOSED` | `connection-failed` |  | The WebSocket closed while requests were waiting for an answer. | The connection to the meeting closed. Try again. |
| 40003 | `NOT_CONNECTED` | `connection-failed` |  | A request was made while the WebSocket was down. | You're not connected to the meeting right now. Try again in a moment. |
| 40004 | `SERVER_TIMEOUT` | `timeout` |  | The DMeet server didn't answer within the request timeout (`requestTimeoutMs`). | The meeting server didn't answer in time. Try again. |
| 40005 | `CLOSED_BY_APP` | `connection-failed` |  | The app closed the connection (leave, or a new connection) while requests were waiting. | The connection was closed. |
| 40006 | `CONNECTION_LOST` | `connection-failed` |  | The connection dropped while reconnecting was off, or before there was a seat to come back to. | Your connection to the meeting was lost. |
| 40007 | `RECONNECT_FAILED` | `connection-failed` |  | About 25 seconds of reconnect attempts all failed. | We couldn't reconnect you to the meeting. Check your connection and join again. |
| 40101 | `API_UNREACHABLE` | `network-error` |  | `fetch` to the DMeet API threw: offline, DNS, CORS or the API is down. | Couldn't reach DMeet. Check your connection. |
| 40102 | `CREATE_STILL_RUNNING` | `conflict` | 409 | An `Idempotency-Key` retry arrived while the first request was still running. | This is still being created. Wait a moment, then reload. |

## 41 Rate limits

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 41001 | `TOO_MANY_MEETING_REQUESTS` | `rate-limited` |  | The connection sent more requests than its limit allows. Flooding on gets the connection closed (1008). | Too many actions at once. Slow down and try again. |
| 41002 | `TOO_MANY_API_REQUESTS` | `rate-limited` | 429 | The DMeet API's request limit for this client or route was reached. | Too many tries. Wait a minute and try again. |
| 41003 | `TOO_MANY_PASSWORD_TRIES` | `rate-limited` | 429 | Too many wrong passwords for this email (10 in 15 minutes from one address, or 100 in 24 hours from anywhere). The same for an email that has no account, so it doesn't reveal which ones do. | Too many wrong passwords. Try again in {{minutes}} min. |

## 50 Server problems

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 50001 | `MEETING_SERVER_INTERNAL` | `internal-error` |  | An unexpected failure on the DMeet server. The log line with the same ref has the details. | Something went wrong on our side. Please try again. |
| 50002 | `API_INTERNAL` | `internal-error` | 500 | An unexpected failure in the DMeet API. The log line with the same ref has the details. | Something went wrong on our side. Please try again. |
| 50003 | `MEETING_STORE_UNAVAILABLE` | `service-unavailable` |  | The DMeet server can't reach its meeting store (Valkey) and has no cached policy for this code. | DMeet can't check this meeting right now. Try again in a moment. |
| 50004 | `JOIN_TICKETS_NOT_CONFIGURED` | `ticket-invalid` |  | The DMeet server has no secret to check join tickets with (a configuration fault). | This meeting server can't check meeting passes. Contact your DMeet admin. |
| 50005 | `MEETING_CODE_NOT_CREATED` | `internal-error` | 500 | The API couldn't find a free meeting code after several tries. | We couldn't create a meeting link. Please try again. |
| 50006 | `SDK_UNEXPECTED` | `internal-error` |  | Something that isn't a DMeetError was thrown inside `join()` (a bug in the SDK or the platform). | Something unexpected went wrong while joining. Reload the page and try again. |
| 50007 | `EMAIL_UNAVAILABLE` | `service-unavailable` | 503 | Asking for a password reset while the server can't send email (not set up, refused by the mailbox, or over its limit). The same for every email. | DMeet can't send email right now. Try again later, or contact the DMeet team. |

## 90 Invalid requests

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 90001 | `API_INVALID_INPUT` | `invalid-request` | 400 | The request body or query doesn't match the API's schema. `field` is where, `issue` the schema's text. | Some details aren't right. Check the form and try again. |
| 90002 | `API_BODY_NOT_JSON` | `invalid-request` | 400 | The request body isn't JSON, or is empty while the content type says JSON. | The app sent something DMeet couldn't read. Reload the page and try again. |
| 90003 | `API_BODY_TOO_LARGE` | `invalid-request` | 413 | The request body is larger than the API accepts. | That's too much to send at once. Make it shorter and try again. |
| 90004 | `API_UNSUPPORTED_CONTENT_TYPE` | `invalid-request` | 415 | The request's content type isn't one the API reads. | The app sent something DMeet couldn't read. Reload the page and try again. |
| 90005 | `API_BAD_REQUEST` | `invalid-request` | 400 | Any other request the web framework refused before it reached a route. The raw reason is logged. | That request couldn't be read. Reload the page and try again. |
| 90006 | `API_UNKNOWN_ENDPOINT` | `not-found` | 404 | No API endpoint matches this method and path. | That isn't available. Reload the page; DMeet may have been updated. |
| 90007 | `PAGE_LINK_INVALID` | `invalid-request` | 400 | A list cursor (page link) that can't be decoded. | That page of the list isn't valid any more. Reload the list. |
| 90101 | `WS_UNKNOWN_METHOD` | `invalid-request` |  | A WebSocket request names a method the protocol doesn't have. The name is in the server log. | This version of the app doesn't match the meeting server. Reload the page. |
| 90102 | `WS_INVALID_PARAMS` | `invalid-request` |  | A WebSocket request's params don't match the method's schema. `field` is where. | The app sent something the meeting server couldn't read. Reload the page and try again. |
| 90103 | `WS_ALREADY_JOINED` | `already-joined` |  | `join` on a connection that already joined (or waits to join) a meeting. | You're already in this meeting. |

## 91 SDK usage and environment

| Id | Name | Code | HTTP | Cause | What people see (English) |
|---|---|---|---|---|---|
| 91001 | `WEBRTC_NOT_SUPPORTED` | `webrtc-not-supported` |  | No WebRTC here: a page not served over https or localhost, or React Native without `webrtc` passed in. | This browser can't make video calls. Try a recent Chrome, Edge, Firefox or Safari. |
| 91002 | `JOIN_ALREADY_CALLED` | `invalid-state` |  | `join()` was called on a Meeting that already joined or ended. Make a new one with `dmeet.meeting()`. | This meeting page was already used. Reload the page to join again. |
| 91003 | `DISPLAY_NAME_REQUIRED` | `invalid-request` |  | `join()` without a display name. | Enter your name. |
| 91004 | `UNKNOWN_VIDEO_QUALITY` | `invalid-request` |  | `setVideoQuality()` with a quality other than low, medium or high. | That video quality isn't available. Reload the page and try again. |
| 91005 | `NOT_CONNECTED_YET` | `invalid-state` |  | A request before the meeting connected, or after it ended. | You're not connected to the meeting yet. Try again in a moment. |
| 91006 | `NOT_IN_MEETING_STATE` | `invalid-state` |  | A method that needs you in the meeting was called in another state (connecting, waiting, ended…). | That can't be done right now: you're not in the meeting. Try again once you're in. |
| 91007 | `NOT_SENDING_SOURCE` | `invalid-state` |  | A track swap for a source that has no sending slot yet. | That device isn't ready yet. Try again in a moment. |
| 91008 | `SERVER_URL_INVALID` | `connection-failed` |  | `serverUrl` isn't a URL the platform's WebSocket accepts. The URL is in the `cause`. | The meeting server address in this app isn't valid. Contact your DMeet admin. |
| 91009 | `VIDEO_EFFECTS_NOT_CONFIGURED` | `invalid-state` |  | `setVideoEffect()` or `JoinOptions.videoEffect` with an effect, but no `videoEffects` engine was passed to `new DMeet()`. | Background effects aren't set up in this app. |
| 91010 | `VIDEO_EFFECT_INVALID` | `invalid-request` |  | A background effect with an unknown `type`, a `strength` outside 0 to 1, or no `source`. `field` is where. | That background setting isn't valid. |

