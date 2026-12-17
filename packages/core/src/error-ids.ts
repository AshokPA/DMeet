/**
 * DMeet error ids: the one registry of every failure DMeet can report.
 *
 * Every id is five digits. The first two are the category ({@link ERROR_CATEGORIES}), the last three
 * the cause. An id is stable forever: it is never reused and never changes meaning. A cause that is no
 * longer produced stays here with `retired: true`.
 *
 * Each entry holds:
 * - `id`: the number people read out to support ("Error 20107");
 * - `code`: the older string code for the same cause (`DMeetError.code`, the WebSocket and REST
 *   `code`), unchanged so existing apps keep working;
 * - `message`: one fixed developer text in English, with `{{param}}` placeholders. Apps show their own
 *   translated text for the id (`errors.<id>` in `@dmeet/i18n`), never this one;
 * - `status`: the HTTP status, only on ids the DMeet API sends;
 * - `params`: the names of the values that fill the placeholders.
 *
 * The comment above each entry states its exact cause. This file has no runtime imports and uses only
 * erasable TypeScript, so any tool can load it as it is. Import names from `@dmeet/core/errors`.
 */

/** One registry entry. */
export interface ErrorDef {
  readonly id: number;
  readonly code: string;
  readonly message: string;
  readonly status?: number;
  /** The REST code when it differs from the WebSocket one. */
  readonly apiCode?: string;
  readonly params?: readonly string[];
  readonly retired?: boolean;
}

/** Values for an id's message placeholders. */
export type ErrorParams = Readonly<Record<string, string | number>>;

/**
 * Every DMeet error id. Written by `scripts/error-docs.ts` from the entries below; `npm run typecheck`
 * fails when it is out of date (src/error-ids.check.ts).
 */
// error-id-union:start
export type DMeetErrorId =
  | 10001
  | 10002
  | 10003
  | 10004
  | 10005
  | 10006
  | 10007
  | 10101
  | 10102
  | 10103
  | 10104
  | 10105
  | 10106
  | 10107
  | 10108
  | 11001
  | 11002
  | 11003
  | 11004
  | 11005
  | 11006
  | 11101
  | 11102
  | 11103
  | 11104
  | 11105
  | 11106
  | 11107
  | 11108
  | 11201
  | 11202
  | 11203
  | 11204
  | 11205
  | 11206
  | 11207
  | 11208
  | 11209
  | 11210
  | 11211
  | 11212
  | 11213
  | 11214
  | 11301
  | 11302
  | 11303
  | 11304
  | 11305
  | 12001
  | 12002
  | 12003
  | 12004
  | 12005
  | 12006
  | 12007
  | 12101
  | 12102
  | 12103
  | 12104
  | 13001
  | 13002
  | 14001
  | 14002
  | 20001
  | 20002
  | 20003
  | 20004
  | 20005
  | 20006
  | 20007
  | 20101
  | 20102
  | 20103
  | 20104
  | 20105
  | 20106
  | 20107
  | 20108
  | 20201
  | 20202
  | 20203
  | 21001
  | 21002
  | 21003
  | 21004
  | 21101
  | 21102
  | 21103
  | 21104
  | 21105
  | 21201
  | 21202
  | 21203
  | 21204
  | 21205
  | 21301
  | 21302
  | 21303
  | 30001
  | 30002
  | 30003
  | 30004
  | 30005
  | 30006
  | 30007
  | 30008
  | 30009
  | 30010
  | 30101
  | 30102
  | 30103
  | 30104
  | 30105
  | 30106
  | 30107
  | 30108
  | 30109
  | 30110
  | 30201
  | 30202
  | 30203
  | 30204
  | 30205
  | 30206
  | 30301
  | 30401
  | 30402
  | 30403
  | 30404
  | 30405
  | 30406
  | 30407
  | 31001
  | 31002
  | 31003
  | 31004
  | 31005
  | 31006
  | 31007
  | 31101
  | 40001
  | 40002
  | 40003
  | 40004
  | 40005
  | 40006
  | 40007
  | 40101
  | 40102
  | 41001
  | 41002
  | 41003
  | 50001
  | 50002
  | 50003
  | 50004
  | 50005
  | 50006
  | 50007
  | 90001
  | 90002
  | 90003
  | 90004
  | 90005
  | 90006
  | 90007
  | 90101
  | 90102
  | 90103
  | 91001
  | 91002
  | 91003
  | 91004
  | 91005
  | 91006
  | 91007
  | 91008
  | 91009
  | 91010;
// error-id-union:end

/** The category of each two-digit prefix. Ranges not listed are reserved. */
export const ERROR_CATEGORIES = {
  10: 'Sign-in and accounts',
  11: 'Companies, people, roles and invitations',
  12: 'Meetings and personal rooms',
  13: 'Insights and reports',
  14: 'Platform administration',
  20: 'Joining a meeting',
  21: 'In-meeting actions and moderation',
  30: 'Camera, microphone and screen capture',
  31: 'Sending and receiving media',
  40: 'Connection and network',
  41: 'Rate limits',
  50: 'Server problems',
  90: 'Invalid requests',
  91: 'SDK usage and environment',
} as const;

/** A category number (the first two digits of an id). */
export type ErrorCategory = keyof typeof ERROR_CATEGORIES;

/** Fills an entry's `{{param}}` placeholders. Missing values stay as the placeholder. */
export function formatErrorMessage(def: Pick<ErrorDef, 'message'>, params?: ErrorParams): string {
  if (!params) return def.message;
  return def.message.replace(/\{\{(\w+)\}\}/g, (all, name: string) => (params[name] === undefined ? all : String(params[name])));
}

// Codes many entries share, named once (keeps the SDK bundle small).
const UNAUTHORIZED = 'unauthorized';
const FORBIDDEN = 'forbidden';
const CONFLICT = 'conflict';
const INVALID_REQUEST = 'invalid-request';
const NOT_FOUND = 'not-found';
const CONNECTION_FAILED = 'connection-failed';
const MEDIA_PERMISSION_DENIED = 'media-permission-denied';
const MEDIA_ERROR = 'media-error';
const MEDIA_DEVICE_NOT_FOUND = 'media-device-not-found';
const MEDIA_SERVER_ERROR = 'media-server-error';
const INTERNAL_ERROR = 'internal-error';
const INVALID_STATE = 'invalid-state';

// ============================================================ 10 Sign-in and accounts

