import { and, eq, sql } from 'drizzle-orm';
import type { UpdateMeetingRequest } from '@dmeet/contracts';
import { meetingHosts, meetings, type Db } from '@dmeet/db';
import { encrypt, meetingCode } from './crypto.js';
import { MEETING_CHANGED_MEANWHILE } from '@dmeet/core/errors';
import { ApiError } from './errors.js';
import type { Tx } from './personal-workspace.js';
import type { MeetingRow } from './policy.js';

/**
 * Same version as the client loaded? Timestamps are compared at millisecond precision, because that's
 * all an ISO string (and a JS Date) carries.
 */
export const sameVersion = (updatedAt: string) => sql`date_trunc('milliseconds', ${meetings.updatedAt}) = ${updatedAt}::timestamptz`;

export const conflict = () => new ApiError(MEETING_CHANGED_MEANWHILE);

/**
 * Saves an edit (PATCH /meetings/:id and PATCH /me/personal-room). With `updatedAt`, a change someone
 * else saved meanwhile is a `conflict` instead of being overwritten. `cohosts` null leaves them as they are.
 * `alsoInTx` runs in the same transaction (the invitee diff), so a conflict saves nothing.
 */
export async function saveMeetingChanges(
  db: Db,
  m: MeetingRow,
  body: UpdateMeetingRequest,
  cohosts: { userId: string }[] | null,
  alsoInTx?: (tx: Tx) => Promise<void>,
): Promise<MeetingRow> {
  const [updated] = await db.transaction(async (tx) => {
    if (body.updatedAt) {
      const [current] = await tx
        .select({ id: meetings.id })
        .from(meetings)
        .where(and(eq(meetings.id, m.id), sameVersion(body.updatedAt)))
        .for('update');
      if (!current) throw conflict();
    }
    if (cohosts) {
      await tx.delete(meetingHosts).where(eq(meetingHosts.meetingId, m.id));
      if (cohosts.length) await tx.insert(meetingHosts).values(cohosts.map((c) => ({ meetingId: m.id, userId: c.userId })));
    }
    if (alsoInTx) await alsoInTx(tx);
    return tx
      .update(meetings)
      .set({
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.startAt !== undefined ? { startAt: body.startAt ? new Date(body.startAt) : null } : {}),
        ...(body.durationMin !== undefined ? { durationMin: body.durationMin } : {}),
        ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
        ...(body.passcode !== undefined ? { passcodeEncrypted: body.passcode ? encrypt(body.passcode) : null } : {}),
        ...(body.settings ? { settings: body.settings, settingsVersion: m.settingsVersion + 1 } : {}),
        updatedAt: new Date(),
      })
      .where(eq(meetings.id, m.id))
      .returning();
  });
  return updated!;
}

/** Audit metadata for an edit, with the passcode masked. */
export const editMetadata = (body: { passcode?: string | null; invitees?: string[] } & Record<string, unknown>) => {
  const { invitees: _, ...rest } = body;
  return { ...rest, passcode: body.passcode ? '***' : body.passcode };
};

/**
 * Inserts a meeting with a fresh server-made code, trying again (5 times) if the code is taken.
 * Undefined when every try clashed with a unique index (for a personal room: the person already has one).
 */
export async function insertWithCode(tx: Tx, values: Omit<typeof meetings.$inferInsert, 'code'>): Promise<MeetingRow | undefined> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await tx
      .insert(meetings)
      .values({ ...values, code: meetingCode() })
      .onConflictDoNothing()
      .returning();
    if (row) return row;
  }
  return undefined;
}
