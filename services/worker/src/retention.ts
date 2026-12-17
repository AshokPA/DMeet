import { sql } from 'drizzle-orm';
import type { Db } from '@dmeet/db';
import type { Logger } from 'pino';
import { metrics } from './metrics.js';

/**
 * Deletes data past its retention period (see docs/plan.md, "Data retention"):
 * - raw meeting events and quality samples after `rawDays`;
 * - session summaries (sessions, and through ON DELETE CASCADE their participants, connections and
 *   incidents) after `sessionDays`;
 * - sign-in sessions 30 days after they expired or were revoked;
 * - invitations 90 days after they expired;
 * - answered or cancelled join requests 90 days after that;
 * - password reset links 1 day after they expired;
 * - outside (unlinked) meeting invitees 365 days after their meeting was cancelled or ended.
 * Audit logs are kept for as long as the company exists.
 *
 * Deletes in batches so no table is locked for long. Each statement uses an index on the timestamp.
 */
const BATCH = 5000;

export interface RetentionPolicy {
  rawDays: number;
  sessionDays: number;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export async function runRetention(db: Db, log: Logger, policy: RetentionPolicy): Promise<Record<string, number>> {
  const raw = daysAgo(policy.rawDays);
  const sessions = daysAgo(policy.sessionDays);
  const yesterday = daysAgo(1);
  const old = daysAgo(30);
  const veryOld = daysAgo(90);
  const yearOld = daysAgo(365);
  // Dates go in as ISO strings with ::timestamptz (postgres.js can't serialize a Date inside sql``).
  const jobs: [string, ReturnType<typeof sql>][] = [
    ['rtc_events', sql`delete from rtc_events where id in (select id from rtc_events where occurred_at < ${raw}::timestamptz limit ${BATCH})`],
    ['quality_samples', sql`delete from quality_samples where id in (select id from quality_samples where window_start < ${raw}::timestamptz limit ${BATCH})`],
    ['rtc_sessions', sql`delete from rtc_sessions where id in (select id from rtc_sessions where started_at < ${sessions}::timestamptz limit ${BATCH})`],
    [
      'auth_sessions',
      sql`delete from auth_sessions where id in (select id from auth_sessions where expires_at < ${old}::timestamptz or revoked_at < ${old}::timestamptz limit ${BATCH})`,
    ],
    ['org_invitations', sql`delete from org_invitations where id in (select id from org_invitations where expires_at < ${veryOld}::timestamptz limit ${BATCH})`],
    ['verification_tokens', sql`delete from verification_tokens where id in (select id from verification_tokens where expires_at < ${yesterday}::timestamptz limit ${BATCH})`],
    ['org_join_requests', sql`delete from org_join_requests where id in (select id from org_join_requests where decided_at < ${veryOld}::timestamptz limit ${BATCH})`],
    [
      'meeting_invitees',
      sql`delete from meeting_invitees where id in (
        select i.id from meeting_invitees i join meetings m on m.id = i.meeting_id
        where i.user_id is null
          and ((m.status = 'cancelled' and coalesce(m.cancelled_at, m.updated_at) < ${yearOld}::timestamptz)
            or (m.start_at is not null and m.start_at + make_interval(mins => m.duration_min) < ${yearOld}::timestamptz))
        limit ${BATCH})`,
    ],
  ];
  const deleted: Record<string, number> = {};
  for (const [table, statement] of jobs) {
    let total = 0;
    for (;;) {
      const result = await db.execute(statement);
      const n = Number((result as { count?: number }).count ?? 0);
      total += n;
      if (n < BATCH) break;
    }
    deleted[table] = total;
    if (total) metrics.rowsDeleted.inc({ table }, total);
  }
  log.info({ deleted, rawDays: policy.rawDays, sessionDays: policy.sessionDays }, 'retention run finished');
  return deleted;
}
