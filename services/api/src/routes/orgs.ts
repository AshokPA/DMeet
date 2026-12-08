import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  canAssignRole,
  createOrgSchema,
  inviteSchema,
  updateMemberSchema,
  updateOrgSchema,
  pageQuery,
  type AuditEntryDto,
  type InvitationDto,
  type InvitationPreviewDto,
  type MemberDto,
  type OrgDto,
  type OrgRole,
  type Permission,
} from '@dmeet/contracts';
import { auditLogs, authSessions, meetings, orgInvitations, orgMembers, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { cursorText, decodeCursor, keysetCursor, olderThan, toPage } from '../lib/page.js';
import { requireAuth, requireOrg, signAccessToken } from '../lib/auth.js';
import { randomToken, sha256, slugify } from '../lib/crypto.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { meResponse } from '../lib/me.js';
import { republishOrgMeetings } from './meetings.js';

type OrgParams = { Params: { orgId: string } };

/** Company routes act on the active company (switch first with POST /session/org). */
function activeOrg(req: FastifyRequest<OrgParams>, permission?: Permission) {
  const auth = requireOrg(req, permission);
  if (req.params.orgId !== auth.orgId) throw forbidden('Switch to that company first.');
  return auth;
}

function orgDto(org: typeof organizations.$inferSelect, memberCount: number): OrgDto {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    type: org.type as OrgDto['type'],
    meetingDefaults: (org.settings.meetingDefaults ?? {}) as OrgDto['meetingDefaults'],
    createdAt: org.createdAt.toISOString(),
    memberCount,
  };
}