/** No access token on a route that needs one, or no refresh cookie to renew the sign-in. */
export const SIGN_IN_REQUIRED = { id: 10001, code: UNAUTHORIZED, status: 401, message: 'Please sign in.' } as const satisfies ErrorDef;
/** The session is unknown, was signed out or revoked, or is past its expiry. */
export const SESSION_ENDED = { id: 10002, code: UNAUTHORIZED, status: 401, message: 'Please sign in again.' } as const satisfies ErrorDef;
/** The access token's time ran out or it can't be read. The api-client refreshes it by itself. */
export const ACCESS_TOKEN_EXPIRED = { id: 10003, code: UNAUTHORIZED, status: 401, message: 'Your sign-in expired.' } as const satisfies ErrorDef;
/** The account was deactivated or deleted while one of its sessions was still alive. */
export const ACCOUNT_NOT_ACTIVE = { id: 10004, code: UNAUTHORIZED, status: 401, message: 'This account is no longer active. Please sign in again.' } as const satisfies ErrorDef;
/**
 * Unknown email or wrong password. Merged on purpose: separate ids would tell a stranger which
 * emails have an account. The server log keeps which one it was.
 */
export const WRONG_EMAIL_OR_PASSWORD = { id: 10005, code: UNAUTHORIZED, status: 401, message: 'The email or password is not right.' } as const satisfies ErrorDef;
/** The right password was given, but the account is deactivated. */
export const ACCOUNT_DEACTIVATED = { id: 10006, code: FORBIDDEN, status: 403, message: 'This account is deactivated.' } as const satisfies ErrorDef;
/** The api-client has no access token for a call that needs one, so it didn't call the API. */
export const NOT_SIGNED_IN_CLIENT = { id: 10007, code: UNAUTHORIZED, message: 'Sign in first.' } as const satisfies ErrorDef;
/** Registering with an email that already has an account. Answered only after the invitation checks out. */
export const ACCOUNT_EXISTS = { id: 10101, code: CONFLICT, status: 409, message: 'An account with this email already exists. Sign in instead.' } as const satisfies ErrorDef;
/** Registration is invite-only, and the request named no invitation. */
export const INVITATION_REQUIRED = {
  id: 10102,
  code: 'invitation-required',
  status: 403,
  message: 'Accounts are made from an invitation link. Ask your company admin for one.',
} as const satisfies ErrorDef;
/** `companyName` was sent without a Super admin invitation (only that one names the company). */
export const COMPANY_NAME_NOT_ALLOWED = {
  id: 10103,
  code: INVALID_REQUEST,
  status: 400,
  message: 'Only a Super admin invitation sets the company name.',
} as const satisfies ErrorDef;
/** The password re-entered to confirm a sensitive action (transferring the Super admin seat) is wrong. */
export const PASSWORD_CONFIRM_WRONG = { id: 10104, code: 'password-wrong', status: 403, message: 'That password is not right.' } as const satisfies ErrorDef;
/** Signing out a device session that doesn't exist or isn't yours. */
export const DEVICE_SESSION_NOT_FOUND = { id: 10105, code: NOT_FOUND, status: 404, message: 'That device was not found.' } as const satisfies ErrorDef;
/** A new password that is on the list of common passwords, or is mostly the account's own email or "dmeet". */
export const PASSWORD_TOO_COMMON = {
  id: 10106,
  code: INVALID_REQUEST,
  status: 400,
  message: 'This password is too easy to guess. Choose a less common one.',
} as const satisfies ErrorDef;
/** Changing your password to the one you already have. */
export const PASSWORD_UNCHANGED = { id: 10107, code: INVALID_REQUEST, status: 400, message: 'The new password is the same as the current one.' } as const satisfies ErrorDef;
/**
 * Resetting a password with a link that is unknown, used, replaced by a newer one or expired, or whose
 * account is no longer active. Merged on purpose: separate ids would tell a stranger about an account.
 * The server log keeps the exact cause.
 */
export const PASSWORD_RESET_LINK_INVALID = {
  id: 10108,
  code: NOT_FOUND,
  status: 404,
  message: "This link can't be used. Ask for a new one.",
} as const satisfies ErrorDef;

// ============================================================ 11 Companies, people, roles and invitations

