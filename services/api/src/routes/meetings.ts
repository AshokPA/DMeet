import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { union } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { SignJWT } from 'jose';
import {
  createMeetingSchema,
  joinTicketSchema,
  listMeetingsQuery,
  meetingLife,
  toMeetingPolicy,
  updateMeetingSchema,
  type JoinTicketClaims,
  type JoinTicketResponse,
  type MeetingPreviewDto,
  type UpdateMeetingRequest,
} from '@dmeet/contracts';
import { meetingHosts, meetingInvitees, meetings, orgMembers, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { requireAuth, requireOrg, type AuthContext } from '../lib/auth.js';
import { decrypt, encrypt, sameSecret } from '../lib/crypto.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { idempotencyKey, idempotent } from '../lib/idempotency.js';
import { normalizeInvitees, saveInvitees } from '../lib/invitees.js';
import { joinDecision, NO_RELATION, type MeetingRelationFacts } from '../lib/join-decision.js';
import { resolveCohosts, toDtos } from '../lib/meeting-dto.js';
import { editMetadata, insertWithCode, saveMeetingChanges } from '../lib/meeting-update.js';
import { decodeCursor, toPage } from '../lib/page.js';
import { ensurePersonalWorkspace } from '../lib/personal-workspace.js';
import { effectiveSettings, publish, type MeetingRow } from '../lib/policy.js';
import { z } from 'zod';

const offsetCursor = z.object({ o: z.number().int().min(0).max(100_000) });
const ticketKey = new TextEncoder().encode(config.joinTicketSecret);

/** Where a new meeting goes: the active company, or (with `inPersonalWorkspace`) the caller's own workspace. */
async function creationContext(deps: Deps, req: FastifyRequest, inPersonalWorkspace: boolean | undefined): Promise<{ auth: AuthContext; orgId: string }> {
  if (!inPersonalWorkspace) {
    const auth = requireOrg(req, 'meetings.create');
    return { auth, orgId: auth.orgId };
  }
  // Everyone owns their personal workspace, so anyone signed in may create there.
  const auth = requireAuth(req);
  const orgId = await deps.db.transaction((tx) => ensurePersonalWorkspace(tx, auth.user.id));
  return { auth, orgId };
}

export async function meetingRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  /** Is this one of the caller's meetings: organizer or co-host (while an active member of its org), or a linked invitee? */
  async function isMine(auth: AuthContext, m: MeetingRow): Promise<boolean> {
    const member = await db.query.orgMembers.findFirst({
      where: and(eq(orgMembers.orgId, m.orgId), eq(orgMembers.userId, auth.user.id), eq(orgMembers.status, 'active')),
      columns: { id: true },
    });
    if (member && m.ownerUserId === auth.user.id) return true;
    if (member && (await db.query.meetingHosts.findFirst({ where: and(eq(meetingHosts.meetingId, m.id), eq(meetingHosts.userId, auth.user.id)), columns: { userId: true } })))
      return true;
    return !!(await db.query.meetingInvitees.findFirst({ where: and(eq(meetingInvitees.meetingId, m.id), eq(meetingInvitees.userId, auth.user.id)), columns: { id: true } }));
  }

  /**
   * One meeting by id, for anyone it belongs to: its organizer and co-hosts, its linked invitees, and
   * (with that company active) people who manage all its meetings. Anyone else gets a 404.
   */
  async function load(req: FastifyRequest<{ Params: { id: string } }>) {
    const auth = requireAuth(req);
    if (!/^[0-9a-f-]{36}$/.test(req.params.id)) throw notFound('That meeting');
    const m = await db.query.meetings.findFirst({ where: eq(meetings.id, req.params.id) });
    if (!m) throw notFound('That meeting');
    const manager = auth.orgId === m.orgId && auth.permissions.includes('meetings.manage_all');
    if (!manager && !(await isMine(auth, m))) throw notFound('That meeting');
    const [dto] = await toDtos(db, auth, [m]);
    return { auth, m, dto: dto! };
  }

  /**
   * Ids of "my meetings": organized or co-hosted in an org I'm an active member of (a deactivated
   * person loses their company meetings), or linked invitations in any org. A UNION of three index
   * ranges (meetings_owner_start_idx, meeting_hosts_user_idx, meeting_invitees_user_idx).
   */
  function myMeetingIds(userId: string) {
    const activeIn = (orgId: typeof meetings.orgId) =>
      sql`exists (select 1 from ${orgMembers} where ${orgMembers.orgId} = ${orgId} and ${orgMembers.userId} = ${userId} and ${orgMembers.status} = 'active')`;
    return union(
      db
        .select({ id: meetings.id })
        .from(meetings)
        .where(and(eq(meetings.ownerUserId, userId), activeIn(meetings.orgId))),
      db
        .select({ id: meetingHosts.meetingId })
        .from(meetingHosts)
        .innerJoin(meetings, eq(meetings.id, meetingHosts.meetingId))
        .where(and(eq(meetingHosts.userId, userId), activeIn(meetings.orgId))),
      db.select({ id: meetingInvitees.meetingId }).from(meetingInvitees).where(eq(meetingInvitees.userId, userId)),
    );
  }

  app.get<{ Querystring: Record<string, string> }>('/meetings', async (req) => {
    const auth = requireAuth(req);
    const query = parse(listMeetingsQuery, req.query);
    const { scope, cursor: rawCursor, limit } = query;
    const view = query.view ?? (query.all === 'true' ? 'company' : 'mine');
    // The whole company: per active company, for people who manage all of its meetings.
    const company = view === 'company' ? requireOrg(req, 'meetings.manage_all') : null;
    // Offset cursor: start times can be empty (instant meetings), so there's no clean keyset here.
    const offset = decodeCursor(rawCursor, offsetCursor)?.o ?? 0;
    const notOver = sql`(${meetings.status} = 'live' or ${meetings.startAt} is null or ${meetings.startAt} + make_interval(mins => ${meetings.durationMin}) >= now())`;
    const when = scope === 'upcoming' ? and(ne(meetings.status, 'cancelled'), notOver) : scope === 'past' ? sql`(not ${notOver} or ${meetings.status} = 'cancelled')` : undefined;
    const which = company ? eq(meetings.orgId, company.orgId) : inArray(meetings.id, myMeetingIds(auth.user.id));
    // The personal room has its own card: in a list it would sit in "upcoming" for ever (it has no start time).
    const rows = await db
      .select()
      .from(meetings)
      .where(and(which, ne(meetings.type, 'personal_room'), when))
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
    requireAuth(req); // then the company permission, or the personal workspace (creationContext)
    const body = parse(createMeetingSchema, req.body);
    if (body.type === 'personal_room') throw new ApiError('invalid-request', 'Your personal room is made for you: open it with GET /me/personal-room.');
    const { auth, orgId } = await creationContext(deps, req, body.inPersonalWorkspace);
    // A retried request with the same Idempotency-Key gets the meeting the first one made, not a second meeting.
    const replay = async (id: string) => {
      const prev = await db.query.meetings.findFirst({ where: and(eq(meetings.id, id), eq(meetings.orgId, orgId)) });
      if (!prev) throw notFound('That meeting');
      return (await toDtos(db, auth, [prev]))[0]!;
    };
    const dto = await idempotent(
      deps.valkey,
      idempotencyKey(req, 'meeting', auth.user.id),
      async () => {
        const cohosts = await resolveCohosts(db, orgId, body.cohosts, auth.user.id);
        const invitees = normalizeInvitees(body.invitees ?? [], [auth.user.email, ...cohosts.map((c) => c.email)]);
        let inviteeChange = { added: 0, removed: 0, linked: 0 };
        const m = await db.transaction(async (tx) => {
          const row = await insertWithCode(tx, {
            orgId,
            type: body.type,
            title: body.title,
            description: body.description ?? null,
            ownerUserId: auth.user.id,
            createdByUserId: auth.user.id,
            // No start time on a scheduled meeting: a meeting for later, a link to use whenever.
            startAt: body.type === 'instant' ? new Date() : body.startAt ? new Date(body.startAt) : null,
            durationMin: body.durationMin,
            timezone: body.timezone ?? auth.user.timezone,
            passcodeEncrypted: body.passcode ? encrypt(body.passcode) : null,
            settings: body.settings ?? {},
          });
          if (!row) throw new ApiError('internal-error', 'Could not create a meeting code.');
          if (cohosts.length) await tx.insert(meetingHosts).values(cohosts.map((c) => ({ meetingId: row.id, userId: c.userId })));
          if (invitees.length) inviteeChange = await saveInvitees(tx, row, invitees, auth.user.id);
          return row;
        });
        await publish(deps, m);
        await audit(db, req, {
          orgId,
          actorUserId: auth.user.id,
          action: 'meeting.created',
          targetType: 'meeting',
          targetId: m.id,
          metadata: { type: m.type, code: m.code },
        });
        if (inviteeChange.added) await auditInvitees(req, auth, m, inviteeChange);
        return { id: m.id, value: (await toDtos(db, auth, [m]))[0]! };
      },
      replay,
    );
    return reply.code(201).send(dto);
  });

  /** Counts and nothing else: outside emails never go into the audit log. */
  const auditInvitees = (req: FastifyRequest, auth: AuthContext, m: MeetingRow, change: { added: number; removed: number; linked: number }) =>
    audit(db, req, { orgId: m.orgId, actorUserId: auth.user.id, action: 'meeting.invitees_changed', targetType: 'meeting', targetId: m.id, metadata: change });

  app.get<{ Params: { id: string } }>('/meetings/:id', async (req) => (await load(req)).dto);

  app.patch<{ Params: { id: string } }>('/meetings/:id', async (req) => {
    const { auth, m, dto } = await load(req);
    if (!dto.canManage) throw forbidden('Only the organizer, co-hosts and admins can change this meeting.');
    if (m.status === 'cancelled') throw new ApiError('meeting-cancelled', 'This meeting was cancelled.');
    let body: UpdateMeetingRequest = parse(updateMeetingSchema, req.body);
    if (m.type === 'personal_room') {
      // A personal room has no time and no co-hosts, and "company only" would mean only its owner.
      if (body.settings?.whoCanJoin === 'company') throw new ApiError('invalid-request', 'A personal room is for anyone or signed-in people, not one company.');
      body = { title: body.title, description: body.description, passcode: body.passcode, settings: body.settings, updatedAt: body.updatedAt };
    }
    const cohosts = body.cohosts ? await resolveCohosts(db, m.orgId, body.cohosts, m.ownerUserId) : null;
    let inviteeChange = { added: 0, removed: 0, linked: 0 };
    const nextInvitees = body.invitees;
    const updated = await saveMeetingChanges(db, m, body, cohosts, async (tx) => {
      if (!nextInvitees) return;
      // The organizer and co-hosts (the new list, or the stored one) never appear as invitees.
      const hostEmails = cohosts ? cohosts.map((c) => c.email) : dto.cohosts.map((c) => c.email);
      const owner = await tx.select({ email: users.email }).from(users).where(eq(users.id, m.ownerUserId));
      inviteeChange = await saveInvitees(tx, m, normalizeInvitees(nextInvitees, [...owner.map((o) => o.email), ...hostEmails]), auth.user.id);
    });
    await publish(deps, updated);
    await audit(db, req, { orgId: m.orgId, actorUserId: auth.user.id, action: 'meeting.updated', targetType: 'meeting', targetId: m.id, metadata: editMetadata(body) });
    if (inviteeChange.added || inviteeChange.removed) await auditInvitees(req, auth, m, inviteeChange);
    return (await toDtos(db, auth, [updated]))[0];
  });

  /** Cancel: the link stops working (the DMeet server refuses it, even with a ticket). */
  app.delete<{ Params: { id: string } }>('/meetings/:id', async (req, reply) => {
    const { auth, m, dto } = await load(req);
    if (!dto.canManage) throw forbidden('Only the organizer, co-hosts and admins can cancel this meeting.');
    if (m.type === 'personal_room') throw new ApiError('invalid-request', 'A personal room can’t be deleted. Regenerate its link instead.');
    const [updated] = await db.update(meetings).set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() }).where(eq(meetings.id, m.id)).returning();
    await publish(deps, updated!);
    await audit(db, req, { orgId: m.orgId, actorUserId: auth.user.id, action: 'meeting.cancelled', targetType: 'meeting', targetId: m.id });
    return reply.code(204).send();
  });

  // ---------------------------------------------------------------- joining (public, sign-in optional)

  async function byCode(code: string) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) throw notFound('That meeting');
    const rows = await db
      .select({ m: meetings, orgName: organizations.name, ownerName: users.displayName })
      .from(meetings)
      .innerJoin(organizations, eq(organizations.id, meetings.orgId))
      .innerJoin(users, eq(users.id, meetings.ownerUserId))
      .where(eq(meetings.code, code));
    if (!rows[0]) throw notFound('That meeting');
    return rows[0];
  }

  /** Who the caller is to this meeting. The invitee lookup runs only for people who aren't host or co-host. */
  async function relation(auth: AuthContext | null, m: MeetingRow): Promise<MeetingRelationFacts> {
    if (!auth) return NO_RELATION;
    const member = !!(await db.query.orgMembers.findFirst({
      where: and(eq(orgMembers.orgId, m.orgId), eq(orgMembers.userId, auth.user.id), eq(orgMembers.status, 'active')),
      columns: { id: true },
    }));
    const host = member && m.ownerUserId === auth.user.id;
    const cohost =
      member &&
      !host &&
      !!(await db.query.meetingHosts.findFirst({ where: and(eq(meetingHosts.meetingId, m.id), eq(meetingHosts.userId, auth.user.id)), columns: { userId: true } }));
    const invited =
      !host &&
      !cohost &&
      !!(await db.query.meetingInvitees.findFirst({ where: and(eq(meetingInvitees.meetingId, m.id), eq(meetingInvitees.userId, auth.user.id)), columns: { id: true } }));
    return { member, host, cohost, invited };
  }

  /** What the pre-join page shows. 404 for a code DMeet never made (or a replaced personal-room link). */
  app.get<{ Params: { code: string } }>('/meetings/by-code/:code', async (req) => {
    const { m, orgName, ownerName } = await byCode(req.params.code);
    const settings = await effectiveSettings(db, m);
    const rel = await relation(req.auth, m);
    const life = meetingLife(m);
    return {
      code: m.code,
      type: m.type as MeetingPreviewDto['type'],
      title: m.title,
      orgName,
      ownerName,
      status: life === 'ended' ? 'ended' : (m.status as MeetingPreviewDto['status']),
      startAt: m.startAt?.toISOString() ?? null,
      signInRequired: settings.whoCanJoin !== 'anyone',
      companyOnly: settings.whoCanJoin === 'company',
      passcodeRequired: joinDecision({ signedIn: !!req.auth, rel, settings, hasPasscode: !!m.passcodeEncrypted }).passcodeRequired,
      isHost: rel.host || rel.cohost,
    } satisfies MeetingPreviewDto;
  });

  // Every join from the DMeet apps asks for a ticket, so the limit is per person (an office behind one
  // address isn't blocked), and for people not signed in per address and meeting.
  const ticketLimit = {
    hook: 'preHandler' as const,
    timeWindow: '1 minute',
    max: (req: FastifyRequest) => (req.auth ? 60 : 120),
    keyGenerator: (req: FastifyRequest) => (req.auth ? `user:${req.auth.user.id}` : `ip:${req.ip}:${(req.params as { code?: string }).code ?? ''}`),
  };

  app.post<{ Params: { code: string } }>('/meetings/by-code/:code/join-ticket', { config: { rateLimit: ticketLimit } }, async (req) => {
    const body = parse(joinTicketSchema, req.body);
    const { m } = await byCode(req.params.code);
    const life = meetingLife(m);
    if (life === 'cancelled') throw new ApiError('meeting-cancelled', 'This meeting was cancelled.');
    if (life === 'ended') throw new ApiError('meeting-ended', 'This meeting has ended.');
    const settings = await effectiveSettings(db, m);
    const auth = req.auth;
    const rel = await relation(auth, m);

    const decision = joinDecision({ signedIn: !!auth, rel, settings, hasPasscode: !!m.passcodeEncrypted });
    if (decision.refuse === 'sign-in-required') throw new ApiError('sign-in-required', 'Sign in to join this meeting.');
    if (decision.refuse === 'company-only') throw new ApiError('company-only', 'Only people in this company can join.');
    if (m.passcodeEncrypted && decision.passcodeRequired) {
      if (!body.passcode) throw new ApiError('passcode-required', 'Enter the meeting passcode.');
      if (!sameSecret(body.passcode, decrypt(m.passcodeEncrypted))) throw new ApiError('passcode-wrong', 'That passcode is not right.');
    }
    const name = auth ? auth.user.displayName : body.displayName;
    if (!name) throw new ApiError('invalid-request', 'Enter your name.');

    const { role, bypassLobby } = decision;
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
    // Keep the DMeet server's copy of the policy fresh (Valkey may have lost it since the meeting was made).
    await deps.valkey.publishPolicy(m.code, toMeetingPolicy(m, settings));
    return { ticket, role, displayName: claims.name, title: m.title, settings } satisfies JoinTicketResponse;
  });
}
