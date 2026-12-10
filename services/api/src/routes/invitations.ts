import { and, desc, eq, gt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { acceptInvitationSchema, inviteSchema, type AuthResponse, type InvitationDto, type InvitationPreviewDto } from '@dmeet/contracts';
import { authSessions, orgInvitations, orgMembers, orgRoles, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { requireAuth, signAccessToken, type OrgAuth } from '../lib/auth.js';
import { roleOrEmployee, roleRef } from '../lib/company.js';
import { sha256 } from '../lib/crypto.js';
import { ALREADY_A_MEMBER, INVITATION_NOT_FOUND } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { createInvitation, invitationDto, joinWithInvitation, queueInvitationEmail, type InvitationRow } from '../lib/invitations.js';
import { meResponse } from '../lib/me.js';
import { activeCompany, perUserLimit, type OrgParams } from '../lib/org-scope.js';
import type { DbOrTx } from '../lib/personal-workspace.js';
import { invitationStatus, registrationDecision } from '../lib/registration.js';
import { assertCanGrant } from './members.js';

type IdParams = { Params: { orgId: string; id: string } };
const isUuid = (v: string) => /^[0-9a-f-]{36}$/.test(v);
/** Lapsed invitations stay on the pending list this long, so admins see what to resend. */
const RECENTLY_EXPIRED_MS = 7 * 86_400_000;
const inviteLimit = perUserLimit(60, '1 minute');

/** Refuses an email that is already an active member of the company. */
async function assertNotMember(tx: DbOrTx, orgId: string, email: string) {
  const [existing] = await tx
    .select({ status: orgMembers.status })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, orgId), eq(users.email, email)));
  if (existing?.status === 'active') throw new ApiError(ALREADY_A_MEMBER, { params: { email } });
}

