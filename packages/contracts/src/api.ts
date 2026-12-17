import { z } from 'zod';
import type { CompanyPermission, LegacyOrgRole, Permission, PlatformRole } from './roles.js';
import { COMPANY_PERMISSIONS } from './roles.js';
import type { Confidence, IncidentCause, IncidentType, LeaveReason, ParticipantKind, RtcEventSource, RtcEventType, RtcRole, RtcSeverity, SessionEndReason } from './rtc.js';
import { emailLocale } from './email.js';
import { meetingSettingsPatchSchema, type MeetingSettings, type MeetingSettingsPatch } from './settings.js';

/** REST API v1, served under /api/v1. Errors are `{ error: { code, message, errorId, ref, params? } }` (ApiErrorBody). */
export const API_PREFIX = '/api/v1';

export const API_ERROR_CODES = [
  'invalid-request',
  'unauthorized',
  'forbidden',
  'not-found',
  'conflict',
  'rate-limited',
  'sign-in-required',
  'company-only',
  'passcode-required',
  'passcode-wrong',
  'meeting-cancelled',
  /** An instant meeting that is over (its link ends with the meeting, or after 24 h unused). */
  'meeting-ended',
  'meeting-full',
  /** A role still has people: choose where to move them first. */
  'role-in-use',
  /** A per-company limit (custom roles). */
  'limit-reached',
  /** The password you re-entered to confirm is not right (403, not 401: you are still signed in). */
  'password-wrong',
  /** Accounts are made only from an invitation link (403). */
  'invitation-required',
  /** A part of DMeet isn't working or isn't set up right now, like email (503). */
  'service-unavailable',
  'internal-error',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
/**
 * Every error answer. `ref` equals the `x-request-id` header and the `reqId` of the API's log lines.
 * `errorId` is the five-digit id of the exact cause (packages/core/src/error-ids.ts); `code` is the
 * older string code, kept for existing clients; `message` is fixed developer text for the id.
 */
export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; errorId: number; ref: string; params?: Record<string, string | number> };
}

// ------------------------------------------------------------------ requests

const email = z.string().trim().toLowerCase().email().max(254);
const displayName = z.string().trim().min(1).max(60);

/** Fewest characters in a new password. Older, shorter passwords keep working until they are changed. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
/**
 * The one rule for a new password, at sign-up, change and reset: only a length (any characters, no
 * composition rules). The API also refuses common ones (PASSWORD_TOO_COMMON).
 */
