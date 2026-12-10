/**
 * Keeps Valkey's copy of the meeting policies (dmeet:meeting:<code>) in step with the database. The
 * DMeet server refuses a code that isn't in Valkey, so a lost write or a wiped Valkey must be repaired:
 * - every run republishes meetings changed in the last 15 minutes (a missed write after an API error);
 * - when the sentinel key is missing (Valkey lost its data), it republishes everything, then sets it;
 * - it ends instant meetings nobody started within 24 hours, with a tombstone.
 */
import { and, asc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import {
  INSTANT_UNUSED_MS,
  meetingLife,
  meetingPolicyKey,
  POLICY_SYNC_SENTINEL,
  POLICY_TOMBSTONE_TTL_SEC,
  resolveMeetingSettings,
  toMeetingPolicy,
  type MeetingSettingsPatch,
  type MeetingTombstone,
} from '@dmeet/contracts';
import { meetings, organizations, type Db } from '@dmeet/db';

type MeetingRow = typeof meetings.$inferSelect;
const PAGE = 1000;
const RECENT_MS = 15 * 60_000;

/** Leaves a tombstone under a code that can no longer be joined. */
export async function writeTombstone(redis: Redis, code: string, gone: MeetingTombstone['gone'], meetingId: string): Promise<void> {
  await redis.set(meetingPolicyKey(code), JSON.stringify({ gone, meetingId } satisfies MeetingTombstone), 'EX', POLICY_TOMBSTONE_TTL_SEC);
}

/** Publishes one page of meetings in a single round trip. Closed ones older than the tombstone time are skipped. */
async function publishRows(db: Db, redis: Redis, rows: MeetingRow[]): Promise<number> {
  if (!rows.length) return 0;
  const orgIds = [...new Set(rows.map((m) => m.orgId))];
  const orgs = await db.select({ id: organizations.id, settings: organizations.settings }).from(organizations).where(inArray(organizations.id, orgIds));
  const defaults = new Map(orgs.map((o) => [o.id, (o.settings.meetingDefaults ?? {}) as MeetingSettingsPatch]));
  const pipe = redis.pipeline();
  const tombstoneAfter = Date.now() - POLICY_TOMBSTONE_TTL_SEC * 1000;
  for (const m of rows) {
    const life = meetingLife(m);
    if (life === 'joinable') {
      pipe.set(meetingPolicyKey(m.code), JSON.stringify(toMeetingPolicy(m, resolveMeetingSettings(defaults.get(m.orgId), m.settings as MeetingSettingsPatch))));
    } else if (m.updatedAt.getTime() > tombstoneAfter) {
      pipe.set(meetingPolicyKey(m.code), JSON.stringify({ gone: life, meetingId: m.id } satisfies MeetingTombstone), 'EX', POLICY_TOMBSTONE_TTL_SEC);
    }
  }
  const results = (await pipe.exec()) ?? [];
  const failed = results.find(([err]) => err);
  if (failed) throw failed[0];
  return results.length;
}

/** Ends instant meetings nobody started within 24 hours, and closes their links. */
async function expireUnusedInstant(db: Db, redis: Redis): Promise<number> {
  const cutoff = new Date(Date.now() - INSTANT_UNUSED_MS).toISOString();
  const rows = await db
    .update(meetings)
    .set({ status: 'ended', updatedAt: new Date() })
    .where(and(eq(meetings.type, 'instant'), eq(meetings.status, 'scheduled'), lt(meetings.createdAt, sql`${cutoff}::timestamptz`)))
    .returning({ id: meetings.id, code: meetings.code });
  for (const m of rows) await writeTombstone(redis, m.code, 'ended', m.id);
  return rows.length;
}

/** One run of the 5-minute job. */
export async function syncPolicies(db: Db, redis: Redis, log: Logger): Promise<{ mode: 'full' | 'incremental'; published: number; expired: number }> {
  const expired = await expireUnusedInstant(db, redis);
  const full = !(await redis.exists(POLICY_SYNC_SENTINEL));
  let published = 0;
  if (full) {
    // Valkey lost its keys: page through every meeting by id.
    let after: string | null = null;
    for (;;) {
      const rows: MeetingRow[] = await db
        .select()
        .from(meetings)
        .where(after ? gt(meetings.id, after) : undefined)
        .orderBy(asc(meetings.id))
        .limit(PAGE);
      published += await publishRows(db, redis, rows);
      if (rows.length < PAGE) break;
      after = rows[rows.length - 1]!.id;
    }
    await redis.set(POLICY_SYNC_SENTINEL, new Date().toISOString());
  } else {
    const since = new Date(Date.now() - RECENT_MS).toISOString();
    const rows = await db
      .select()
      .from(meetings)
      .where(gt(meetings.updatedAt, sql`${since}::timestamptz`));
    published = await publishRows(db, redis, rows);
  }
  if (full || expired) log.info({ mode: full ? 'full' : 'incremental', published, expired }, 'meeting policies synced');
  return { mode: full ? 'full' : 'incremental', published, expired };
}
