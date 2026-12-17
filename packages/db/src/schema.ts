/**
 * DMeet database schema (PostgreSQL 18), docs/backend/plan.md §8.
 * Conventions: uuidv7() ids, timestamptz everywhere, text + CHECK-free enums validated in code,
 * jsonb for settings. Phases 0–3 tables; messaging, calls and calendar tables come with their phases.
 */
import { sql } from 'drizzle-orm';
import { bigint, boolean, customType, index, integer, jsonb, pgTable, primaryKey, real, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const citext = customType<{ data: string }>({ dataType: () => 'citext' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
const created = () => ts('created_at').notNull().defaultNow();
const updated = () => ts('updated_at').notNull().defaultNow();

// ================================================================== identity

export const users = pgTable('users', {
  id: id(),
  email: citext('email').notNull().unique(),
  emailVerifiedAt: ts('email_verified_at'),
  displayName: text('display_name').notNull(),
  locale: text('locale').notNull().default('en'),
  timezone: text('timezone'),
  /** active | suspended | deactivated */
  status: text('status').notNull().default('active'),
  /** none | platform_admin (DMeet staff) */
  platformRole: text('platform_role').notNull().default('none'),
  personalOrgId: uuid('personal_org_id'),
  lastActiveOrgId: uuid('last_active_org_id'),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  lastLoginAt: ts('last_login_at'),
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: ts('deleted_at'),
});

/** Sign-in methods. provider: password (later google, microsoft, saml:<id>). */
export const authAccounts = pgTable(
  'auth_accounts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    passwordHash: text('password_hash'),
    createdAt: created(),
  },
  (t) => [uniqueIndex('auth_accounts_provider_uq').on(t.provider, t.providerAccountId), index('auth_accounts_user_idx').on(t.userId)],
);

/** One row per signed-in device. The refresh token rotates in place; reusing the previous one revokes the session. */
export const authSessions = pgTable(
  'auth_sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    activeOrgId: uuid('active_org_id'),
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    previousTokenHash: text('previous_token_hash'),
    platform: text('platform').notNull().default('web'),
    userAgent: text('user_agent'),
    ipHash: text('ip_hash'),
    createdAt: created(),
    lastUsedAt: ts('last_used_at').notNull().defaultNow(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    revokeReason: text('revoke_reason'),
  },
  (t) => [index('auth_sessions_user_idx').on(t.userId), index('auth_sessions_prev_idx').on(t.previousTokenHash), index('auth_sessions_expires_idx').on(t.expiresAt)],
);

/**
 * One-time links sent by email. One row per person and purpose: a newer link replaces the older one, and
 * using it deletes the row. Deleted a day after it expires.
 */
export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** reset_password (later: verify_email) */
    purpose: text('purpose').notNull(),
    /** sha256 of the token in the link; the token itself is never stored. */
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: ts('expires_at').notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex('verification_tokens_user_purpose_uq').on(t.userId, t.purpose), index('verification_tokens_expires_idx').on(t.expiresAt)],
);

export interface OrgSettings {
  meetingDefaults?: Record<string, unknown>;
}

export const organizations = pgTable(
  'organizations',
  {
    id: id(),
    /** personal | company */
    type: text('type').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    /** trial | active | suspended | closed */
    status: text('status').notNull().default('active'),
    plan: text('plan').notNull().default('free'),
    dataRegion: text('data_region').notNull().default('asia-south1'),
    settings: jsonb('settings').$type<OrgSettings>().notNull().default({}),
    createdByUserId: uuid('created_by_user_id'),
    /**
     * The one owner seat ("Super admin" in the apps). For a personal workspace, its person. Null only
     * for a company left without one, which DMeet support restores (set-company-owner).
     */
    ownerUserId: uuid('owner_user_id').references(() => users.id),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('organizations_owner_idx').on(t.ownerUserId)],
);

/**
 * A company's roles: built-in `admin` and `employee` (key set) and custom ones (key null). Every
 * member holds one. `permissions` is checked against COMPANY_PERMISSIONS in code (ignored for admin),
 * so new permissions (chat, for example) need no schema change.
 */