/** Member invitations of the active company (send, list, resend, revoke) and the invitation link itself (preview, accept). */
export async function invitationRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  const orgName = async (orgId: string) => (await db.query.organizations.findFirst({ where: eq(organizations.id, orgId), columns: { name: true } }))?.name ?? '';
  const sent = async (req: Parameters<typeof audit>[1], auth: OrgAuth, row: InvitationRow, link: string, roleName: string) =>
    queueInvitationEmail(deps.valkey, req, {
      to: row.email,
      template: 'invitation',
      params: { link, orgName: await orgName(auth.orgId), inviterName: auth.user.displayName, role: roleName },
    });

  // ---------------------------------------------------------------- the admin side (members.manage)

  /** Invite by email with a role. Replaces a pending invitation for the same email; the link works for 48 hours. */
  app.post<OrgParams>('/orgs/:orgId/invitations', { config: inviteLimit }, async (req, reply) => {
    const auth = activeCompany(req, 'members.manage');
    const body = parse(inviteSchema, req.body);
    const role = await roleOrEmployee(db, auth.orgId, body.roleId);
    assertCanGrant(auth, { userId: null, isOwner: false }, null, role);
    await assertNotMember(db, auth.orgId, body.email);
    const { row, link } = await db.transaction((tx) => createInvitation(tx, { orgId: auth.orgId, email: body.email, role, grantsOwner: false, invitedByMemberId: auth.member.id }));
    await sent(req, auth, row, link, role.name);
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'member.invited',
      targetType: 'invitation',
      targetId: row.id,
      metadata: { email: body.email, roleId: role.id },
    });
    return reply.code(201).send({ ...invitationDto(row, role, auth.user.displayName), link } satisfies InvitationDto);
  });

  /** Pending invitations, newest first, including ones that expired in the last 7 days (to resend). */
  app.get<OrgParams>('/orgs/:orgId/invitations', async (req) => {
    const auth = activeCompany(req, 'members.manage');
    const rows = await db
      .select({ i: orgInvitations, r: orgRoles, inviter: users.displayName })
      .from(orgInvitations)
      .leftJoin(orgRoles, eq(orgRoles.id, orgInvitations.roleId))
      .leftJoin(orgMembers, eq(orgMembers.id, orgInvitations.invitedByMemberId))
      .leftJoin(users, eq(users.id, orgMembers.userId))
      .where(
        and(
          eq(orgInvitations.orgId, auth.orgId),
          eq(orgInvitations.status, 'pending'),
          eq(orgInvitations.grantsOwner, false),
          gt(orgInvitations.expiresAt, new Date(Date.now() - RECENTLY_EXPIRED_MS)),
        ),
      )
      .orderBy(desc(orgInvitations.createdAt));
    return rows.map(({ i, r, inviter }) => invitationDto(i, r, inviter));
  });

  /** A new link for a pending (or lapsed) invitation: a fresh 48 hours, and the old link stops working. */
  app.post<IdParams>('/orgs/:orgId/invitations/:id/resend', { config: inviteLimit }, async (req, reply) => {
    const auth = activeCompany(req, 'members.manage');
    if (!isUuid(req.params.id)) throw new ApiError(INVITATION_NOT_FOUND);
    const result = await db.transaction(async (tx) => {
      const [old] = await tx
        .select()
        .from(orgInvitations)
        .where(and(eq(orgInvitations.id, req.params.id), eq(orgInvitations.orgId, auth.orgId), eq(orgInvitations.grantsOwner, false), eq(orgInvitations.status, 'pending')))
        .for('update');
      if (!old) throw new ApiError(INVITATION_NOT_FOUND);
      const role = await roleOrEmployee(tx, auth.orgId, old.roleId);
      assertCanGrant(auth, { userId: null, isOwner: false }, null, role);
      await assertNotMember(tx, auth.orgId, old.email);
      const created = await createInvitation(tx, { orgId: auth.orgId, email: old.email, role, grantsOwner: false, invitedByMemberId: auth.member.id });
      return { ...created, old, role };
    });
    await sent(req, auth, result.row, result.link, result.role.name);
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'invitation.resent',
      targetType: 'invitation',
      targetId: result.row.id,
      metadata: { email: result.row.email, previousId: result.old.id },
    });
    return reply.code(201).send({ ...invitationDto(result.row, result.role, auth.user.displayName), link: result.link } satisfies InvitationDto);
  });

  app.delete<IdParams>('/orgs/:orgId/invitations/:id', async (req, reply) => {
    const auth = activeCompany(req, 'members.manage');
    if (!isUuid(req.params.id)) throw new ApiError(INVITATION_NOT_FOUND);
    const [row] = await db
      .update(orgInvitations)
      .set({ status: 'revoked' })
      .where(and(eq(orgInvitations.id, req.params.id), eq(orgInvitations.orgId, auth.orgId), eq(orgInvitations.status, 'pending'), eq(orgInvitations.grantsOwner, false)))
      .returning({ id: orgInvitations.id });
    if (!row) throw new ApiError(INVITATION_NOT_FOUND);
    await audit(db, req, { orgId: auth.orgId, actorUserId: auth.user.id, action: 'invitation.revoked', targetType: 'invitation', targetId: row.id });
    return reply.code(204).send();
  });

  // ---------------------------------------------------------------- the link (preview and accept)

  /** Public: what an invitation link is for, and whether it still works (shown before signing in). */
  app.get<{ Params: { token: string } }>('/invitations/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const row = await findInvitation(req.params.token);
    return {
      orgName: row.orgName,
      email: row.i.email,
      roleRef: roleRef(row.r),
      inviterName: await inviterName(row.i),
      status: invitationStatus(row.i),
      grantsOwner: row.i.grantsOwner,
      expiresAt: row.i.expiresAt.toISOString(),
    } satisfies InvitationPreviewDto;
  });

  /** Accept while signed in (the account's email must match). Switches to that company. */
  app.post<{ Params: { token: string } }>('/invitations/:token/accept', { config: perUserLimit(10, '1 minute') }, async (req) => {
    const auth = requireAuth(req);
    const body = parse(acceptInvitationSchema, req.body);
    const { i } = await findInvitation(req.params.token);
    const decision = registrationDecision({ mode: config.registrationMode, hasToken: true, invitation: i, email: auth.user.email, companyName: body.companyName });
    if (!decision.ok) throw new ApiError(decision.error, { params: decision.params });
    const joined = await db.transaction(async (tx) => {
      const joined = await joinWithInvitation(tx, i, auth.user.id, { companyName: body.companyName });
      await tx.update(authSessions).set({ activeOrgId: i.orgId }).where(eq(authSessions.id, auth.sessionId));
      await tx.update(users).set({ lastActiveOrgId: i.orgId }).where(eq(users.id, auth.user.id));
      return joined;
    });
    await audit(db, req, { orgId: i.orgId, actorUserId: auth.user.id, action: 'invitation.accepted', targetType: 'invitation', targetId: i.id });
    if (joined.ownerClaimed)
      await audit(db, req, {
        orgId: i.orgId,
        actorUserId: auth.user.id,
        action: 'org.owner_claimed',
        targetType: 'org',
        targetId: i.orgId,
        metadata: { nameChanged: joined.nameChanged },
      });
    const token = await signAccessToken(auth.user.id, auth.sessionId, i.orgId);
    return { ...token, me: await meResponse(db, auth.user, i.orgId) } satisfies AuthResponse;
  });

  async function findInvitation(token: string) {
    const rows = await db
      .select({ i: orgInvitations, r: orgRoles, orgName: organizations.name })
      .from(orgInvitations)
      .innerJoin(organizations, eq(organizations.id, orgInvitations.orgId))
      .leftJoin(orgRoles, eq(orgRoles.id, orgInvitations.roleId))
      .where(eq(orgInvitations.tokenHash, sha256(token)));
    if (!rows[0]) throw new ApiError(INVITATION_NOT_FOUND);
    return rows[0];
  }

  /** A member of the company sent it, or (a Super admin invitation) DMeet staff. */
  async function inviterName(i: InvitationRow): Promise<string | null> {
    if (i.invitedByMemberId) {
      const [m] = await db.select({ name: users.displayName }).from(orgMembers).innerJoin(users, eq(users.id, orgMembers.userId)).where(eq(orgMembers.id, i.invitedByMemberId));
      if (m) return m.name;
    }
    if (i.invitedByUserId) {
      const [u] = await db.select({ name: users.displayName }).from(users).where(eq(users.id, i.invitedByUserId));
      if (u) return u.name;
    }
    return null;
  }
}
