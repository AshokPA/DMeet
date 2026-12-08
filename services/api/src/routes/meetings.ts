import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { SignJWT } from 'jose';
import {
  createMeetingSchema,
  joinTicketSchema,
  listMeetingsQuery,
  resolveMeetingSettings,
  updateMeetingSchema,
  type JoinTicketClaims,
  type JoinTicketResponse,
  IDEMPOTENCY_HEADER,
  type MeetingDto,
  type MeetingPolicy,
  type MeetingPreviewDto,
  type MeetingSettings,
  type MeetingSettingsPatch,
  type RtcRole,
} from '@dmeet/contracts';
import { meetingHosts, meetings, orgMembers, organizations, rtcSessions, users, type Db } from '@dmeet/db';
import type { Deps } from '../app.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { requireOrg, type AuthContext } from '../lib/auth.js';
import { decrypt, encrypt, meetingCode, sameSecret } from '../lib/crypto.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { decodeCursor, toPage } from '../lib/page.js';
import { z } from 'zod';

const IDEMPOTENCY_TTL_SEC = 24 * 60 * 60;
const offsetCursor = z.object({ o: z.number().int().min(0).max(100_000) });

type MeetingRow = typeof meetings.$inferSelect;
const ticketKey = new TextEncoder().encode(config.joinTicketSecret);

async function orgDefaults(db: Db, orgId: string): Promise<MeetingSettingsPatch> {
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, orgId), columns: { settings: true } });
  return (org?.settings.meetingDefaults ?? {}) as MeetingSettingsPatch;
}

async function effectiveSettings(db: Db, m: MeetingRow): Promise<MeetingSettings> {
  return resolveMeetingSettings(await orgDefaults(db, m.orgId), m.settings as MeetingSettingsPatch);
}

function policyFor(m: MeetingRow, settings: MeetingSettings): MeetingPolicy {
  return {
    meetingId: m.id,
    orgId: m.orgId,
    title: m.title,
    ticketRequired: settings.whoCanJoin !== 'anyone' || !!m.passcodeEncrypted,
    cancelled: m.status === 'cancelled',
    settings,
  };
}

/** Tell the DMeet server about a company meeting, so joins without a ticket follow its rules too. */
async function publish({ db, valkey }: Deps, m: MeetingRow) {
  await valkey.publishPolicy(m.code, policyFor(m, await effectiveSettings(db, m)));
}

/** Company defaults changed: every meeting that can still be joined gets the new rules. */
export async function republishOrgMeetings(deps: Deps, orgId: string) {
  const rows = await deps.db
    .select()
    .from(meetings)
    .where(and(eq(meetings.orgId, orgId), ne(meetings.status, 'cancelled')));
  for (const m of rows) await publish(deps, m);
}

async function cohostsOf(db: Db, meetingIds: string[]) {
  if (!meetingIds.length) return [];
  return db
    .select({ meetingId: meetingHosts.meetingId, userId: users.id, email: users.email, displayName: users.displayName })
    .from(meetingHosts)
    .innerJoin(users, eq(users.id, meetingHosts.userId))
    .where(inArray(meetingHosts.meetingId, meetingIds));
}

/** Active company members with these emails; any unknown email is an error. */
async function resolveCohosts(db: Db, orgId: string, emails: string[] | undefined, ownerId: string) {
  if (!emails?.length) return [];
  const unique = [...new Set(emails.map((e) => e.toLowerCase()))];
  const rows = await db
    .select({ userId: users.id, email: users.email })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.status, 'active'), inArray(users.email, unique)));
  const missing = unique.filter((e) => !rows.some((r) => r.email.toLowerCase() === e));
  if (missing.length) throw new ApiError('invalid-request', `Co-hosts must be members of the company: ${missing.join(', ')}`);
  return rows.filter((r) => r.userId !== ownerId);
}

function canManage(auth: AuthContext, m: MeetingRow, cohostIds: string[]) {
  return m.ownerUserId === auth.user.id || cohostIds.includes(auth.user.id) || (auth.orgId === m.orgId && auth.permissions.includes('meetings.manage_all'));
}