/** The session has no active company or workspace, and the route needs one. */
export const COMPANY_NOT_CHOSEN = { id: 11001, code: FORBIDDEN, status: 403, message: 'Choose a company first.' } as const satisfies ErrorDef;
/** The active workspace is a personal one, and the route exists only for companies. */
export const COMPANIES_ONLY = { id: 11002, code: FORBIDDEN, status: 403, message: 'This is only for companies.' } as const satisfies ErrorDef;
/** Your role lacks the permission this route needs. */
export const PERMISSION_MISSING = { id: 11003, code: FORBIDDEN, status: 403, message: 'Your role does not allow this.' } as const satisfies ErrorDef;
/** The company in the URL isn't the session's active company. */
export const SWITCH_COMPANY_FIRST = { id: 11004, code: FORBIDDEN, status: 403, message: 'Switch to that company first.' } as const satisfies ErrorDef;
/** Switching to a company you don't belong to. */
export const NOT_MEMBER_OF_COMPANY = { id: 11005, code: FORBIDDEN, status: 403, message: 'You are not a member of that company.' } as const satisfies ErrorDef;
/** No company has this id (or it's a personal workspace where a company is needed). */
export const COMPANY_NOT_FOUND = { id: 11006, code: NOT_FOUND, status: 404, message: 'That company was not found.' } as const satisfies ErrorDef;
/** No member with this id in the active company. */
export const MEMBER_NOT_FOUND = { id: 11101, code: NOT_FOUND, status: 404, message: 'That person was not found.' } as const satisfies ErrorDef;
/** Concurrent edit: the member's `updatedAt` doesn't match the one the client loaded. */
export const MEMBER_CHANGED_MEANWHILE = { id: 11102, code: CONFLICT, status: 409, message: 'Someone else changed this person. Reload and try again.' } as const satisfies ErrorDef;
/** Changing your own role or status. */
export const CANNOT_CHANGE_OWN_ACCESS = { id: 11103, code: FORBIDDEN, status: 403, message: 'You cannot change your own role or status.' } as const satisfies ErrorDef;
/** Changing the Super admin's role or status (only a seat transfer changes it). */
export const SUPER_ADMIN_PROTECTED = {
  id: 11104,
  code: FORBIDDEN,
  status: 403,
  message: 'Nobody can change the Super admin. They can transfer the seat first.',
} as const satisfies ErrorDef;
/** Giving a role with permissions you lack, giving a role to yourself, or giving one to the Super admin. */
export const ROLE_GRANT_NOT_ALLOWED = {
  id: 11105,
  code: FORBIDDEN,
  status: 403,
  message: 'You can only give roles with permissions you have yourself, and never to yourself or the Super admin.',
} as const satisfies ErrorDef;
/** Someone other than the Super admin tries to transfer the seat. */
export const ONLY_SUPER_ADMIN_TRANSFERS = { id: 11106, code: FORBIDDEN, status: 403, message: 'Only the Super admin can transfer the seat.' } as const satisfies ErrorDef;
/** The seat transfer names yourself, an inactive member, or someone who isn't an Admin. */
export const TRANSFER_TARGET_NOT_ACTIVE_ADMIN = {
  id: 11107,
  code: FORBIDDEN,
  status: 403,
  message: 'The Super admin seat can only go to an active Admin.',
} as const satisfies ErrorDef;
/** The Super admin seat moved between loading and transferring it. */
export const SUPER_ADMIN_SEAT_CHANGED = {
  id: 11108,
  code: CONFLICT,
  status: 409,
  message: 'The Super admin seat changed meanwhile. Reload and try again.',
} as const satisfies ErrorDef;
/** No role with this id in the active company. */
export const ROLE_NOT_FOUND = { id: 11201, code: NOT_FOUND, status: 404, message: 'That role was not found.' } as const satisfies ErrorDef;
/** The role name is already used in this company, or is reserved for a built-in role. */
export const ROLE_NAME_TAKEN = { id: 11202, code: CONFLICT, status: 409, message: 'A role with this name already exists, or the name is reserved.' } as const satisfies ErrorDef;
/** Creating or editing a role with permissions you don't have yourself. */
export const ROLE_PERMISSIONS_EXCEED_YOURS = {
  id: 11203,
  code: FORBIDDEN,
  status: 403,
  message: 'A role can only hold permissions you have yourself.',
} as const satisfies ErrorDef;
/** Changing the permissions of the built-in Admin role. */
export const ADMIN_ROLE_FIXED = { id: 11204, code: FORBIDDEN, status: 403, message: 'The Admin role always has every permission.' } as const satisfies ErrorDef;
/** Renaming a built-in role. */
export const BUILT_IN_ROLE_NAME_FIXED = { id: 11205, code: FORBIDDEN, status: 403, message: 'Built-in roles keep their name.' } as const satisfies ErrorDef;
/** Deleting a built-in role. */
export const BUILT_IN_ROLE_UNDELETABLE = { id: 11206, code: FORBIDDEN, status: 403, message: 'Built-in roles can’t be deleted.' } as const satisfies ErrorDef;
/** Deleting a role whose permissions you don't have yourself. */
export const ROLE_DELETE_EXCEEDS_YOURS = {
  id: 11207,
  code: FORBIDDEN,
  status: 403,
  message: 'You can only delete roles whose permissions you have yourself.',
} as const satisfies ErrorDef;
/** Deleting a role and moving its people to that same role. */
export const ROLE_REASSIGN_SAME_ROLE = { id: 11208, code: INVALID_REQUEST, status: 400, message: 'Choose a different role to move people to.' } as const satisfies ErrorDef;
/** Deleting a role people still hold, without naming a role to move them to. */
export const ROLE_IN_USE = {
  id: 11209,
  code: 'role-in-use',
  status: 409,
  message: '{{count}} people have this role. Choose a role to move them to first.',
  params: ['count'],
} as const satisfies ErrorDef;
/** Moving people to another role while deleting one, without permission to manage people. */
export const ROLE_REASSIGN_NEEDS_MANAGE = {
  id: 11210,
  code: FORBIDDEN,
  status: 403,
  message: 'Moving people to another role needs permission to manage people.',
} as const satisfies ErrorDef;
/** Moving people to a role whose permissions you don't have yourself. */
export const ROLE_REASSIGN_TARGET_EXCEEDS_YOURS = {
  id: 11211,
  code: FORBIDDEN,
  status: 403,
  message: 'You can only move people to a role whose permissions you have yourself.',
} as const satisfies ErrorDef;
/** Race: someone was given the role while it was being deleted. */
export const ROLE_JUST_ASSIGNED = { id: 11212, code: 'role-in-use', status: 409, message: 'Someone was just given this role. Try again.' } as const satisfies ErrorDef;
/** Concurrent edit: the role's `updatedAt` doesn't match the one the client loaded. */
export const ROLE_CHANGED_MEANWHILE = { id: 11213, code: CONFLICT, status: 409, message: 'Someone else changed this role. Reload and try again.' } as const satisfies ErrorDef;
/** The company already has the maximum number of custom roles. */
export const CUSTOM_ROLE_LIMIT = {
  id: 11214,
  code: 'limit-reached',
  status: 409,
  message: 'A company can have at most {{max}} custom roles.',
  params: ['max'],
} as const satisfies ErrorDef;
/** An admin action names an invitation id that doesn't exist in this company. */
export const INVITATION_NOT_FOUND = { id: 11301, code: NOT_FOUND, status: 404, message: 'That invitation was not found.' } as const satisfies ErrorDef;
/** The invitation link is unknown, expired, revoked or already used. */
export const INVITATION_NO_LONGER_VALID = { id: 11302, code: NOT_FOUND, status: 404, message: 'This invitation is no longer valid.' } as const satisfies ErrorDef;
/** The invitation is for another email than the one registering or signed in. */
export const INVITATION_FOR_OTHER_EMAIL = {
  id: 11303,
  code: FORBIDDEN,
  status: 403,
  message: 'This invitation is for {{email}}.',
  params: ['email'],
} as const satisfies ErrorDef;
/** Inviting someone who is already an active member. */
export const ALREADY_A_MEMBER = { id: 11304, code: CONFLICT, status: 409, message: '{{email}} is already a member.', params: ['email'] } as const satisfies ErrorDef;
/** Accepting a Super admin invitation for a company whose seat was taken meanwhile. */
export const COMPANY_ALREADY_HAS_SUPER_ADMIN = { id: 11305, code: CONFLICT, status: 409, message: 'This company already has a Super admin.' } as const satisfies ErrorDef;

// ============================================================ 12 Meetings and personal rooms

/**
 * The meeting doesn't exist, or it isn't visible to you. Merged on purpose: permission is checked
 * before existence, so a guessed id can't reveal that a meeting exists.
 */