export async function orgRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  const memberCount = async (orgId: string) =>
    (
      await db
        .select({ n: count() })
        .from(orgMembers)
        .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.status, 'active')))
    )[0]?.n ?? 0;

  /** Create a company; you become its owner and it becomes your active company. */
  app.post('/orgs', async (req, reply) => {
    const auth = requireAuth(req);
    const { name } = parse(createOrgSchema, req.body);
    const org = await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(organizations)
        .values({ type: 'company', name, slug: slugify(name), createdByUserId: auth.user.id })
        .returning();
      await tx.insert(orgMembers).values({ orgId: org!.id, userId: auth.user.id, role: 'owner', source: 'signup' });
      await tx.update(authSessions).set({ activeOrgId: org!.id }).where(eq(authSessions.id, auth.sessionId));
      await tx.update(users).set({ lastActiveOrgId: org!.id }).where(eq(users.id, auth.user.id));
      return org!;
    });
    await audit(db, req, { orgId: org.id, actorUserId: auth.user.id, action: 'org.created', targetType: 'org', targetId: org.id });
    const token = await signAccessToken(auth.user.id, auth.sessionId, org.id);
    return reply.code(201).send({ org: orgDto(org, 1), auth: { ...token, me: await meResponse(db, auth.user, org.id) } });
  });

  app.get<OrgParams>('/orgs/:orgId', async (req) => {
    const auth = activeOrg(req);
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, auth.orgId) });
    if (!org) throw notFound('That company');
    return orgDto(org, await memberCount(org.id));
  });

  app.patch<OrgParams>('/orgs/:orgId', async (req) => {
    const auth = activeOrg(req, 'org.settings');
    const body = parse(updateOrgSchema, req.body);
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, auth.orgId) });
    if (!org) throw notFound('That company');
    const settings = body.meetingDefaults ? { ...org.settings, meetingDefaults: body.meetingDefaults } : org.settings;
    const [updated] = await db
      .update(organizations)
      .set({ name: body.name ?? org.name, settings, updatedAt: new Date() })
      .where(eq(organizations.id, org.id))
      .returning();
    await audit(db, req, { orgId: org.id, actorUserId: auth.user.id, action: 'org.updated', targetType: 'org', targetId: org.id, metadata: body });
    if (body.meetingDefaults) await republishOrgMeetings(deps, org.id);
    return orgDto(updated!, await memberCount(org.id));
  });

  // ---------------------------------------------------------------- members

  app.get<OrgParams>('/orgs/:orgId/members', async (req) => {
    const auth = activeOrg(req, 'members.view');
    const rows = await db
      .select({ m: orgMembers, u: users })
      .from(orgMembers)
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .where(eq(orgMembers.orgId, auth.orgId))
      .orderBy(asc(users.displayName));
    return rows.map(({ m, u }): MemberDto => memberDto(m, u));
  });

  app.patch<{ Params: { orgId: string; memberId: string } }>('/orgs/:orgId/members/:memberId', async (req) => {
    const auth = activeOrg(req, 'members.manage');
    const body = parse(updateMemberSchema, req.body);
    const target = await db.query.orgMembers.findFirst({ where: and(eq(orgMembers.id, req.params.memberId), eq(orgMembers.orgId, auth.orgId)) });
    if (!target) throw notFound('That person');
    if (target.userId === auth.user.id && (body.role || body.status)) throw forbidden('You cannot change your own role or status.');
    if (body.role && !canAssignRole(auth.role, target.role as OrgRole, body.role)) throw forbidden('Only an owner can give or take away the owner role.');
    if (body.status && target.role === 'owner' && auth.role !== 'owner') throw forbidden('Only an owner can deactivate an owner.');
    if (target.role === 'owner' && ((body.role && body.role !== 'owner') || body.status === 'deactivated')) {
      const owners = await db
        .select({ n: count() })
        .from(orgMembers)
        .where(and(eq(orgMembers.orgId, auth.orgId), eq(orgMembers.role, 'owner'), eq(orgMembers.status, 'active'), ne(orgMembers.id, target.id)));
      if (!owners[0]?.n) throw forbidden('A company needs at least one owner.');
    }

    const [updated] = await db
      .update(orgMembers)
      .set({
        ...(body.role ? { role: body.role } : {}),
        ...(body.status ? { status: body.status, deactivatedAt: body.status === 'deactivated' ? new Date() : null } : {}),
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.department !== undefined ? { department: body.department } : {}),
        updatedAt: new Date(),
      })
      .where(eq(orgMembers.id, target.id))
      .returning();
    if (body.status === 'deactivated') {
      // Signed-out in this company at once (each request also re-checks the membership).
      await db
        .update(authSessions)
        .set({ revokedAt: new Date(), revokeReason: 'member_deactivated' })
        .where(and(eq(authSessions.userId, target.userId), eq(authSessions.activeOrgId, auth.orgId)));
    }
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: body.status === 'deactivated' ? 'member.deactivated' : body.status === 'active' ? 'member.reactivated' : body.role ? 'member.role_changed' : 'member.updated',
      targetType: 'member',
      targetId: target.id,
      metadata: body,
    });
    const user = await db.query.users.findFirst({ where: eq(users.id, updated!.userId) });
    return memberDto(updated!, user!);
  });

  // ---------------------------------------------------------------- invitations

  app.post<OrgParams>('/orgs/:orgId/invitations', async (req, reply) => {
    const auth = activeOrg(req, 'members.manage');
    const body = parse(inviteSchema, req.body);
    if (!canAssignRole(auth.role, 'member', body.role)) throw forbidden('Only an owner can invite another owner.');
    const existing = await db
      .select({ m: orgMembers })
      .from(orgMembers)
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .where(and(eq(orgMembers.orgId, auth.orgId), eq(users.email, body.email)));
    if (existing[0]?.m.status === 'active') throw new ApiError('conflict', `${body.email} is already a member.`);

    const token = randomToken();
    const invitation = await db.transaction(async (tx) => {
      await tx
        .update(orgInvitations)
        .set({ status: 'revoked' })
        .where(and(eq(orgInvitations.orgId, auth.orgId), eq(orgInvitations.email, body.email), eq(orgInvitations.status, 'pending')));
      const [row] = await tx
        .insert(orgInvitations)
        .values({
          orgId: auth.orgId,
          email: body.email,
          role: body.role,
          invitedByMemberId: auth.member.id,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + config.invitationTtlDays * 86_400_000),
        })
        .returning();
      return row!;
    });
    const link = `${config.publicWebUrl}/invite/${token}`;
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, auth.orgId) });
    await deps.valkey.emailQueue
      .add('invitation', { to: body.email, template: 'invitation', params: { link, orgName: org?.name ?? '', inviterName: auth.user.displayName, role: body.role } })
      .catch((err: Error) => req.log.warn({ err: err.message }, 'could not queue the invitation email'));
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'member.invited',
      targetType: 'invitation',
      targetId: invitation.id,
      metadata: { email: body.email, role: body.role },
    });
    return reply.code(201).send({ ...invitationDto(invitation, auth.user.displayName), link } satisfies InvitationDto);
  });

  app.get<OrgParams>('/orgs/:orgId/invitations', async (req) => {
    const auth = activeOrg(req, 'members.manage');
    const rows = await db
      .select({ i: orgInvitations, inviter: users.displayName })
      .from(orgInvitations)
      .leftJoin(orgMembers, eq(orgMembers.id, orgInvitations.invitedByMemberId))
      .leftJoin(users, eq(users.id, orgMembers.userId))
      .where(and(eq(orgInvitations.orgId, auth.orgId), eq(orgInvitations.status, 'pending')))
      .orderBy(desc(orgInvitations.createdAt));
    return rows.map(({ i, inviter }) => invitationDto(i, inviter));
  });

  app.delete<{ Params: { orgId: string; id: string } }>('/orgs/:orgId/invitations/:id', async (req, reply) => {
    const auth = activeOrg(req, 'members.manage');
    const [row] = await db
      .update(orgInvitations)
      .set({ status: 'revoked' })
      .where(and(eq(orgInvitations.id, req.params.id), eq(orgInvitations.orgId, auth.orgId), eq(orgInvitations.status, 'pending')))
      .returning({ id: orgInvitations.id });
    if (!row) throw notFound('That invitation');
    await audit(db, req, { orgId: auth.orgId, actorUserId: auth.user.id, action: 'invitation.revoked', targetType: 'invitation', targetId: row.id });
    return reply.code(204).send();
  });

  /** Public: what an invitation link is for (shown before signing in). */
  app.get<{ Params: { token: string } }>('/invitations/:token', async (req) => {
    const row = await findInvitation(req.params.token);
    const inviter = row.i.invitedByMemberId
      ? await db.select({ name: users.displayName }).from(orgMembers).innerJoin(users, eq(users.id, orgMembers.userId)).where(eq(orgMembers.id, row.i.invitedByMemberId))
      : [];
    return {
      orgName: row.orgName,
      email: row.i.email,
      role: row.i.role as OrgRole,
      inviterName: inviter[0]?.name ?? null,
      status: invitationStatus(row.i),
    } satisfies InvitationPreviewDto;
  });

  /** Accept while signed in (the account's email must match). Switches to that company. */
  app.post<{ Params: { token: string } }>('/invitations/:token/accept', async (req) => {
    const auth = requireAuth(req);
    const { i } = await findInvitation(req.params.token);
    if (invitationStatus(i) !== 'pending') throw new ApiError('not-found', 'This invitation is no longer valid.');
    if (i.email.toLowerCase() !== auth.user.email.toLowerCase()) throw forbidden(`This invitation is for ${i.email}. Sign in with that email.`);
    await db.transaction(async (tx) => {
      const existing = await tx.query.orgMembers.findFirst({ where: and(eq(orgMembers.orgId, i.orgId), eq(orgMembers.userId, auth.user.id)) });
      if (existing) {
        await tx.update(orgMembers).set({ role: i.role, status: 'active', deactivatedAt: null, updatedAt: new Date() }).where(eq(orgMembers.id, existing.id));
      } else {
        await tx.insert(orgMembers).values({ orgId: i.orgId, userId: auth.user.id, role: i.role, source: 'invite', invitedByMemberId: i.invitedByMemberId });
      }
      await tx.update(orgInvitations).set({ status: 'accepted', acceptedAt: new Date(), acceptedByUserId: auth.user.id }).where(eq(orgInvitations.id, i.id));
      await tx.update(authSessions).set({ activeOrgId: i.orgId }).where(eq(authSessions.id, auth.sessionId));
      await tx.update(users).set({ lastActiveOrgId: i.orgId }).where(eq(users.id, auth.user.id));
    });
    await audit(db, req, { orgId: i.orgId, actorUserId: auth.user.id, action: 'invitation.accepted', targetType: 'invitation', targetId: i.id });
    const token = await signAccessToken(auth.user.id, auth.sessionId, i.orgId);
    return { ...token, me: await meResponse(db, auth.user, i.orgId) };
  });

  async function findInvitation(token: string) {
    const rows = await db
      .select({ i: orgInvitations, orgName: organizations.name })
      .from(orgInvitations)
      .innerJoin(organizations, eq(organizations.id, orgInvitations.orgId))
      .where(eq(orgInvitations.tokenHash, sha256(token)));
    if (!rows[0]) throw notFound('That invitation');
    return rows[0];
  }

  // ---------------------------------------------------------------- audit log

  app.get<OrgParams & { Querystring: Record<string, string> }>('/orgs/:orgId/audit-log', async (req) => {
    const auth = activeOrg(req, 'audit.view');
    const { cursor: raw, limit } = parse(pageQuery, req.query);
    const cursor = decodeCursor(raw, keysetCursor);
    const rows = await db
      .select({ a: auditLogs, actorName: users.displayName, t: cursorText(auditLogs.createdAt) })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(and(eq(auditLogs.orgId, auth.orgId), olderThan(auditLogs.createdAt, auditLogs.id, cursor)))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit + 1);
    return toPage(
      rows,
      limit,
      (shown) =>
        shown.map(({ a, actorName }): AuditEntryDto => ({
          id: a.id,
          at: a.createdAt.toISOString(),
          actorName,
          action: a.action,
          targetType: a.targetType,
          targetId: a.targetId,
          metadata: a.metadata,
        })),
      (r) => ({ t: r.t, id: r.a.id }),
    );
  });

  // ---------------------------------------------------------------- platform (DMeet staff)

  app.get<{ Querystring: Record<string, string> }>('/platform/orgs', async (req) => {
    const auth = requireAuth(req);
    if (!auth.permissions.includes('platform.view')) throw forbidden();
    const { cursor: raw, limit } = parse(pageQuery, req.query);
    const cursor = decodeCursor(raw, keysetCursor);
    const rows = await db
      .select({ o: organizations, t: cursorText(organizations.createdAt) })
      .from(organizations)
      .where(olderThan(organizations.createdAt, organizations.id, cursor))
      .orderBy(desc(organizations.createdAt), desc(organizations.id))
      .limit(limit + 1);
    return toPage(
      rows,
      limit,
      (shown) => platformOrgs(shown.map((r) => r.o)),
      (r) => ({ t: r.t, id: r.o.id }),
    );
  });

  async function platformOrgs(orgs: (typeof organizations.$inferSelect)[]) {
    const ids = orgs.map((o) => o.id);
    const members = ids.length
      ? await db
          .select({ orgId: orgMembers.orgId, n: count() })
          .from(orgMembers)
          .where(and(inArray(orgMembers.orgId, ids), eq(orgMembers.status, 'active')))
          .groupBy(orgMembers.orgId)
      : [];
    const meetingCounts = ids.length ? await db.select({ orgId: meetings.orgId, n: count() }).from(meetings).where(inArray(meetings.orgId, ids)).groupBy(meetings.orgId) : [];
    return orgs.map((o) => ({
      id: o.id,
      name: o.name,
      type: o.type,
      memberCount: members.find((m) => m.orgId === o.id)?.n ?? 0,
      meetingCount: meetingCounts.find((m) => m.orgId === o.id)?.n ?? 0,
      createdAt: o.createdAt.toISOString(),
    }));
  }
}

function memberDto(m: typeof orgMembers.$inferSelect, u: typeof users.$inferSelect): MemberDto {
  return {
    id: m.id,
    userId: u.id,
    email: u.email,
    displayName: u.displayName,
    role: m.role as OrgRole,
    status: m.status as MemberDto['status'],
    title: m.title,
    department: m.department,
    joinedAt: m.joinedAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  };
}

function invitationStatus(i: typeof orgInvitations.$inferSelect): InvitationDto['status'] {
  if (i.status === 'pending' && i.expiresAt < new Date()) return 'expired';
  return i.status as InvitationDto['status'];
}

function invitationDto(i: typeof orgInvitations.$inferSelect, inviter: string | null): InvitationDto {
  return {
    id: i.id,
    email: i.email,
    role: i.role as OrgRole,
    status: invitationStatus(i),
    invitedByName: inviter,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  };
}