async function toDtos(db: Db, auth: AuthContext, rows: MeetingRow[]): Promise<MeetingDto[]> {
  const ids = rows.map((m) => m.id);
  const [cohosts, owners, sessions, defaults] = await Promise.all([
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
    rows[0] ? orgDefaults(db, rows[0].orgId) : Promise.resolve({}),
  ]);
  return rows.map((m) => {
    const mine = cohosts.filter((c) => c.meetingId === m.id);
    const manage = canManage(
      auth,
      m,
      mine.map((c) => c.userId),
    );
    return {
      id: m.id,
      orgId: m.orgId,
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
      effectiveSettings: resolveMeetingSettings(defaults, m.settings as MeetingSettingsPatch),
      cohosts: mine.map(({ userId, email, displayName }) => ({ userId, email, displayName })),
      canManage: manage,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      lastSessionId: sessions.find((s) => s.meetingId === m.id)?.id ?? null,
    };
  });
}

export async function meetingRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  async function load(req: FastifyRequest<{ Params: { id: string } }>) {
    const auth = requireOrg(req, 'meetings.create');
    if (!/^[0-9a-f-]{36}$/.test(req.params.id)) throw notFound('That meeting');
    const m = await db.query.meetings.findFirst({ where: and(eq(meetings.id, req.params.id), eq(meetings.orgId, auth.orgId)) });
    if (!m) throw notFound('That meeting');
    const [dto] = await toDtos(db, auth, [m]);
    return { auth, m, dto: dto! };
  }

  app.get<{ Querystring: Record<string, string> }>('/meetings', async (req) => {
    const auth = requireOrg(req, 'meetings.create');
    const { scope, cursor: rawCursor, limit } = parse(listMeetingsQuery, req.query);
    // Offset cursor: start times can be empty (instant meetings), so there's no clean keyset here.
    const offset = decodeCursor(rawCursor, offsetCursor)?.o ?? 0;
    const all = req.query.all === 'true' && auth.permissions.includes('meetings.manage_all');
    const notOver = sql`(${meetings.status} = 'live' or ${meetings.startAt} is null or ${meetings.startAt} + make_interval(mins => ${meetings.durationMin}) >= now())`;
    const mine = or(
      eq(meetings.ownerUserId, auth.user.id),
      inArray(meetings.id, db.select({ id: meetingHosts.meetingId }).from(meetingHosts).where(eq(meetingHosts.userId, auth.user.id))),
    );
    const when = scope === 'upcoming' ? and(ne(meetings.status, 'cancelled'), notOver) : scope === 'past' ? sql`not ${notOver} or ${meetings.status} = 'cancelled'` : undefined;
    const rows = await db
      .select()
      .from(meetings)
      .where(and(eq(meetings.orgId, auth.orgId), all ? undefined : mine, when))
      .orderBy(scope === 'upcoming' ? asc(meetings.startAt) : desc(meetings.startAt), desc(meetings.id))
      .limit(limit + 1)
      .offset(offset);
    return toPage(
      rows,
      limit,
      (shown) => toDtos(db, auth, shown),
      () => ({ o: offset + limit }),
    );
  });

  app.post('/meetings', async (req, reply) => {
    const auth = requireOrg(req, 'meetings.create');
    const body = parse(createMeetingSchema, req.body);
    // A retried request with the same Idempotency-Key gets the meeting the first one made, not a second meeting.
    const idemRaw = req.headers[IDEMPOTENCY_HEADER];
    const idem = typeof idemRaw === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(idemRaw) ? `dmeet:idem:meeting:${auth.user.id}:${idemRaw}` : null;
    if (idem) {
      const first = await deps.valkey.redis.set(idem, 'pending', 'EX', IDEMPOTENCY_TTL_SEC, 'NX');
      if (first !== 'OK') {
        const earlier = await deps.valkey.redis.get(idem);
        if (!earlier || earlier === 'pending') throw new ApiError('conflict', 'This meeting is still being created. Try again in a moment.');
        const prev = await db.query.meetings.findFirst({ where: and(eq(meetings.id, earlier), eq(meetings.orgId, auth.orgId)) });
        if (!prev) throw notFound('That meeting');
        const [again] = await toDtos(db, auth, [prev]);
        return reply.code(201).send(again);
      }
    }
    try {
      const cohosts = await resolveCohosts(db, auth.orgId, body.cohosts, auth.user.id);
      const m = await db.transaction(async (tx) => {
        let row: MeetingRow | undefined;
        for (let attempt = 0; !row && attempt < 5; attempt++) {
          [row] = await tx
            .insert(meetings)
            .values({
              orgId: auth.orgId,
              code: meetingCode(),
              type: body.type,
              title: body.title,
              description: body.description ?? null,
              ownerUserId: auth.user.id,
              createdByUserId: auth.user.id,
              startAt: body.type === 'instant' ? new Date() : new Date(body.startAt!),
              durationMin: body.durationMin,
              timezone: body.timezone ?? auth.user.timezone,
              passcodeEncrypted: body.passcode ? encrypt(body.passcode) : null,
              settings: body.settings ?? {},
            })
            .onConflictDoNothing({ target: meetings.code })
            .returning();
        }
        if (!row) throw new ApiError('internal-error', 'Could not create a meeting code.');
        if (cohosts.length) await tx.insert(meetingHosts).values(cohosts.map((c) => ({ meetingId: row!.id, userId: c.userId })));
        return row;
      });
      await publish(deps, m);
      await audit(db, req, {
        orgId: auth.orgId,
        actorUserId: auth.user.id,
        action: 'meeting.created',
        targetType: 'meeting',
        targetId: m.id,
        metadata: { type: m.type, code: m.code },
      });
      if (idem) await deps.valkey.redis.set(idem, m.id, 'EX', IDEMPOTENCY_TTL_SEC);
      const [dto] = await toDtos(db, auth, [m]);
      return reply.code(201).send(dto);
    } catch (err) {
      if (idem) await deps.valkey.redis.del(idem).catch(() => undefined);
      throw err;
    }
  });

  app.get<{ Params: { id: string } }>('/meetings/:id', async (req) => (await load(req)).dto);

  app.patch<{ Params: { id: string } }>('/meetings/:id', async (req) => {
    const { auth, m, dto } = await load(req);
    if (!dto.canManage) throw forbidden('Only the organizer, co-hosts and admins can change this meeting.');
    if (m.status === 'cancelled') throw new ApiError('meeting-cancelled', 'This meeting was cancelled.');
    const body = parse(updateMeetingSchema, req.body);
    // Optimistic concurrency: the client sends the updatedAt it last saw. Timestamps are compared at
    // millisecond precision, because that's all an ISO string (and a JS Date) carries.
    const sameVersion = body.updatedAt ? sql`date_trunc('milliseconds', ${meetings.updatedAt}) = ${body.updatedAt}::timestamptz` : undefined;
    const cohosts = body.cohosts ? await resolveCohosts(db, auth.orgId, body.cohosts, m.ownerUserId) : null;
    const [updated] = await db.transaction(async (tx) => {
      if (body.updatedAt) {
        const [current] = await tx
          .select({ id: meetings.id })
          .from(meetings)
          .where(and(eq(meetings.id, m.id), sameVersion))
          .for('update');
        if (!current) throw new ApiError('conflict', 'Someone else changed this meeting. Reload it and try again.');
      }
      if (cohosts) {
        await tx.delete(meetingHosts).where(eq(meetingHosts.meetingId, m.id));
        if (cohosts.length) await tx.insert(meetingHosts).values(cohosts.map((c) => ({ meetingId: m.id, userId: c.userId })));
      }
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
    await publish(deps, updated!);
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'meeting.updated',
      targetType: 'meeting',
      targetId: m.id,
      metadata: { ...body, passcode: body.passcode ? '***' : body.passcode },
    });
    return (await toDtos(db, auth, [updated!]))[0];
  });

  /** Cancel: the link stops working (the DMeet server refuses it). */
  app.delete<{ Params: { id: string } }>('/meetings/:id', async (req, reply) => {
    const { auth, m, dto } = await load(req);
    if (!dto.canManage) throw forbidden('Only the organizer, co-hosts and admins can cancel this meeting.');
    const [updated] = await db.update(meetings).set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() }).where(eq(meetings.id, m.id)).returning();
    await publish(deps, updated!);
    await audit(db, req, { orgId: auth.orgId, actorUserId: auth.user.id, action: 'meeting.cancelled', targetType: 'meeting', targetId: m.id });
    return reply.code(204).send();
  });

  // ---------------------------------------------------------------- joining (public, sign-in optional)

  async function byCode(code: string) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) throw notFound('That meeting');
    const rows = await db
      .select({ m: meetings, orgName: organizations.name })
      .from(meetings)
      .innerJoin(organizations, eq(organizations.id, meetings.orgId))
      .where(eq(meetings.code, code));
    if (!rows[0]) throw notFound('That meeting');
    return rows[0];
  }

  /** Who the caller is to this meeting. */
  async function relation(auth: AuthContext | null, m: MeetingRow) {
    if (!auth) return { member: false, host: false, cohost: false };
    const member = !!(await db.query.orgMembers.findFirst({
      where: and(eq(orgMembers.orgId, m.orgId), eq(orgMembers.userId, auth.user.id), eq(orgMembers.status, 'active')),
      columns: { id: true },
    }));
    const host = member && m.ownerUserId === auth.user.id;
    const cohost =
      member &&
      !host &&
      !!(await db.query.meetingHosts.findFirst({ where: and(eq(meetingHosts.meetingId, m.id), eq(meetingHosts.userId, auth.user.id)), columns: { userId: true } }));
    return { member, host, cohost };
  }

  /** 204 means "not a company meeting": the app joins it as an open meeting, as before. */
  app.get<{ Params: { code: string } }>('/meetings/by-code/:code', async (req, reply) => {
    const found = await byCode(req.params.code).catch((err: unknown) => {
      if (err instanceof ApiError && err.code === 'not-found') return null;
      throw err;
    });
    if (!found) return reply.code(204).send();
    const { m, orgName } = found;
    const settings = await effectiveSettings(db, m);
    const rel = await relation(req.auth, m);
    return {
      code: m.code,
      title: m.title,
      orgName,
      status: m.status as MeetingPreviewDto['status'],
      startAt: m.startAt?.toISOString() ?? null,
      signInRequired: settings.whoCanJoin !== 'anyone',
      companyOnly: settings.whoCanJoin === 'company',
      passcodeRequired: !!m.passcodeEncrypted && !rel.member,
      isHost: rel.host || rel.cohost,
    } satisfies MeetingPreviewDto;
  });

  app.post<{ Params: { code: string } }>('/meetings/by-code/:code/join-ticket', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const body = parse(joinTicketSchema, req.body);
    const { m } = await byCode(req.params.code);
    if (m.status === 'cancelled') throw new ApiError('meeting-cancelled', 'This meeting was cancelled.');
    const settings = await effectiveSettings(db, m);
    const auth = req.auth;
    const rel = await relation(auth, m);

    if (settings.whoCanJoin !== 'anyone' && !auth) throw new ApiError('sign-in-required', 'Sign in to join this meeting.');
    if (settings.whoCanJoin === 'company' && !rel.member) throw new ApiError('company-only', 'Only people in this company can join.');
    if (m.passcodeEncrypted && !rel.member) {
      if (!body.passcode) throw new ApiError('passcode-required', 'Enter the meeting passcode.');
      if (!sameSecret(body.passcode, decrypt(m.passcodeEncrypted))) throw new ApiError('passcode-wrong', 'That passcode is not right.');
    }
    const name = auth ? auth.user.displayName : body.displayName;
    if (!name) throw new ApiError('invalid-request', 'Enter your name.');

    const role: RtcRole = rel.host ? 'host' : rel.cohost ? 'cohost' : 'participant';
    const bypassLobby = settings.lobbyBypass === 'everyone' || rel.host || rel.cohost || (settings.lobbyBypass === 'company' && rel.member);
    const claims: JoinTicketClaims = {
      v: 1,
      code: m.code,
      meetingId: m.id,
      orgId: m.orgId,
      title: m.title,
      kind: rel.member ? 'member' : 'guest',
      userId: auth?.user.id ?? null,
      name: name.slice(0, 40),
      role,
      bypassLobby,
      settings,
    };
    const ticket = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('dmeet-api')
      .setAudience('dmeet-realtime')
      .setIssuedAt()
      .setExpirationTime(`${config.joinTicketTtlSec}s`)
      .sign(ticketKey);
    // Keep the DMeet server's copy of the policy fresh (it may have restarted since the meeting was made).
    await deps.valkey.publishPolicy(m.code, policyFor(m, settings));
    return { ticket, role, displayName: claims.name, title: m.title, settings } satisfies JoinTicketResponse;
  });
}