export const MEETING_NOT_FOUND = { id: 12001, code: NOT_FOUND, status: 404, message: 'That meeting was not found.' } as const satisfies ErrorDef;
/** Concurrent edit: the meeting's `updatedAt` doesn't match the one the client loaded. */
export const MEETING_CHANGED_MEANWHILE = {
  id: 12002,
  code: CONFLICT,
  status: 409,
  message: 'Someone else changed this meeting. Reload it and try again.',
} as const satisfies ErrorDef;
/** Editing a meeting that was cancelled. */
export const MEETING_CANCELLED_NO_EDIT = { id: 12003, code: 'meeting-cancelled', status: 410, message: 'This meeting was cancelled.' } as const satisfies ErrorDef;
/** Editing a meeting you don't organize, co-host or manage. */
export const CANNOT_EDIT_MEETING = {
  id: 12004,
  code: FORBIDDEN,
  status: 403,
  message: 'Only the organizer, co-hosts and admins can change this meeting.',
} as const satisfies ErrorDef;
/** Cancelling a meeting you don't organize, co-host or manage. */
export const CANNOT_CANCEL_MEETING = {
  id: 12005,
  code: FORBIDDEN,
  status: 403,
  message: 'Only the organizer, co-hosts and admins can cancel this meeting.',
} as const satisfies ErrorDef;
/** A co-host email doesn't belong to an active member of the company. */
export const COHOSTS_MUST_BE_MEMBERS = {
  id: 12006,
  code: INVALID_REQUEST,
  status: 400,
  message: 'Co-hosts must be members of the company: {{emails}}',
  params: ['emails'],
} as const satisfies ErrorDef;
/** More invitees than a meeting allows. */
export const TOO_MANY_INVITEES = { id: 12007, code: INVALID_REQUEST, status: 400, message: 'Invite at most {{max}} people.', params: ['max'] } as const satisfies ErrorDef;
/** You have no personal room in the active workspace. */
export const PERSONAL_ROOM_NOT_FOUND = { id: 12101, code: NOT_FOUND, status: 404, message: 'Your personal room was not found.' } as const satisfies ErrorDef;
/** `POST /meetings` with `type: personal_room`: personal rooms are made by DMeet. */
export const PERSONAL_ROOM_NOT_CREATABLE = {
  id: 12102,
  code: INVALID_REQUEST,
  status: 400,
  message: 'Your personal room is made for you: open it with GET /me/personal-room.',
} as const satisfies ErrorDef;
/** Setting a personal room to "company members only". */
export const PERSONAL_ROOM_NOT_COMPANY_ONLY = {
  id: 12103,
  code: INVALID_REQUEST,
  status: 400,
  message: 'A personal room is for anyone or signed-in people, not one company.',
} as const satisfies ErrorDef;
/** Cancelling (deleting) a personal room. */
export const PERSONAL_ROOM_UNDELETABLE = {
  id: 12104,
  code: INVALID_REQUEST,
  status: 400,
  message: 'A personal room can’t be deleted. Regenerate its link instead.',
} as const satisfies ErrorDef;

// ============================================================ 13 Insights and reports

/** Your role includes no Insights permission. */
export const INSIGHTS_NOT_IN_ROLE = { id: 13001, code: FORBIDDEN, status: 403, message: 'Your role does not include Insights.' } as const satisfies ErrorDef;
/**
 * The meeting session doesn't exist, or you may not view it. Merged on purpose, so a guessed id can't
 * reveal that a session exists.
 */
export const SESSION_NOT_FOUND = { id: 13002, code: NOT_FOUND, status: 404, message: 'That session was not found.' } as const satisfies ErrorDef;

// ============================================================ 14 Platform administration

/** DMeet staff send a Super admin invitation for a company that already has an owner or people. */
export const COMPANY_ALREADY_HAS_PEOPLE = {
  id: 14001,
  code: CONFLICT,
  status: 409,
  message: 'This company already has people. Use set-company-owner.',
} as const satisfies ErrorDef;
/** Race: another staff member sent a new Super admin link at the same moment. */
export const OWNER_LINK_SENT_MEANWHILE = {
  id: 14002,
  code: CONFLICT,
  status: 409,
  message: 'Someone else just sent a new link. Reload and try again.',
} as const satisfies ErrorDef;

// ============================================================ 20 Joining a meeting

/** No meeting has this code: it was never made in DMeet, or its link was replaced. */
export const MEETING_CODE_UNKNOWN = { id: 20001, code: 'meeting-not-found', message: 'There is no meeting with this code. Check the link.' } as const satisfies ErrorDef;
/** The host ended the meeting, or its link ended with it. */
export const MEETING_ENDED = { id: 20002, code: 'meeting-ended', status: 410, message: 'This meeting has ended.' } as const satisfies ErrorDef;
/** The meeting was cancelled (`meeting-ended` on the WebSocket, `meeting-cancelled` in the API). */
export const MEETING_CANCELLED = {
  id: 20003,
  code: 'meeting-ended',
  apiCode: 'meeting-cancelled',
  status: 410,
  message: 'This meeting was cancelled.',
} as const satisfies ErrorDef;
/** The meeting ended (or your connection closed) while you were being put into the media room. */
export const MEETING_ENDED_WHILE_JOINING = { id: 20004, code: 'meeting-ended', message: 'This meeting ended while you were joining.' } as const satisfies ErrorDef;
/** A host locked the meeting: nobody new can join. */
export const MEETING_LOCKED = { id: 20005, code: 'meeting-locked', message: 'This meeting is locked.' } as const satisfies ErrorDef;
/** The meeting has as many people (in it and waiting) as its settings allow. */
export const MEETING_FULL = { id: 20006, code: 'meeting-full', message: 'This meeting is full.' } as const satisfies ErrorDef;
/** A host removed this signed-in user and blocked them from rejoining this live session of the meeting. */
export const REMOVED_FROM_MEETING = { id: 20007, code: 'denied', message: 'A host removed you from this meeting, and you cannot rejoin it.' } as const satisfies ErrorDef;
/** The meeting needs a join ticket (sign-in, company only or passcode), and the join had none. */
export const JOIN_TICKET_REQUIRED = { id: 20101, code: 'ticket-required', message: 'Sign in or enter the passcode to join this meeting.' } as const satisfies ErrorDef;
/**
 * The join ticket's signature is wrong or it has expired. Merged on purpose: telling them apart helps
 * only someone forging tickets. The server log keeps which one it was.
 */
export const JOIN_TICKET_INVALID = {
  id: 20102,
  code: 'ticket-invalid',
  message: 'Your join ticket is not valid any more. Reload the page to get a new one.',
} as const satisfies ErrorDef;
/** The join ticket was issued for another meeting code. */
export const JOIN_TICKET_OTHER_MEETING = { id: 20103, code: 'ticket-invalid', message: 'This join ticket is for another meeting.' } as const satisfies ErrorDef;
/** The meeting is for signed-in people, and the request has no account. */
export const SIGN_IN_TO_JOIN = { id: 20104, code: 'sign-in-required', status: 401, message: 'Sign in to join this meeting.' } as const satisfies ErrorDef;
/** The meeting is for its company's members, and you aren't one. */
export const COMPANY_MEMBERS_ONLY = { id: 20105, code: 'company-only', status: 403, message: 'Only people in this company can join.' } as const satisfies ErrorDef;
/** The meeting has a passcode, and none was given. */
export const PASSCODE_REQUIRED = { id: 20106, code: 'passcode-required', status: 403, message: 'Enter the meeting passcode.' } as const satisfies ErrorDef;
/** The passcode given doesn't match the meeting's. */
export const PASSCODE_WRONG = { id: 20107, code: 'passcode-wrong', status: 403, message: 'That passcode is not right.' } as const satisfies ErrorDef;
/** A join ticket was asked for without a display name (and there is no account name to use). */
export const NAME_REQUIRED = { id: 20108, code: INVALID_REQUEST, status: 400, message: 'Enter your name.' } as const satisfies ErrorDef;
/** A host turned down your request to join from the waiting room. */
export const NOT_ADMITTED = { id: 20201, code: 'denied', message: 'The host did not let you in.' } as const satisfies ErrorDef;
/** On reconnect, the meeting put you in its waiting room instead of back in (for example it was locked). */
export const REJOIN_SENT_TO_WAITING_ROOM = { id: 20202, code: 'denied', message: 'Could not rejoin: the meeting put you in its waiting room.' } as const satisfies ErrorDef;
/** You left (or the connection closed) while waiting to be let in. */
export const JOIN_CANCELLED = { id: 20203, code: CONNECTION_FAILED, message: 'Join cancelled.' } as const satisfies ErrorDef;