export const newPassword = z.string().min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`).max(PASSWORD_MAX_LENGTH);
/** A password someone already has, however short, so accounts older than the rule above still work. */
const currentPassword = z.string().min(1).max(PASSWORD_MAX_LENGTH);

const companyName = z.string().trim().min(2).max(80);
const inviteToken = z.string().min(20).max(200);

/**
 * Sign up. Accounts start from an invitation link: without `inviteToken` the API answers
 * `invitation-required` (unless the server runs with REGISTRATION_MODE=open). Everyone also gets a
 * personal workspace.
 */
export const registerSchema = z.object({
  displayName,
  email,
  password: newPassword,
  /** Only with a Super admin invitation: the company name, confirmed or edited. Anything else is `invalid-request`. */
  companyName: companyName.optional(),
  /** The invitation this account is made from. */
  inviteToken: inviteToken.optional(),
  /** The language of the page: the account's language, for its emails. */
  locale: emailLocale.optional(),
});
export type RegisterRequest = z.infer<typeof registerSchema>;

/** `POST /invitations/:token/accept` (signed in). `companyName` only with a Super admin invitation. */
export const acceptInvitationSchema = z.object({ companyName: companyName.optional() });
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationSchema>;

export const loginSchema = z.object({ email, password: currentPassword });
export type LoginRequest = z.infer<typeof loginSchema>;

/** `POST /me/password`: needs the current password; every other device is signed out. */
export const changePasswordSchema = z.object({ currentPassword, newPassword });
export type ChangePasswordRequest = z.infer<typeof changePasswordSchema>;

/** `POST /auth/password/forgot`: always 202, whether or not the email has an account. `locale` is the email's language. */
export const forgotPasswordSchema = z.object({ email, locale: emailLocale.optional() });
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordSchema>;

/** `POST /auth/password/reset`: the token from the emailed link. It works once. */
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), newPassword });
export type ResetPasswordRequest = z.infer<typeof resetPasswordSchema>;

export const updateMeSchema = z.object({
  displayName: displayName.optional(),
  locale: emailLocale.optional(),
  timezone: z.string().max(64).optional(),
});
export type UpdateMeRequest = z.infer<typeof updateMeSchema>;

export const switchOrgSchema = z.object({ orgId: z.string().uuid() });

/** DMeet staff create a company: it has no Super admin until `ownerEmail` accepts the invitation. */
export const createCompanySchema = z.object({ name: companyName, ownerEmail: email });
export type CreateCompanyRequest = z.infer<typeof createCompanySchema>;

/** DMeet staff send a new Super admin invitation (the email may change) to a company nobody joined yet. */
export const ownerInvitationSchema = z.object({ email });
export type OwnerInvitationRequest = z.infer<typeof ownerInvitationSchema>;

export const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  meetingDefaults: meetingSettingsPatchSchema.optional(),
});
export type UpdateOrgRequest = z.infer<typeof updateOrgSchema>;

const isoTime = z.string().datetime({ offset: true });

/** Invite by email with a role (default: Employee). */
export const inviteSchema = z.object({ email, roleId: z.string().uuid().optional() });
export type InviteRequest = z.infer<typeof inviteSchema>;

export const updateMemberSchema = z.object({
  roleId: z.string().uuid().optional(),
  status: z.enum(['active', 'deactivated']).optional(),
  title: z.string().trim().max(80).nullable().optional(),
  department: z.string().trim().max(80).nullable().optional(),
  /** The member's updatedAt when it was loaded ("conflict" if someone changed them since). */
  updatedAt: isoTime.optional(),
});
export type UpdateMemberRequest = z.infer<typeof updateMemberSchema>;

/** `?q=` (name or email prefix) and paging for the people directory. */
export const listMembersQuery = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  q: z.string().trim().max(100).optional(),
});
export type ListMembersQuery = z.input<typeof listMembersQuery>;

const rolePermissionList = z
  .array(z.enum(COMPANY_PERMISSIONS as [CompanyPermission, ...CompanyPermission[]]))
  .max(50)
  .refine((list) => new Set(list).size === list.length, { message: 'Each permission only once.' });
const roleName = z.string().trim().min(1).max(40);
const roleDescription = z.string().trim().max(200);

export const createRoleSchema = z.object({
  name: roleName,
  description: roleDescription.optional(),
  permissions: rolePermissionList,
});
export type CreateRoleRequest = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  name: roleName.optional(),
  description: roleDescription.nullable().optional(),
  permissions: rolePermissionList.optional(),
  /** The role's updatedAt when it was loaded ("conflict" if it changed since). */
  updatedAt: isoTime,
});
export type UpdateRoleRequest = z.infer<typeof updateRoleSchema>;

/** `DELETE /orgs/:orgId/roles/:roleId?reassignTo=`: where its people move. */
export const deleteRoleQuery = z.object({ reassignTo: z.string().uuid().optional() });

/** Give your Super admin seat to an Admin; you stay an Admin. */
export const transferOwnerSchema = z.object({ memberId: z.string().uuid(), password: currentPassword });
export type TransferOwnerRequest = z.infer<typeof transferOwnerSchema>;

/** Most invitees on one meeting (the `maxParticipants` ceiling). */
export const MAX_INVITEES = 500;
const invitees = z.array(email).max(MAX_INVITEES);

const passcode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{4,10}$/, 'Use 4 to 10 letters or digits.');

/** Who can join a personal room: "company" is refused, because in a personal workspace it would mean only the owner. */
export const personalRoomSettingsSchema = meetingSettingsPatchSchema.refine((s) => s.whoCanJoin !== 'company', {
  message: 'A personal room is for anyone or signed-in people, not one company.',
  path: ['whoCanJoin'],
});

/**
 * A new meeting. `scheduled` without `startAt` is "a meeting for later": a reusable link with no set time.
 * `personal_room` is refused here: each person's one room is made by `GET /me/personal-room`.
 */
export const createMeetingSchema = z.object({
  type: z.enum(['instant', 'scheduled', 'personal_room']),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional(),
  /** ISO time for a scheduled meeting; none makes a meeting for later. */
  startAt: z.string().datetime({ offset: true }).optional(),
  durationMin: z
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .default(30),
  timezone: z.string().max(64).optional(),
  passcode: passcode.nullable().optional(),
  settings: meetingSettingsPatchSchema.optional(),
  /** Co-hosts by email: company members who get host rights. */
  cohosts: z.array(email).max(20).optional(),
  /** People invited by email: colleagues see it in their Meetings list and skip the passcode; others are only recorded. */
  invitees: invitees.optional(),
  /** Create it in your own personal workspace instead of the active company (for people who can't create meetings there). */
  inPersonalWorkspace: z.boolean().optional(),
});
export type CreateMeetingRequest = z.input<typeof createMeetingSchema>;

export const updateMeetingSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  startAt: z.string().datetime({ offset: true }).nullable().optional(),
  durationMin: z
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .optional(),
  timezone: z.string().max(64).optional(),
  passcode: passcode.nullable().optional(),
  settings: meetingSettingsPatchSchema.optional(),
  cohosts: z.array(email).max(20).optional(),
  invitees: invitees.optional(),
  /** The meeting's updatedAt when it was loaded. If someone changed it since, the API answers "conflict" instead of overwriting their change. */
  updatedAt: z.string().datetime({ offset: true }).optional(),
});
export type UpdateMeetingRequest = z.infer<typeof updateMeetingSchema>;

/** Edit your personal room: no time, duration or co-hosts, and never "company only". */
export const updatePersonalRoomSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  passcode: passcode.nullable().optional(),
  settings: personalRoomSettingsSchema.optional(),
  /** The room's updatedAt when it was loaded ("conflict" if it changed since). */
  updatedAt: z.string().datetime({ offset: true }),
});
export type UpdatePersonalRoomRequest = z.infer<typeof updatePersonalRoomSchema>;

/** A new code for your personal room: the old link stops working. */
export const regenerateCodeSchema = z.object({ updatedAt: z.string().datetime({ offset: true }) });
export type RegenerateCodeRequest = z.infer<typeof regenerateCodeSchema>;

/** `?title=` for `GET /me/personal-room`: used only when the room is created. */
export const personalRoomQuery = z.object({ title: z.string().trim().min(1).max(120).optional() });

export const joinTicketSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  passcode: z.string().trim().max(20).optional(),
});
export type JoinTicketRequest = z.infer<typeof joinTicketSchema>;

// ------------------------------------------------------------------ lists (cursor pagination)

/** One page of a list. Pass `nextCursor` back as `?cursor=` for the next page; null means it was the last page. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** `?cursor=&limit=` for every list endpoint. The cursor is opaque: only send back one the API gave you. */
export const pageQuery = pageQueryShape();
function pageQueryShape() {
  return z.object({
    cursor: z.string().max(500).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  });
}
export type PageQuery = z.input<typeof pageQuery>;

/** Header for retry-safe creates: the same key within 24 hours returns the first result instead of creating a second one. */
export const IDEMPOTENCY_HEADER = 'idempotency-key';

/**
 * `view=mine` (default): every meeting you organize, co-host or are invited to, across all your
 * companies. `view=company` (needs `meetings.manage_all`): every meeting of the active company.
 * The old `all=true` still means `company`.
 */
export const listMeetingsQuery = pageQuery.extend({
  scope: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
  view: z.enum(['mine', 'company']).optional(),
  all: z.enum(['true', 'false']).optional(),
});
export type MeetingView = 'mine' | 'company';

export const listSessionsQuery = pageQuery.extend({
  meetingId: z.string().uuid().optional(),
  /** platform admins: every company, plus meetings without one */
  all: z.coerce.boolean().optional(),
});

// ------------------------------------------------------------------ responses

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  timezone: string | null;
  platformRole: PlatformRole;
  createdAt: string;
}

/** A role, as shown next to a person. */
export interface RoleRefDto {
  id: string;
  /** `admin`, `employee`, or null for a custom role. Built-in roles are shown with a localized label from this key. */
  key: string | null;
  name: string;
}

export interface RoleDto extends RoleRefDto {
  description: string | null;
  /** What the role grants (Admin: every company permission). */
  permissions: CompanyPermission[];
  builtIn: boolean;
  /** The caller may change it (Admin never; Employee's permissions only). */
  editable: boolean;
  /** The caller may delete it (never a built-in role). */
  deletable: boolean;
  memberCount: number;
  updatedAt: string;
}

export interface MembershipDto {
  orgId: string;
  orgName: string;
  orgSlug: string;
  orgType: 'personal' | 'company';
  /** Legacy (one release): owner, admin or member, worked out from `isOwner` and `roleRef`. */
  role: LegacyOrgRole;
  /** Null in a personal workspace. */
  roleRef: RoleRefDto | null;
  /** Holds the Super admin seat (or owns this personal workspace). */
  isOwner: boolean;
  memberId: string;
}

export interface MeResponse {
  user: UserDto;
  memberships: MembershipDto[];
  activeOrgId: string | null;
  /** Legacy (one release), in the active company. */
  role: LegacyOrgRole | null;
  /** Your role in the active company (null in a personal workspace). */
  roleRef: RoleRefDto | null;
  /** You hold the active company's Super admin seat (or it is your personal workspace). */
  isOwner: boolean;
  permissions: Permission[];
}

export interface AuthResponse {
  accessToken: string;
  /** Unix ms. */
  expiresAt: number;
  me: MeResponse;
}

export interface OrgDto {
  id: string;
  name: string;
  slug: string;
  type: 'personal' | 'company';
  meetingDefaults: MeetingSettingsPatch;
  createdAt: string;
  memberCount: number;
  /** A company with nobody in the Super admin seat (DMeet support can restore it). */
  ownerless: boolean;
}

export interface MemberDto {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  /** Legacy (one release). */
  role: LegacyOrgRole;
  roleRef: RoleRefDto | null;
  isOwner: boolean;
  emailVerified: boolean;
  status: 'invited' | 'active' | 'deactivated';
  title: string | null;
  department: string | null;
  joinedAt: string;
  lastLoginAt: string | null;
  /** Send back as `updatedAt` when editing. */
  updatedAt: string;
}

export interface InvitationDto {
  id: string;
  email: string;
  roleRef: RoleRefDto | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  /** The Super admin invitation of a company DMeet staff created. */
  grantsOwner: boolean;
  invitedByName: string | null;
  expiresAt: string;
  createdAt: string;
  /** Only in the response that creates (or resends) it: the link to send. */
  link?: string;
  /** Only with `link`: the invitation is also on its way by email. Otherwise someone has to send the link. */
  emailed?: boolean;
}

export interface InvitationPreviewDto {
  orgName: string;
  email: string;
  roleRef: RoleRefDto | null;
  inviterName: string | null;
  /** `expired`, `revoked` (replaced or withdrawn) and `accepted` links can't be used. */
  status: InvitationDto['status'];
  /** Accepting it takes the company's Super admin seat (and may set the company name). */
  grantsOwner: boolean;
  expiresAt: string;
}

/** Whether people can make an account without an invitation (`open`, self-hosted installs only). */
export interface RegistrationOptionsDto {
  registration: 'invite' | 'open';
  /** Email works, so a forgotten password can be reset with it. */
  email: boolean;
}

export interface CohostDto {
  userId: string;
  email: string;
  displayName: string;
}

/** Someone invited to a meeting. `userId` is set only for a colleague (an active member of the meeting's or the organizer's company). */
export interface InviteeDto {
  email: string;
  userId: string | null;
  displayName: string | null;
}

/** How you relate to a meeting in your list. */
export type MeetingRelation = 'organizer' | 'cohost' | 'invited' | 'manager';

export interface MeetingDto {
  id: string;
  orgId: string;
  /** The company (or personal workspace) it belongs to: "My meetings" mixes companies. */
  orgName: string;
  myRelation: MeetingRelation;
  code: string;
  type: 'instant' | 'scheduled' | 'personal_room';
  title: string;
  description: string | null;
  ownerUserId: string;
  ownerName: string;
  startAt: string | null;
  durationMin: number;
  timezone: string | null;
  status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  hasPasscode: boolean;
  /** Only for people who can manage the meeting. */
  passcode: string | null;
  /** Stored values only; resolved values in `effectiveSettings`. */
  settings: MeetingSettingsPatch;
  effectiveSettings: MeetingSettings;
  cohosts: CohostDto[];
  /** Only for people who can manage the meeting (empty otherwise). */
  invitees: InviteeDto[];
  inviteeCount: number;
  canManage: boolean;
  createdAt: string;
  /** Send back as `updatedAt` when editing, so a change someone else made meanwhile isn't overwritten. */
  updatedAt: string;
  lastSessionId: string | null;
}

export interface MeetingPreviewDto {
  code: string;
  type: MeetingDto['type'];
  title: string;
  orgName: string;
  /** The organizer (for a personal room: "Priya's personal room"). */
  ownerName: string;
  /** `ended` also covers an instant meeting that was never started within 24 hours. */
  status: MeetingDto['status'];
  startAt: string | null;
  signInRequired: boolean;
  companyOnly: boolean;
  passcodeRequired: boolean;
  /** The signed-in user organizes or co-hosts it. */
  isHost: boolean;
}

export interface JoinTicketResponse {
  ticket: string;
  role: RtcRole;
  /** The name others will see (members always use their account name). */
  displayName: string;
  title: string;
  settings: MeetingSettings;
}

export interface DeviceSessionDto {
  id: string;
  platform: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export interface AuditEntryDto {
  id: string;
  at: string;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
}

// ------------------------------------------------------------------ insights

export interface SessionSummaryDto {
  id: string;
  code: string;
  title: string;
  meetingId: string | null;
  orgId: string | null;
  orgName: string | null;
  startedAt: string;
  endedAt: string | null;
  endReason: SessionEndReason | null;
  durationSec: number;
  peakParticipants: number;
  totalParticipants: number;
  healthScore: number | null;
  incidentCount: number;
  live: boolean;
}

export interface QualitySummary {
  samples: number;
  avgLossPct: number | null;
  maxLossPct: number | null;
  avgRttMs: number | null;
  maxRttMs: number | null;
  avgJitterMs: number | null;
  poorSeconds: number;
  relayUsed: boolean;
}

export interface SessionParticipantDto {
  id: string;
  kind: ParticipantKind;
  userId: string | null;
  displayName: string;
  roleAtJoin: RtcRole;
  finalRole: RtcRole;
  firstJoinedAt: string | null;
  lastLeftAt: string | null;
  durationSec: number;
  leaveReason: LeaveReason | null;
  connectionCount: number;
  rejoinCount: number;
  waitedSec: number | null;
  quality: QualitySummary | null;
  hadIncident: boolean;
}

export interface SessionConnectionDto {
  id: string;
  participantId: string;
  openedAt: string;
  closedAt: string | null;
  closeCode: number | null;
  closeReason: string | null;
  browser: string | null;
  os: string | null;
  platform: string | null;
  sdkVersion: string | null;
  networkType: string | null;
  iceLocalType: string | null;
  iceProtocol: string | null;
}

export interface IncidentDto {
  id: string;
  type: IncidentType;
  severity: RtcSeverity;
  cause: IncidentCause;
  confidence: Confidence;
  startedAt: string;
  endedAt: string | null;
  affectedParticipantIds: string[];
  relatedParticipantId: string | null;
  /** English summary; the apps show a localized one built from cause and params. */
  summary: string;
  params: Record<string, string | number>;
  evidence: Record<string, unknown>;
}

export interface SessionEventDto {
  id: string;
  at: string;
  type: RtcEventType;
  source: RtcEventSource;
  severity: RtcSeverity;
  participantId: string | null;
  targetParticipantId: string | null;
  data: Record<string, unknown>;
}

export interface QualityPointDto {
  participantId: string;
  at: string;
  direction: 'send' | 'recv';
  media: 'audio' | 'video' | 'screen';
  lossPct: number | null;
  rttMs: number | null;
  jitterMs: number | null;
  bitrateKbps: number | null;
  fps: number | null;
}

export interface SessionDetailDto {
  session: SessionSummaryDto & { node: string | null; mediaRoom: string | null; settings: MeetingSettings | null };
  participants: SessionParticipantDto[];
  connections: SessionConnectionDto[];
  incidents: IncidentDto[];
  events: SessionEventDto[];
  quality: QualityPointDto[];
  /** True when a list was cut at its maximum (events: 3000, quality points: 10000) because the session is very long. */
  truncated: { events: boolean; quality: boolean };
}

/** The newest Super admin invitation of a company that is neither accepted nor revoked. */
export interface OwnerInvitationSummaryDto {
  email: string;
  status: 'pending' | 'expired';
  expiresAt: string;
  createdAt: string;
  invitedByName: string | null;
}

export interface PlatformOrgDto {
  id: string;
  name: string;
  type: 'personal' | 'company';
  memberCount: number;
  meetingCount: number;
  createdAt: string;
  /** A company with nobody in the Super admin seat. */
  ownerless: boolean;
  ownerName: string | null;
  ownerInvitation: OwnerInvitationSummaryDto | null;
  /** No Super admin and nobody in it yet: staff may send (or withdraw) its Super admin invitation. */
  claimable: boolean;
}

/** `POST /platform/companies`. `link` is null when a retry with the same Idempotency-Key replays it (send a new link then). */
export interface PlatformCompanyCreatedDto {
  org: PlatformOrgDto;
  link: string | null;
  /** The invitation is also on its way by email. */
  emailed: boolean;
}

/** `POST /platform/companies/:orgId/owner-invitation`: the new link, shown once. */
export interface OwnerInvitationCreatedDto {
  invitation: InvitationDto;
  link: string;
  /** The invitation is also on its way by email. */
  emailed: boolean;
}
