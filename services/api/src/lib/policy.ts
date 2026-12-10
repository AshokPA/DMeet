import { and, eq, ne } from 'drizzle-orm';
import { meetingLife, resolveMeetingSettings, toMeetingPolicy, type MeetingSettings, type MeetingSettingsPatch, type MeetingTombstone } from '@dmeet/contracts';
import { meetings, organizations, type Db } from '@dmeet/db';
import type { Deps } from '../app.js';

export type MeetingRow = typeof meetings.$inferSelect;

/** The company's (or personal workspace's) saved meeting defaults. */
export async function orgDefaults(db: Db, orgId: string): Promise<MeetingSettingsPatch> {
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, orgId), columns: { settings: true } });
  return (org?.settings.meetingDefaults ?? {}) as MeetingSettingsPatch;
}

export async function effectiveSettings(db: Db, m: MeetingRow): Promise<MeetingSettings> {
  return resolveMeetingSettings(await orgDefaults(db, m.orgId), m.settings as MeetingSettingsPatch);
}

/**
 * Tell the DMeet server about a meeting. A joinable one gets its rules (so joins without a ticket
 * follow them too); one that is over or cancelled gets a tombstone, so even an old ticket is refused.
 */
export async function publish({ db, valkey }: Deps, m: MeetingRow): Promise<void> {
  const life = meetingLife(m);
  if (life !== 'joinable') return publishTombstone({ valkey }, m.code, life, m.id);
  await valkey.publishPolicy(m.code, toMeetingPolicy(m, await effectiveSettings(db, m)));
}

/** Close a code for good (30 days in Valkey; after that it is unknown, which is refused too). */
export async function publishTombstone({ valkey }: Pick<Deps, 'valkey'>, code: string, gone: MeetingTombstone['gone'], meetingId: string): Promise<void> {
  await valkey.publishTombstone(code, { gone, meetingId });
}

/** Company defaults changed: every meeting that can still be joined gets the new rules. */
export async function republishOrgMeetings(deps: Deps, orgId: string): Promise<void> {
  const rows = await deps.db
    .select()
    .from(meetings)
    .where(and(eq(meetings.orgId, orgId), ne(meetings.status, 'cancelled')));
  for (const m of rows) if (meetingLife(m) === 'joinable') await publish(deps, m);
}