// ============================================================ 21 In-meeting actions and moderation

/** A request arrived before joining, or after leaving or being removed. */
export const NOT_IN_MEETING = { id: 21001, code: 'not-joined', message: 'Join a meeting first.' } as const satisfies ErrorDef;
/** A host or co-host action from a participant. */
export const HOSTS_AND_COHOSTS_ONLY = { id: 21002, code: FORBIDDEN, message: 'Only hosts and co-hosts can do this.' } as const satisfies ErrorDef;
/** Ending the meeting for everyone, by someone who isn't the host. */
export const HOST_ONLY_END = { id: 21003, code: FORBIDDEN, message: 'Only the host can end the meeting.' } as const satisfies ErrorDef;
/** Changing someone's role, by someone who isn't the host. */
export const HOST_ONLY_ROLES = { id: 21004, code: FORBIDDEN, message: 'Only the host can change roles.' } as const satisfies ErrorDef;
/** Chat is turned off in this meeting's settings, and someone sent a chat message. */
export const CHAT_OFF = { id: 21101, code: FORBIDDEN, message: 'Chat is turned off in this meeting.' } as const satisfies ErrorDef;
/** Reactions are turned off in this meeting's settings, and someone sent one. */
export const REACTIONS_OFF = { id: 21102, code: FORBIDDEN, message: 'Reactions are turned off in this meeting.' } as const satisfies ErrorDef;
/** A host turned off self-unmute, and a participant who wasn't asked to speak tried to unmute. */
export const UNMUTE_NOT_ALLOWED = { id: 21103, code: FORBIDDEN, message: 'A host turned off unmuting in this meeting.' } as const satisfies ErrorDef;
/** A host or co-host turned off chat for this one participant, and they sent a message (public or private). */
export const CHAT_BLOCKED = { id: 21104, code: FORBIDDEN, message: 'A host turned off chat for this participant.' } as const satisfies ErrorDef;
/** A host or co-host tried to turn off chat for a host or co-host (or themselves): they can always chat. */
export const CANNOT_BLOCK_MODERATOR_CHAT = { id: 21105, code: FORBIDDEN, message: 'Hosts and co-hosts can always chat.' } as const satisfies ErrorDef;
/** The person an action names isn't in the meeting (they left). */
export const PARTICIPANT_NOT_FOUND = { id: 21201, code: NOT_FOUND, message: 'That person is not in the meeting.' } as const satisfies ErrorDef;
/** Admitting or denying someone who is no longer waiting: already let in or turned away (maybe by another host), or they left. */
export const WAITING_PERSON_GONE = { id: 21202, code: NOT_FOUND, message: 'That person is no longer waiting.' } as const satisfies ErrorDef;
/** A host or co-host tries to remove themselves (that's leaving). */
export const CANNOT_REMOVE_SELF = { id: 21203, code: INVALID_REQUEST, message: 'Use leave() to leave the meeting.' } as const satisfies ErrorDef;
/** A co-host tries to remove the host. */
export const COHOST_CANNOT_REMOVE_HOST = { id: 21204, code: FORBIDDEN, message: 'Co-hosts cannot remove the host.' } as const satisfies ErrorDef;
/** The host tries to change their own role (hand over host to someone else instead). */
export const CANNOT_CHANGE_OWN_ROLE = { id: 21205, code: INVALID_REQUEST, message: 'Hand over host to someone else instead.' } as const satisfies ErrorDef;
/** Screen sharing is for hosts and co-hosts in this meeting, and a participant tried to share. */
export const SCREEN_SHARE_HOSTS_ONLY = { id: 21301, code: FORBIDDEN, message: 'Only hosts can share their screen in this meeting.' } as const satisfies ErrorDef;
/** A co-host tried to stop the host's screen share. */
export const COHOST_CANNOT_STOP_HOST_SHARE = { id: 21302, code: FORBIDDEN, message: "Co-hosts cannot stop the host's screen share." } as const satisfies ErrorDef;
/** A co-host tried to turn off the host's camera. */
export const COHOST_CANNOT_STOP_HOST_VIDEO = { id: 21303, code: FORBIDDEN, message: "Co-hosts cannot turn off the host's camera." } as const satisfies ErrorDef;

// ============================================================ 30 Camera, microphone and screen capture (classified in the SDK)

