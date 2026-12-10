import { and, eq, inArray, or } from 'drizzle-orm';
import { MAX_INVITEES } from '@dmeet/contracts';
import { meetingInvitees, orgMembers, organizations, users, type Db } from '@dmeet/db';
import { TOO_MANY_INVITEES } from '@dmeet/core/errors';
import { ApiError } from './errors.js';
import type { Tx } from './personal-workspace.js';

/**
 * The invitee list to store: lower-cased, each email once, without the organizer and the co-hosts
 * (they already have the meeting). At most MAX_INVITEES.
 */
export function normalizeInvitees(emails: readonly string[], exclude: readonly string[]): string[] {
  const skip = new Set(exclude.map((e) => e.trim().toLowerCase()));
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter((e) => e && !skip.has(e)))];
  if (list.length > MAX_INVITEES) throw new ApiError(TOO_MANY_INVITEES, { params: { max: MAX_INVITEES } });
  return list;
}

/** What changes between the stored invitees and the new list (only these rows are touched, so later RSVP data survives an edit). */
export function diffInvitees(current: readonly string[], next: readonly string[]): { added: string[]; removed: string[] } {
  const now = new Set(current.map((e) => e.toLowerCase()));
  const wanted = new Set(next.map((e) => e.toLowerCase()));
  return { added: [...wanted].filter((e) => !now.has(e)), removed: [...now].filter((e) => !wanted.has(e)) };
}

/**
 * Which emails are colleagues: active members of the meeting's org, or of a company the organizer is
 * an active member of. Only those are linked to an account; every other email stays unlinked, so the
 * API never reveals whether an outside address has a DMeet account.
 */
export async function colleagueIds(db: Db | Tx, meetingOrgId: string, organizerId: string, emails: readonly string[]): Promise<Map<string, string>> {
  if (!emails.length) return new Map();
  const organizerCompanies = db
    .select({ orgId: orgMembers.orgId })
    .from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, organizerId), eq(orgMembers.status, 'active'), eq(organizations.type, 'company')));
  const rows = await db
    .selectDistinct({ userId: users.id, email: users.email })
    .from(users)
    .innerJoin(orgMembers, and(eq(orgMembers.userId, users.id), eq(orgMembers.status, 'active')))
    .where(and(inArray(users.email, [...emails]), or(eq(orgMembers.orgId, meetingOrgId), inArray(orgMembers.orgId, organizerCompanies))));
  return new Map(rows.map((r) => [r.email.toLowerCase(), r.userId]));
}

/**
 * Applies a new invitee list to a meeting as a diff, inside the caller's transaction. Returns counts
 * for the audit log (never the outside emails themselves).
 */
export async function saveInvitees(
  tx: Tx,
  meeting: { id: string; orgId: string; ownerUserId: string },
  next: readonly string[],
  actorId: string,
): Promise<{ added: number; removed: number; linked: number }> {
  const current = await tx.select({ email: meetingInvitees.email }).from(meetingInvitees).where(eq(meetingInvitees.meetingId, meeting.id));
  const { added, removed } = diffInvitees(
    current.map((c) => c.email),
    next,
  );
  if (removed.length) await tx.delete(meetingInvitees).where(and(eq(meetingInvitees.meetingId, meeting.id), inArray(meetingInvitees.email, removed)));
  const linked = await colleagueIds(tx, meeting.orgId, meeting.ownerUserId, added);
  if (added.length) {
    await tx
      .insert(meetingInvitees)
      .values(added.map((email) => ({ meetingId: meeting.id, orgId: meeting.orgId, email, userId: linked.get(email) ?? null, addedByUserId: actorId })))
      .onConflictDoNothing();
  }
  return { added: added.length, removed: removed.length, linked: linked.size };
}
