import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { resolveMeetingSettings, type MeetingDto, type MeetingRelation, type MeetingSettingsPatch } from '@dmeet/contracts';
import { meetingHosts, meetingInvitees, orgMembers, organizations, rtcSessions, users, type Db } from '@dmeet/db';
import type { AuthContext } from './auth.js';
import { decrypt } from './crypto.js';
import { COHOSTS_MUST_BE_MEMBERS } from '@dmeet/core/errors';
import { ApiError } from './errors.js';
import type { MeetingRow } from './policy.js';

async function cohostsOf(db: Db, meetingIds: string[]) {
  if (!meetingIds.length) return [];
  return db
    .select({ meetingId: meetingHosts.meetingId, userId: users.id, email: users.email, displayName: users.displayName })
    .from(meetingHosts)
    .innerJoin(users, eq(users.id, meetingHosts.userId))
    .where(inArray(meetingHosts.meetingId, meetingIds));
}

/** Active company members with these emails; any unknown email is an error. */
export async function resolveCohosts(db: Db, orgId: string, emails: string[] | undefined, ownerId: string) {
  if (!emails?.length) return [];
  const unique = [...new Set(emails.map((e) => e.toLowerCase()))];
  const rows = await db
    .select({ userId: users.id, email: users.email })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.status, 'active'), inArray(users.email, unique)));
  const missing = unique.filter((e) => !rows.some((r) => r.email.toLowerCase() === e));
  if (missing.length) throw new ApiError(COHOSTS_MUST_BE_MEMBERS, { params: { emails: missing.join(', ') } });
  return rows.filter((r) => r.userId !== ownerId);
}

/** The organizer, a co-host, or someone who manages all of this company's meetings. */
export function canManage(auth: AuthContext, m: MeetingRow, cohostIds: string[]) {
  return m.ownerUserId === auth.user.id || cohostIds.includes(auth.user.id) || (auth.orgId === m.orgId && auth.permissions.includes('meetings.manage_all'));
}

async function inviteesOf(db: Db, meetingIds: string[]) {
  if (!meetingIds.length) return [];
  return db
    .select({ meetingId: meetingInvitees.meetingId, email: meetingInvitees.email, userId: meetingInvitees.userId, displayName: users.displayName })
    .from(meetingInvitees)
    .leftJoin(users, eq(users.id, meetingInvitees.userId))
    .where(inArray(meetingInvitees.meetingId, meetingIds))
    .orderBy(meetingInvitees.createdAt, meetingInvitees.email);
}

/** Invitee counts, and which of these meetings the caller is invited to. */
async function inviteeFacts(db: Db, userId: string, meetingIds: string[]) {
  if (!meetingIds.length) return { counts: new Map<string, number>(), mine: new Set<string>() };
  const [counts, mine] = await Promise.all([
    db.select({ meetingId: meetingInvitees.meetingId, n: count() }).from(meetingInvitees).where(inArray(meetingInvitees.meetingId, meetingIds)).groupBy(meetingInvitees.meetingId),
    db
      .select({ meetingId: meetingInvitees.meetingId })
      .from(meetingInvitees)
      .where(and(eq(meetingInvitees.userId, userId), inArray(meetingInvitees.meetingId, meetingIds))),
  ]);
  return { counts: new Map(counts.map((c) => [c.meetingId, c.n])), mine: new Set(mine.map((m) => m.meetingId)) };
}

/** Meetings as the API returns them. Rows may come from several companies ("My meetings" spans them). */
export async function toDtos(db: Db, auth: AuthContext, rows: MeetingRow[]): Promise<MeetingDto[]> {
  const ids = rows.map((m) => m.id);
  const orgIds = [...new Set(rows.map((m) => m.orgId))];
  const [cohosts, owners, sessions, orgs, invited] = await Promise.all([
    cohostsOf(db, ids),
    rows.length
      ? db
          .select({ id: users.id, name: users.displayName })
          .from(users)
          .where(inArray(users.id, [...new Set(rows.map((m) => m.ownerUserId))]))
      : [],
    ids.length
      ? db
          .selectDistinctOn([rtcSessions.meetingId], { meetingId: rtcSessions.meetingId, id: rtcSessions.id })
          .from(rtcSessions)
          .where(inArray(rtcSessions.meetingId, ids))
          .orderBy(rtcSessions.meetingId, desc(rtcSessions.startedAt))
      : [],
    orgIds.length
      ? db.select({ id: organizations.id, name: organizations.name, settings: organizations.settings }).from(organizations).where(inArray(organizations.id, orgIds))
      : [],
    inviteeFacts(db, auth.user.id, ids),
  ]);
  const managed = rows.filter((m) =>
    canManage(
      auth,
      m,
      cohosts.filter((c) => c.meetingId === m.id).map((c) => c.userId),
    ),
  );
  const invitees = await inviteesOf(
    db,
    managed.map((m) => m.id),
  );
  return rows.map((m) => {
    const mine = cohosts.filter((c) => c.meetingId === m.id);
    const manage = managed.includes(m);
    const org = orgs.find((o) => o.id === m.orgId);
    const relation: MeetingRelation =
      m.ownerUserId === auth.user.id ? 'organizer' : mine.some((c) => c.userId === auth.user.id) ? 'cohost' : invited.mine.has(m.id) ? 'invited' : 'manager';
    return {
      id: m.id,
      orgId: m.orgId,
      orgName: org?.name ?? '',
      myRelation: relation,
      code: m.code,
      type: m.type as MeetingDto['type'],
      title: m.title,
      description: m.description,
      ownerUserId: m.ownerUserId,
      ownerName: owners.find((o) => o.id === m.ownerUserId)?.name ?? '',
      startAt: m.startAt?.toISOString() ?? null,
      durationMin: m.durationMin,
      timezone: m.timezone,
      status: m.status as MeetingDto['status'],
      hasPasscode: !!m.passcodeEncrypted,
      passcode: manage && m.passcodeEncrypted ? decrypt(m.passcodeEncrypted) : null,
      settings: m.settings as MeetingSettingsPatch,
      effectiveSettings: resolveMeetingSettings((org?.settings.meetingDefaults ?? {}) as MeetingSettingsPatch, m.settings as MeetingSettingsPatch),
      cohosts: mine.map(({ userId, email, displayName }) => ({ userId, email, displayName })),
      invitees: manage ? invitees.filter((i) => i.meetingId === m.id).map(({ email, userId, displayName }) => ({ email, userId, displayName })) : [],
      inviteeCount: invited.counts.get(m.id) ?? 0,
      canManage: manage,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      lastSessionId: sessions.find((s) => s.meetingId === m.id)?.id ?? null,
    };
  });
}