/** `NotAllowedError`: the site's camera permission is set to Block in the browser. */
export const CAMERA_BLOCKED_BY_BROWSER = { id: 30001, code: MEDIA_PERMISSION_DENIED, message: 'Camera blocked in the browser.' } as const satisfies ErrorDef;
/** `NotAllowedError` "by system": the operating system's privacy settings block the camera for the browser. */
export const CAMERA_BLOCKED_BY_SYSTEM = {
  id: 30002,
  code: MEDIA_PERMISSION_DENIED,
  message: 'Camera blocked by the system.',
} as const satisfies ErrorDef;
/** `NotAllowedError` "dismissed": the permission prompt was closed without a choice. Asking again can work. */
export const CAMERA_PROMPT_DISMISSED = { id: 30003, code: MEDIA_PERMISSION_DENIED, message: 'Camera prompt dismissed.' } as const satisfies ErrorDef;
/** `SecurityError`: the page isn't secure (https), or an iframe lacks `allow="camera"`. */
export const CAMERA_NOT_ALLOWED_HERE = { id: 30004, code: MEDIA_PERMISSION_DENIED, message: 'Camera not allowed on this page.' } as const satisfies ErrorDef;
/** `NotReadableError` / `TrackStartError`: another app holds the camera (common on Windows), or a driver fault. */
export const CAMERA_IN_USE = { id: 30005, code: MEDIA_ERROR, message: 'Camera in use or unreadable.' } as const satisfies ErrorDef;
/** `NotFoundError` / `DevicesNotFoundError`: there is no camera at all. */
export const CAMERA_NOT_FOUND = { id: 30006, code: MEDIA_DEVICE_NOT_FOUND, message: 'No camera found.' } as const satisfies ErrorDef;
/** `OverconstrainedError` on `deviceId`: the chosen camera was unplugged. */
export const CAMERA_SELECTED_MISSING = { id: 30007, code: MEDIA_DEVICE_NOT_FOUND, message: 'Selected camera not found.' } as const satisfies ErrorDef;
/** `OverconstrainedError` on another constraint: the camera can't do the requested size or frame rate. */
export const CAMERA_SETTINGS_UNSUPPORTED = { id: 30008, code: MEDIA_DEVICE_NOT_FOUND, message: 'Camera settings not supported.' } as const satisfies ErrorDef;
/** `AbortError`: the browser stopped starting the camera. */
export const CAMERA_START_ABORTED = { id: 30009, code: MEDIA_ERROR, message: 'Camera start aborted.' } as const satisfies ErrorDef;
/** Any other camera failure. The browser's own error is the `cause`. */
export const CAMERA_FAILED = { id: 30010, code: MEDIA_ERROR, message: 'Camera failed to start.' } as const satisfies ErrorDef;
/** `NotAllowedError`: the site's microphone permission is set to Block in the browser. */
export const MICROPHONE_BLOCKED_BY_BROWSER = { id: 30101, code: MEDIA_PERMISSION_DENIED, message: 'Microphone blocked in the browser.' } as const satisfies ErrorDef;
/** `NotAllowedError` "by system": the operating system's privacy settings block the microphone for the browser. */
export const MICROPHONE_BLOCKED_BY_SYSTEM = {
  id: 30102,
  code: MEDIA_PERMISSION_DENIED,
  message: 'Microphone blocked by the system.',
} as const satisfies ErrorDef;
/** `NotAllowedError` "dismissed": the permission prompt was closed without a choice. Asking again can work. */
export const MICROPHONE_PROMPT_DISMISSED = { id: 30103, code: MEDIA_PERMISSION_DENIED, message: 'Microphone prompt dismissed.' } as const satisfies ErrorDef;
/** `SecurityError`: the page isn't secure (https), or an iframe lacks `allow="microphone"`. */
export const MICROPHONE_NOT_ALLOWED_HERE = { id: 30104, code: MEDIA_PERMISSION_DENIED, message: 'Microphone not allowed on this page.' } as const satisfies ErrorDef;
/** `NotReadableError` / `TrackStartError`: another app holds the microphone, or a driver fault. */
export const MICROPHONE_IN_USE = {
  id: 30105,
  code: MEDIA_ERROR,
  message: 'Microphone in use or unreadable.',
} as const satisfies ErrorDef;
/** `NotFoundError` / `DevicesNotFoundError`: there is no microphone at all. */
export const MICROPHONE_NOT_FOUND = { id: 30106, code: MEDIA_DEVICE_NOT_FOUND, message: 'No microphone found.' } as const satisfies ErrorDef;
/** `OverconstrainedError` on `deviceId`: the chosen microphone was unplugged. */
export const MICROPHONE_SELECTED_MISSING = { id: 30107, code: MEDIA_DEVICE_NOT_FOUND, message: 'Selected microphone not found.' } as const satisfies ErrorDef;
/** `OverconstrainedError` on another constraint: the microphone can't do the requested settings. */
export const MICROPHONE_SETTINGS_UNSUPPORTED = {
  id: 30108,
  code: MEDIA_DEVICE_NOT_FOUND,
  message: 'Microphone settings not supported.',
} as const satisfies ErrorDef;
/** `AbortError`: the browser stopped starting the microphone. */
export const MICROPHONE_START_ABORTED = { id: 30109, code: MEDIA_ERROR, message: 'Microphone start aborted.' } as const satisfies ErrorDef;
/** Any other microphone failure. The browser's own error is the `cause`. */
export const MICROPHONE_FAILED = { id: 30110, code: MEDIA_ERROR, message: 'Microphone failed to start.' } as const satisfies ErrorDef;
/** `NotAllowedError` from `getDisplayMedia` without "system": the person closed the screen picker. */
export const SCREEN_SHARE_CANCELLED = { id: 30201, code: MEDIA_PERMISSION_DENIED, message: 'Screen sharing cancelled.' } as const satisfies ErrorDef;
/** "Permission denied by system": the operating system blocks screen recording for the browser (macOS Screen Recording). */
export const SCREEN_SHARE_BLOCKED_BY_SYSTEM = {
  id: 30202,
  code: MEDIA_PERMISSION_DENIED,
  message: 'Screen sharing blocked by the system.',
} as const satisfies ErrorDef;
/** `SecurityError`: the page isn't secure, or an iframe lacks `allow="display-capture"`. */
export const SCREEN_SHARE_NOT_ALLOWED_HERE = { id: 30203, code: MEDIA_PERMISSION_DENIED, message: 'Screen sharing not allowed on this page.' } as const satisfies ErrorDef;
/** There is no `getDisplayMedia` here (most mobile browsers, or React Native without screen capture). */
export const SCREEN_SHARE_NOT_SUPPORTED = { id: 30204, code: MEDIA_ERROR, message: 'Screen sharing not supported here.' } as const satisfies ErrorDef;
/** `NotReadableError`: the screen could not be read (a protected window, or an OS fault). */
export const SCREEN_SHARE_UNREADABLE = { id: 30205, code: MEDIA_ERROR, message: 'Screen could not be captured.' } as const satisfies ErrorDef;
/** Any other screen sharing failure. The browser's own error is the `cause`. */
export const SCREEN_SHARE_FAILED = { id: 30206, code: MEDIA_ERROR, message: 'Screen sharing failed to start.' } as const satisfies ErrorDef;
/** Swapping the camera or microphone track on the sending connection failed (`replaceTrack`). */
export const DEVICE_SWITCH_FAILED = { id: 30301, code: MEDIA_ERROR, message: 'Could not switch the device.' } as const satisfies ErrorDef;
/**
 * This browser or device can't run background effects. `reason` says why: no-webgl2, software-renderer,
 * mobile-browser, no-worker or no-wasm.
 */
