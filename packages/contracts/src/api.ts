import { z } from 'zod';
import type { OrgRole, Permission, PlatformRole } from './roles.js';
import { ORG_ROLES } from './roles.js';
import type { Confidence, IncidentCause, IncidentType, LeaveReason, ParticipantKind, RtcEventSource, RtcEventType, RtcRole, RtcSeverity, SessionEndReason } from './rtc.js';
import { meetingSettingsPatchSchema, type MeetingSettings, type MeetingSettingsPatch } from './settings.js';

/** REST API v1, served under /api/v1. Errors are `{ error: { code, message } }`. */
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
  'meeting-full',
  'internal-error',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}

// ------------------------------------------------------------------ requests

const email = z.string().trim().toLowerCase().email().max(254);
const displayName = z.string().trim().min(1).max(60);
const password = z.string().min(8, 'Use at least 8 characters.').max(128);

export const registerSchema = z.object({
  displayName,
  email,
  password,
  /** Creates a company with you as owner. Empty: a personal workspace. */
  companyName: z.string().trim().max(80).optional(),
  /** Accept this invitation as part of signing up. */
  inviteToken: z.string().max(200).optional(),
});
export type RegisterRequest = z.infer<typeof registerSchema>;

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export type LoginRequest = z.infer<typeof loginSchema>;

export const updateMeSchema = z.object({
  displayName: displayName.optional(),
  locale: z.enum(['en', 'ar']).optional(),
  timezone: z.string().max(64).optional(),
});
export type UpdateMeRequest = z.infer<typeof updateMeSchema>;

export const switchOrgSchema = z.object({ orgId: z.string().uuid() });

export const createOrgSchema = z.object({ name: z.string().trim().min(2).max(80) });
export type CreateOrgRequest = z.infer<typeof createOrgSchema>;

export const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  meetingDefaults: meetingSettingsPatchSchema.optional(),
});
export type UpdateOrgRequest = z.infer<typeof updateOrgSchema>;

export const inviteSchema = z.object({ email, role: z.enum(ORG_ROLES) });
export type InviteRequest = z.infer<typeof inviteSchema>;

export const updateMemberSchema = z.object({
  role: z.enum(ORG_ROLES).optional(),
  status: z.enum(['active', 'deactivated']).optional(),
  title: z.string().trim().max(80).nullable().optional(),
  department: z.string().trim().max(80).nullable().optional(),
});
export type UpdateMemberRequest = z.infer<typeof updateMemberSchema>;

const passcode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{4,10}$/, 'Use 4 to 10 letters or digits.');

export const createMeetingSchema = z
  .object({
    type: z.enum(['instant', 'scheduled']),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional(),
    /** ISO time; required for scheduled meetings. */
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
  })
  .refine((m) => m.type !== 'scheduled' || !!m.startAt, { message: 'A scheduled meeting needs a start time.', path: ['startAt'] });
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
  /** The meeting's updatedAt when it was loaded. If someone changed it since, the API answers "conflict" instead of overwriting their change. */
  updatedAt: z.string().datetime({ offset: true }).optional(),
});
export type UpdateMeetingRequest = z.infer<typeof updateMeetingSchema>;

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
export const pageQuery = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type PageQuery = z.input<typeof pageQuery>;

/** Header for retry-safe creates: the same key within 24 hours returns the first result instead of creating a second one. */
export const IDEMPOTENCY_HEADER = 'idempotency-key';

export const listMeetingsQuery = pageQuery.extend({ scope: z.enum(['upcoming', 'past', 'all']).default('upcoming') });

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

export interface MembershipDto {
  orgId: string;
  orgName: string;
  orgSlug: string;
  orgType: 'personal' | 'company';
  role: OrgRole;
  memberId: string;
}

export interface MeResponse {
  user: UserDto;
  memberships: MembershipDto[];
  activeOrgId: string | null;
  /** In the active company. */
  role: OrgRole | null;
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
}

export interface MemberDto {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: OrgRole;
  status: 'invited' | 'active' | 'deactivated';
  title: string | null;
  department: string | null;
  joinedAt: string;
  lastLoginAt: string | null;
}

export interface InvitationDto {
  id: string;
  email: string;
  role: OrgRole;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invitedByName: string | null;
  expiresAt: string;
  createdAt: string;
  /** Only in the response that creates it: the link to send. */
  link?: string;
}

export interface InvitationPreviewDto {
  orgName: string;
  email: string;
  role: OrgRole;
  inviterName: string | null;
  status: InvitationDto['status'];
}

export interface CohostDto {
  userId: string;
  email: string;
  displayName: string;
}

export interface MeetingDto {
  id: string;
  orgId: string;
  code: string;
  type: 'instant' | 'scheduled';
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
  canManage: boolean;
  createdAt: string;
  /** Send back as `updatedAt` when editing, so a change someone else made meanwhile isn't overwritten. */
  updatedAt: string;
  lastSessionId: string | null;
}

export interface MeetingPreviewDto {
  code: string;
  title: string;
  orgName: string;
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

export interface PlatformOrgDto {
  id: string;
  name: string;
  type: 'personal' | 'company';
  memberCount: number;
  meetingCount: number;
  createdAt: string;
}