export const orgRoles = pgTable(
  'org_roles',
  {
    id: id(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    key: text('key'),
    name: text('name').notNull(),
    description: text('description'),
    permissions: text('permissions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdByUserId: uuid('created_by_user_id'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('org_roles_key_uq')
      .on(t.orgId, t.key)
      .where(sql`key IS NOT NULL`),
    uniqueIndex('org_roles_name_uq').on(t.orgId, sql`lower(${t.name})`),
  ],
);

export const orgMembers = pgTable(
  'org_members',
  {
    id: id(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Legacy (owner | admin | member | guest): no longer read; dropped in a later migration (0006). */
    role: text('role'),
    /** The member's role. Null only for a personal workspace's person. */
    roleId: uuid('role_id').references(() => orgRoles.id, { onDelete: 'restrict' }),
    /** active | deactivated */
    status: text('status').notNull().default('active'),
    title: text('title'),
    department: text('department'),
    /** signup | invite | admin | request */
    source: text('source').notNull(),
    invitedByMemberId: uuid('invited_by_member_id'),
    joinedAt: ts('joined_at').notNull().defaultNow(),
    deactivatedAt: ts('deactivated_at'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('org_members_org_user_uq').on(t.orgId, t.userId), index('org_members_user_idx').on(t.userId), index('org_members_role_idx').on(t.roleId)],
);

export const orgInvitations = pgTable(
  'org_invitations',
  {
    id: id(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    email: citext('email').notNull(),
    /** Legacy: no longer read; dropped in a later migration (0006). */
    role: text('role'),
    roleId: uuid('role_id').references(() => orgRoles.id, { onDelete: 'restrict' }),
    invitedByMemberId: uuid('invited_by_member_id'),
    /** Who sent it when that isn't a member of the company: DMeet staff, for a Super admin invitation. */
    invitedByUserId: uuid('invited_by_user_id'),
    /** The Super admin invitation of a company DMeet staff created: accepting it takes the owner seat. */
    grantsOwner: boolean('grants_owner').notNull().default(false),
    tokenHash: text('token_hash').notNull().unique(),
    /** pending | accepted | revoked */
    status: text('status').notNull().default('pending'),
    expiresAt: ts('expires_at').notNull(),
    acceptedByUserId: uuid('accepted_by_user_id'),
    acceptedAt: ts('accepted_at'),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('org_invitations_pending_uq')
      .on(t.orgId, t.email)
      .where(sql`status = 'pending'`),
    // One live Super admin invitation per company (two staff resending at once: one wins).
    uniqueIndex('org_invitations_owner_pending_uq')
      .on(t.orgId)
      .where(sql`status = 'pending' and grants_owner`),
    index('org_invitations_email_idx').on(t.email),
  ],
);

/**
 * Work email domains a company listed for "Ask to join". Retired with invite-only registration
 * (docs/designs/invite-only-registration.md): nothing reads or writes it; dropped in a later migration (0006).
 */
export const orgDomains = pgTable(
  'org_domains',
  {
    id: id(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    domain: citext('domain').notNull(),
    /** off | request (auto later, after DNS verification) */
    joinMode: text('join_mode').notNull().default('request'),
    /** Always null in v1. */
    verifiedAt: ts('verified_at'),
    /** Reserved for a DNS TXT check. */
    verificationToken: text('verification_token'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex('org_domains_org_domain_uq').on(t.orgId, t.domain), index('org_domains_domain_idx').on(t.domain)],
);

/** "Ask to join" requests. Retired like org_domains: no longer used; dropped in a later migration (0006). */
export const orgJoinRequests = pgTable(
  'org_join_requests',
  {
    id: id(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** pending | approved | declined | cancelled */
    status: text('status').notNull().default('pending'),
    roleId: uuid('role_id'),
    decidedByUserId: uuid('decided_by_user_id'),
    decidedAt: ts('decided_at'),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('org_join_requests_pending_uq')
      .on(t.orgId, t.userId)
      .where(sql`status = 'pending'`),
    index('org_join_requests_org_status_idx').on(t.orgId, t.status, t.createdAt),
    index('org_join_requests_user_idx').on(t.userId),
    // Retention deletes decided requests by decided_at.
    index('org_join_requests_decided_idx').on(t.decidedAt),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    orgId: uuid('org_id'),
    /** user | system | support */
    actorType: text('actor_type').notNull(),
    actorUserId: uuid('actor_user_id'),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    ipHash: text('ip_hash'),
    userAgent: text('user_agent'),
    createdAt: created(),
  },
  (t) => [index('audit_logs_org_created_idx').on(t.orgId, t.createdAt)],
);

// ================================================================== meetings

export const meetings = pgTable(
  'meetings',
  {
    id: id(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    code: text('code').notNull().unique(),
    /** instant | scheduled (a meeting for later when start_at is null) | personal_room (one per person, in their personal workspace) */
    type: text('type').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id),
    createdByUserId: uuid('created_by_user_id').notNull(),
    startAt: ts('start_at'),
    durationMin: integer('duration_min').notNull().default(30),
    timezone: text('timezone'),
    /** scheduled | live | ended | cancelled */
    status: text('status').notNull().default('scheduled'),
    /** AES-256-GCM, base64 (hosts can read it back). */
    passcodeEncrypted: text('passcode_encrypted'),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    settingsVersion: integer('settings_version').notNull().default(1),
    cancelledAt: ts('cancelled_at'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('meetings_org_start_idx').on(t.orgId, t.startAt),
    index('meetings_owner_start_idx').on(t.ownerUserId, t.startAt),
    // One personal room per person (it lives in their personal workspace, so no org in the key).
    uniqueIndex('meetings_personal_room_uq')
      .on(t.ownerUserId)
      .where(sql`type = 'personal_room'`),
    // The worker's incremental policy resync reads recently changed meetings.
    index('meetings_updated_idx').on(t.updatedAt),
  ],
);

/** Co-hosts chosen in advance (they join as host or co-host). */
export const meetingHosts = pgTable(
  'meeting_hosts',
  {
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('cohost'),
    createdAt: created(),
  },
  // user_id: "meetings I co-host" (the primary key starts with meeting_id, so it can't serve that).
  (t) => [primaryKey({ columns: [t.meetingId, t.userId] }), index('meeting_hosts_user_idx').on(t.userId)],
);

/**
 * People invited to a meeting. `user_id` is set only for a colleague (an active member of the
 * meeting's company or of one of the organizer's companies); every other email is stored unlinked, so
 * the API never reveals who has an account. RSVP columns come with the calendar.
 */
export const meetingInvitees = pgTable(
  'meeting_invitees',
  {
    id: id(),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    email: citext('email').notNull(),
    addedByUserId: uuid('added_by_user_id'),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('meeting_invitees_meeting_email_uq').on(t.meetingId, t.email),
    index('meeting_invitees_user_idx')
      .on(t.userId, t.meetingId)
      .where(sql`user_id IS NOT NULL`),
    index('meeting_invitees_email_idx')
      .on(t.email)
      .where(sql`user_id IS NULL`),
  ],
);

// ================================================================== live sessions (meetings and, later, calls)

export const rtcSessions = pgTable(
  'rtc_sessions',
  {
    /** Generated by the DMeet server (UUIDv7). */
    id: uuid('id').primaryKey(),
    orgId: uuid('org_id'),
    /** meeting | call */
    kind: text('kind').notNull().default('meeting'),
    meetingId: uuid('meeting_id'),
    code: text('code').notNull(),
    title: text('title'),
    realtimeNode: text('realtime_node'),
    mediaRoom: text('media_room'),
    startedAt: ts('started_at').notNull(),
    endedAt: ts('ended_at'),
    endReason: text('end_reason'),
    peakParticipants: integer('peak_participants').notNull().default(0),
    totalParticipants: integer('total_participants').notNull().default(0),
    effectiveSettings: jsonb('effective_settings').$type<Record<string, unknown>>(),
    healthScore: smallint('health_score'),
    lastEventAt: ts('last_event_at'),
    createdAt: created(),
  },
  (t) => [
    index('rtc_sessions_org_started_idx').on(t.orgId, t.startedAt),
    index('rtc_sessions_meeting_idx').on(t.meetingId, t.startedAt),
    index('rtc_sessions_started_idx').on(t.startedAt),
  ],
);

/** participant_id: one person in one live session (the protocol's ParticipantInfo.id). */
export const sessionParticipants = pgTable(
  'session_participants',
  {
    id: uuid('id').primaryKey(),
    rtcSessionId: uuid('rtc_session_id')
      .notNull()
      .references(() => rtcSessions.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id'),
    /** member | guest | anonymous */
    kind: text('kind').notNull(),
    userId: uuid('user_id'),
    displayName: text('display_name').notNull(),
    roleAtJoin: text('role_at_join').notNull(),
    finalRole: text('final_role').notNull(),
    joinMethod: text('join_method'),
    waitingSince: ts('waiting_since'),
    admittedAt: ts('admitted_at'),
    firstJoinedAt: ts('first_joined_at'),
    lastLeftAt: ts('last_left_at'),
    totalDurationSec: integer('total_duration_sec').notNull().default(0),
    leaveReason: text('leave_reason'),
    connectionCount: integer('connection_count').notNull().default(0),
    rejoinCount: integer('rejoin_count').notNull().default(0),
    qualitySummary: jsonb('quality_summary').$type<Record<string, unknown>>(),
    hadIncident: boolean('had_incident').notNull().default(false),
    createdAt: created(),
  },
  (t) => [index('session_participants_session_idx').on(t.rtcSessionId), index('session_participants_user_idx').on(t.userId)],
);

/** connection_id: one socket of a participant (a reconnect is a new connection). */
export const participantConnections = pgTable(
  'participant_connections',
  {
    id: uuid('id').primaryKey(),
    participantId: uuid('participant_id').notNull(),
    rtcSessionId: uuid('rtc_session_id')
      .notNull()
      .references(() => rtcSessions.id, { onDelete: 'cascade' }),
    realtimeNode: text('realtime_node'),
    openedAt: ts('opened_at').notNull(),
    closedAt: ts('closed_at'),
    closeCode: integer('close_code'),
    closeReason: text('close_reason'),
    userAgent: text('user_agent'),
    browser: text('browser'),
    os: text('os'),
    platform: text('platform'),
    sdkVersion: text('sdk_version'),
    networkType: text('network_type'),
    ipHash: text('ip_hash'),
    iceLocalType: text('ice_local_type'),
    iceRemoteType: text('ice_remote_type'),
    iceProtocol: text('ice_protocol'),
    relayProtocol: text('relay_protocol'),
  },
  (t) => [index('participant_connections_session_idx').on(t.rtcSessionId), index('participant_connections_participant_idx').on(t.participantId)],
);

export const rtcEvents = pgTable(
  'rtc_events',
  {
    id: uuid('id').primaryKey(),
    rtcSessionId: uuid('rtc_session_id'),
    orgId: uuid('org_id'),
    occurredAt: ts('occurred_at').notNull(),
    clientAt: ts('client_at'),
    source: text('source').notNull(),
    type: text('type').notNull(),
    severity: text('severity').notNull(),
    participantId: uuid('participant_id'),
    connectionId: uuid('connection_id'),
    targetParticipantId: uuid('target_participant_id'),
    node: text('node'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index('rtc_events_session_time_idx').on(t.rtcSessionId, t.occurredAt), index('rtc_events_time_idx').on(t.occurredAt)],
);

export const qualitySamples = pgTable(
  'quality_samples',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    rtcSessionId: uuid('rtc_session_id').notNull(),
    participantId: uuid('participant_id').notNull(),
    connectionId: uuid('connection_id'),
    remoteParticipantId: uuid('remote_participant_id'),
    windowStart: ts('window_start').notNull(),
    windowSec: real('window_sec').notNull(),
    direction: text('direction').notNull(),
    media: text('media').notNull(),
    bitrateKbps: real('bitrate_kbps'),
    packetLossPct: real('packet_loss_pct'),
    jitterMs: real('jitter_ms'),
    rttMs: real('rtt_ms'),
    fps: real('fps'),
    width: integer('width'),
    height: integer('height'),
    freezeCount: integer('freeze_count'),
    freezeMs: integer('freeze_ms'),
    concealmentPct: real('concealment_pct'),
    qualityLimitation: text('quality_limitation'),
    availableOutKbps: real('available_out_kbps'),
  },
  (t) => [
    index('quality_samples_session_time_idx').on(t.rtcSessionId, t.windowStart),
    index('quality_samples_participant_idx').on(t.participantId, t.windowStart),
    // Retention deletes by time (services/worker/src/retention.ts).
    index('quality_samples_time_idx').on(t.windowStart),
  ],
);

export const sessionIncidents = pgTable(
  'session_incidents',
  {
    id: id(),
    rtcSessionId: uuid('rtc_session_id')
      .notNull()
      .references(() => rtcSessions.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id'),
    type: text('type').notNull(),
    severity: text('severity').notNull(),
    cause: text('cause').notNull(),
    confidence: text('confidence').notNull(),
    startedAt: ts('started_at').notNull(),
    endedAt: ts('ended_at'),
    affectedParticipantIds: uuid('affected_participant_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    relatedParticipantId: uuid('related_participant_id'),
    triggerEventId: uuid('trigger_event_id'),
    summary: text('summary').notNull(),
    params: jsonb('params').$type<Record<string, string | number>>().notNull().default({}),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
    detectorVersion: integer('detector_version').notNull(),
    createdAt: created(),
  },
  (t) => [index('session_incidents_session_idx').on(t.rtcSessionId)],
);