export const VIDEO_EFFECT_NOT_SUPPORTED = {
  id: 30401,
  code: MEDIA_ERROR,
  message: 'Background effects are not supported here ({{reason}}).',
  params: ['reason'],
} as const satisfies ErrorDef;
/** The page's Content-Security-Policy blocks the effects engine: `'wasm-unsafe-eval'` or `worker-src` is missing. */
export const VIDEO_EFFECT_BLOCKED_BY_CSP = { id: 30402, code: MEDIA_ERROR, message: 'The Content-Security-Policy blocks background effects.' } as const satisfies ErrorDef;
/** The effects engine's model, WebAssembly or worker couldn't be downloaded (offline, or a wrong asset URL). */
export const VIDEO_EFFECT_LOAD_FAILED = { id: 30403, code: MEDIA_ERROR, message: 'The background effects engine could not be loaded.' } as const satisfies ErrorDef;
/** The background image couldn't be read: a type other than JPEG, PNG or WebP, a corrupt file, or a URL that failed. */
export const VIDEO_EFFECT_IMAGE_INVALID = { id: 30404, code: MEDIA_ERROR, message: 'The background image could not be read.' } as const satisfies ErrorDef;
/** The background image is over the size limit (`maxMb`). */
export const VIDEO_EFFECT_IMAGE_TOO_LARGE = {
  id: 30405,
  code: MEDIA_ERROR,
  message: 'The background image is over {{maxMb}} MB.',
  params: ['maxMb'],
} as const satisfies ErrorDef;
/** Any other failure while starting a background effect. The camera was turned off so the raw background isn't sent. */
export const VIDEO_EFFECT_START_FAILED = { id: 30406, code: MEDIA_ERROR, message: 'The background effect could not start.' } as const satisfies ErrorDef;
/** A running background effect failed (GPU context lost, frames stalled). The camera was turned off so the raw background isn't sent. */
export const VIDEO_EFFECT_STOPPED = { id: 30407, code: MEDIA_ERROR, message: 'The background effect stopped.' } as const satisfies ErrorDef;

// ============================================================ 31 Sending and receiving media

/** The DMeet server couldn't open a session on the media server. */
export const MEDIA_SERVER_UNREACHABLE = { id: 31001, code: MEDIA_SERVER_ERROR, message: 'The media server is unavailable.' } as const satisfies ErrorDef;
/** The media server refused to create the meeting's media room. */
export const MEDIA_ROOM_CREATE_FAILED = { id: 31002, code: MEDIA_SERVER_ERROR, message: 'Could not create the media room.' } as const satisfies ErrorDef;
/** The media server refused to put you into the meeting's media room. */
export const MEDIA_ROOM_JOIN_FAILED = { id: 31003, code: MEDIA_SERVER_ERROR, message: 'Could not join the media room.' } as const satisfies ErrorDef;
/** The media server refused your media offer (`publish`). */
export const PUBLISH_FAILED = { id: 31004, code: MEDIA_SERVER_ERROR, message: 'Publishing failed.' } as const satisfies ErrorDef;
/** The media server accepted your offer but sent no answer. */
export const PUBLISH_NO_ANSWER = { id: 31005, code: MEDIA_SERVER_ERROR, message: 'The media server sent no answer.' } as const satisfies ErrorDef;
/** `subscriber-answer` without a subscriber offer to answer. */
export const NO_SUBSCRIBER_OFFER = { id: 31006, code: INVALID_REQUEST, message: 'There is no subscriber offer to answer.' } as const satisfies ErrorDef;
/** A media request while you have no media connection on the server (it was lost, or is being rebuilt). */
export const MEDIA_NOT_CONNECTED = { id: 31007, code: 'not-joined', message: 'Not connected to the media room.' } as const satisfies ErrorDef;
/** The browser couldn't make or apply the offer/answer for sending media. */
export const START_SENDING_FAILED = { id: 31101, code: MEDIA_ERROR, message: 'Could not start sending media.' } as const satisfies ErrorDef;

// ============================================================ 40 Connection and network

/** The WebSocket to the DMeet server never opened. */
export const SERVER_UNREACHABLE = { id: 40001, code: CONNECTION_FAILED, message: 'Could not connect to the DMeet server.' } as const satisfies ErrorDef;
/** The WebSocket closed while requests were waiting for an answer. */
export const CONNECTION_CLOSED = { id: 40002, code: CONNECTION_FAILED, message: 'Connection to the server closed.' } as const satisfies ErrorDef;
/** A request was made while the WebSocket was down. */
export const NOT_CONNECTED = { id: 40003, code: CONNECTION_FAILED, message: 'Not connected to the server.' } as const satisfies ErrorDef;
/** The DMeet server didn't answer within the request timeout (`requestTimeoutMs`). */
export const SERVER_TIMEOUT = { id: 40004, code: 'timeout', message: 'The server did not answer in time.' } as const satisfies ErrorDef;
/** The app closed the connection (leave, or a new connection) while requests were waiting. */
export const CLOSED_BY_APP = { id: 40005, code: CONNECTION_FAILED, message: 'Connection closed.' } as const satisfies ErrorDef;
/** The connection dropped while reconnecting was off, or before there was a seat to come back to. */
export const CONNECTION_LOST = { id: 40006, code: CONNECTION_FAILED, message: 'Connection lost.' } as const satisfies ErrorDef;
/** About 25 seconds of reconnect attempts all failed. */
export const RECONNECT_FAILED = { id: 40007, code: CONNECTION_FAILED, message: 'Could not reconnect to the meeting.' } as const satisfies ErrorDef;
/** `fetch` to the DMeet API threw: offline, DNS, CORS or the API is down. */
export const API_UNREACHABLE = { id: 40101, code: 'network-error', message: 'Could not reach the DMeet API.' } as const satisfies ErrorDef;
/** An `Idempotency-Key` retry arrived while the first request was still running. */
export const CREATE_STILL_RUNNING = { id: 40102, code: CONFLICT, status: 409, message: 'This is still being created. Try again in a moment.' } as const satisfies ErrorDef;

// ============================================================ 41 Rate limits

/** The connection sent more requests than its limit allows. Flooding on gets the connection closed (1008). */
export const TOO_MANY_MEETING_REQUESTS = { id: 41001, code: 'rate-limited', message: 'Too many requests. Slow down and try again.' } as const satisfies ErrorDef;
/** The DMeet API's request limit for this client or route was reached. */
export const TOO_MANY_API_REQUESTS = { id: 41002, code: 'rate-limited', status: 429, message: 'Too many requests. Wait a minute and try again.' } as const satisfies ErrorDef;
/**
 * Too many wrong passwords for this email (10 in 15 minutes from one address, or 100 in 24 hours from
 * anywhere). The same for an email that has no account, so it doesn't reveal which ones do.
 */
export const TOO_MANY_PASSWORD_TRIES = {
  id: 41003,
  code: 'rate-limited',
  status: 429,
  message: 'Too many wrong passwords. Try again in {{minutes}} minutes.',
  params: ['minutes'],
} as const satisfies ErrorDef;

// ============================================================ 50 Server problems

/** An unexpected failure on the DMeet server. The log line with the same ref has the details. */
export const MEETING_SERVER_INTERNAL = { id: 50001, code: INTERNAL_ERROR, message: 'Something went wrong on the server.' } as const satisfies ErrorDef;
/** An unexpected failure in the DMeet API. The log line with the same ref has the details. */
export const API_INTERNAL = { id: 50002, code: INTERNAL_ERROR, status: 500, message: 'Something went wrong on the server.' } as const satisfies ErrorDef;
/** The DMeet server can't reach its meeting store (Valkey) and has no cached policy for this code. */
export const MEETING_STORE_UNAVAILABLE = {
  id: 50003,
  code: 'service-unavailable',
  message: 'Can’t check this meeting right now. Try again in a moment.',
} as const satisfies ErrorDef;
/** The DMeet server has no secret to check join tickets with (a configuration fault). */
export const JOIN_TICKETS_NOT_CONFIGURED = { id: 50004, code: 'ticket-invalid', message: 'This server cannot check join tickets.' } as const satisfies ErrorDef;
/** The API couldn't find a free meeting code after several tries. */
export const MEETING_CODE_NOT_CREATED = { id: 50005, code: INTERNAL_ERROR, status: 500, message: 'Could not create a meeting code.' } as const satisfies ErrorDef;
/** Something that isn't a DMeetError was thrown inside `join()` (a bug in the SDK or the platform). */
export const SDK_UNEXPECTED = { id: 50006, code: INTERNAL_ERROR, message: 'Something unexpected went wrong while joining.' } as const satisfies ErrorDef;
/** Asking for a password reset while the server can't send email (not set up, refused by the mailbox, or over its limit). The same for every email. */
export const EMAIL_UNAVAILABLE = { id: 50007, code: 'service-unavailable', status: 503, message: 'Email is not available right now.' } as const satisfies ErrorDef;

// ============================================================ 90 Invalid requests

/** The request body or query doesn't match the API's schema. `field` is where, `issue` the schema's text. */
export const API_INVALID_INPUT = {
  id: 90001,
  code: INVALID_REQUEST,
  status: 400,
  message: '{{field}}: {{issue}}',
  params: ['field', 'issue'],
} as const satisfies ErrorDef;
/** The request body isn't JSON, or is empty while the content type says JSON. */
export const API_BODY_NOT_JSON = { id: 90002, code: INVALID_REQUEST, status: 400, message: 'The request body is not valid JSON.' } as const satisfies ErrorDef;
/** The request body is larger than the API accepts. */
export const API_BODY_TOO_LARGE = { id: 90003, code: INVALID_REQUEST, status: 413, message: 'The request body is too large.' } as const satisfies ErrorDef;
/** The request's content type isn't one the API reads. */
export const API_UNSUPPORTED_CONTENT_TYPE = { id: 90004, code: INVALID_REQUEST, status: 415, message: 'This content type is not supported.' } as const satisfies ErrorDef;
/** Any other request the web framework refused before it reached a route. The raw reason is logged. */
export const API_BAD_REQUEST = { id: 90005, code: INVALID_REQUEST, status: 400, message: 'The request could not be read.' } as const satisfies ErrorDef;
/** No API endpoint matches this method and path. */
export const API_UNKNOWN_ENDPOINT = { id: 90006, code: NOT_FOUND, status: 404, message: 'No such endpoint.' } as const satisfies ErrorDef;
/** A list cursor (page link) that can't be decoded. */
export const PAGE_LINK_INVALID = { id: 90007, code: INVALID_REQUEST, status: 400, message: 'That page link is not valid any more. Reload the list.' } as const satisfies ErrorDef;
/** A WebSocket request names a method the protocol doesn't have. The name is in the server log. */
export const WS_UNKNOWN_METHOD = { id: 90101, code: INVALID_REQUEST, message: 'Unknown method.' } as const satisfies ErrorDef;
/** A WebSocket request's params don't match the method's schema. `field` is where. */
export const WS_INVALID_PARAMS = { id: 90102, code: INVALID_REQUEST, message: 'Invalid parameter "{{field}}".', params: ['field'] } as const satisfies ErrorDef;
/** `join` on a connection that already joined (or waits to join) a meeting. */
export const WS_ALREADY_JOINED = { id: 90103, code: 'already-joined', message: 'This connection already joined a meeting.' } as const satisfies ErrorDef;

// ============================================================ 91 SDK usage and environment

/** No WebRTC here: a page not served over https or localhost, or React Native without `webrtc` passed in. */
export const WEBRTC_NOT_SUPPORTED = {
  id: 91001,
  code: 'webrtc-not-supported',
  message: 'WebRTC is not available here (missing {{missing}}). In a browser, serve the page over https or localhost. On React Native, pass `webrtc` from react-native-webrtc.',
  params: ['missing'],
} as const satisfies ErrorDef;
/** `join()` was called on a Meeting that already joined or ended. Make a new one with `dmeet.meeting()`. */
export const JOIN_ALREADY_CALLED = {
  id: 91002,
  code: INVALID_STATE,
  message: 'join() can only be called once (state is "{{state}}").',
  params: ['state'],
} as const satisfies ErrorDef;
/** `join()` without a display name. */
export const DISPLAY_NAME_REQUIRED = { id: 91003, code: INVALID_REQUEST, message: 'displayName is required.' } as const satisfies ErrorDef;
/** `setVideoQuality()` with a quality other than low, medium or high. */
export const UNKNOWN_VIDEO_QUALITY = { id: 91004, code: INVALID_REQUEST, message: 'Unknown video quality: use low, medium or high.' } as const satisfies ErrorDef;
/** A request before the meeting connected, or after it ended. */
export const NOT_CONNECTED_YET = { id: 91005, code: INVALID_STATE, message: 'Not connected.' } as const satisfies ErrorDef;
/** A method that needs you in the meeting was called in another state (connecting, waiting, ended…). */
export const NOT_IN_MEETING_STATE = { id: 91006, code: INVALID_STATE, message: 'Not in the meeting (state is "{{state}}").', params: ['state'] } as const satisfies ErrorDef;
/** A track swap for a source that has no sending slot yet. */
export const NOT_SENDING_SOURCE = { id: 91007, code: INVALID_STATE, message: 'Not sending {{source}} media yet.', params: ['source'] } as const satisfies ErrorDef;
/** `serverUrl` isn't a URL the platform's WebSocket accepts. The URL is in the `cause`. */
export const SERVER_URL_INVALID = { id: 91008, code: CONNECTION_FAILED, message: 'Invalid server URL.' } as const satisfies ErrorDef;
/** `setVideoEffect()` or `JoinOptions.videoEffect` with an effect, but no `videoEffects` engine was passed to `new DMeet()`. */
export const VIDEO_EFFECTS_NOT_CONFIGURED = {
  id: 91009,
  code: INVALID_STATE,
  message: 'No background effects engine: pass `videoEffects` to new DMeet().',
} as const satisfies ErrorDef;
/** A background effect with an unknown `type`, a `strength` outside 0 to 1, or no `source`. `field` is where. */
export const VIDEO_EFFECT_INVALID = { id: 91010, code: INVALID_REQUEST, message: 'Invalid background effect "{{field}}".', params: ['field'] } as const satisfies ErrorDef;
