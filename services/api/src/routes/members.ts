import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { canGrantRole, legacyRole, listMembersQuery, rolePermissions, transferOwnerSchema, updateMemberSchema, type AuthResponse, type MemberDto } from '@dmeet/contracts';
import { authAccounts, authSessions, orgMembers, orgRoles, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { signAccessToken, type OrgAuth } from '../lib/auth.js';
import { roleOrEmployee, roleRef, type RoleRow } from '../lib/company.js';
import { verifyPassword } from '../lib/crypto.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { meResponse } from '../lib/me.js';
import { activeCompany, perUserLimit, type OrgParams } from '../lib/org-scope.js';
import { decodeCursor, toPage } from '../lib/page.js';
import type { DbOrTx } from '../lib/personal-workspace.js';

type MemberParams = { Params: { orgId: string; memberId: string } };
const nameCursor = z.object({ n: z.string().max(200), id: z.string().uuid() });
/** Same version as loaded? (millisecond precision, all an ISO string carries) */
const sameMemberVersion = (updatedAt: string) => sql`date_trunc('milliseconds', ${orgMembers.updatedAt}) = ${updatedAt}::timestamptz`;
/** `q` as a LIKE prefix, with its wildcards taken literally. */
const prefix = (q: string) => `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function memberDto(m: typeof orgMembers.$inferSelect, u: typeof users.$inferSelect, role: RoleRow | null, ownerUserId: string | null): MemberDto {
  const isOwner = ownerUserId === u.id;
  return {
    id: m.id,
    userId: u.id,
    email: u.email,
    displayName: u.displayName,
    role: legacyRole(isOwner, role?.key ?? null),
    roleRef: roleRef(role),
    isOwner,
    emailVerified: !!u.emailVerifiedAt,
    status: m.status as MemberDto['status'],
    title: m.title,
    department: m.department,
    joinedAt: m.joinedAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    updatedAt: m.updatedAt.toISOString(),
  };
}

/** The company's owner seat, read inside the transaction. */
async function ownerOf(tx: DbOrTx, orgId: string): Promise<string | null> {
  const [org] = await tx.select({ ownerUserId: organizations.ownerUserId }).from(organizations).where(eq(organizations.id, orgId));
  return org?.ownerUserId ?? null;
}

/** The escalation rule for giving `next` to someone who now holds `current` (or nothing, for a newcomer). */
export function assertCanGrant(auth: OrgAuth, target: { userId: string | null; isOwner: boolean }, current: RoleRow | null, next: RoleRow) {
  const ok = canGrantRole({
    actorIsOwner: auth.isOwner,
    actorPermissions: auth.permissions,
    targetIsOwner: target.isOwner,
    targetIsSelf: target.userId === auth.user.id,
    currentRolePermissions: current ? rolePermissions(current) : [],
    newRolePermissions: rolePermissions(next),
  });
  if (!ok) throw forbidden('You can only give roles with permissions you have yourself, and never to yourself or the Super admin.');
}

/** People and the Super admin seat of the active company (invitations: routes/invitations.ts). */
export async function memberRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  // ---------------------------------------------------------------- members

  /** The directory, a page at a time, ordered by name. `q` matches the start of a name or an email. */
  app.get<OrgParams & { Querystring: Record<string, string> }>('/orgs/:orgId/members', async (req) => {
    const auth = activeCompany(req, 'members.view');
    const { cursor: raw, limit, q } = parse(listMembersQuery, req.query);
    const cursor = decodeCursor(raw, nameCursor);
    const owner = await ownerOf(db, auth.orgId);
    const rows = await db
      .select({ m: orgMembers, u: users, r: orgRoles })
      .from(orgMembers)
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .leftJoin(orgRoles, eq(orgRoles.id, orgMembers.roleId))
      .where(
        and(
          eq(orgMembers.orgId, auth.orgId),
          q ? or(ilike(users.displayName, prefix(q)), ilike(users.email, prefix(q))) : undefined,
          cursor ? sql`(${users.displayName}, ${orgMembers.id}) > (${cursor.n}, ${cursor.id}::uuid)` : undefined,
        ),
      )
      .orderBy(asc(users.displayName), asc(orgMembers.id))
      .limit(limit + 1);
    return toPage(
      rows,
      limit,
      (shown) => shown.map(({ m, u, r }) => memberDto(m, u, r, owner)),
      ({ m, u }) => ({ n: u.displayName, id: m.id }),
    );
  });

  /**
   * Change someone's role, status, title or department. Never yourself (role and status) and never the
   * Super admin; a role change follows the escalation rule. Send `updatedAt` to get `conflict` if
   * someone else changed them meanwhile.
   */
  app.patch<MemberParams>('/orgs/:orgId/members/:memberId', async (req) => {
    const auth = activeCompany(req, 'members.manage');
    const body = parse(updateMemberSchema, req.body);
    if (!/^[0-9a-f-]{36}$/.test(req.params.memberId)) throw notFound('That person');
    const result = await db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(orgMembers)
        .where(and(eq(orgMembers.id, req.params.memberId), eq(orgMembers.orgId, auth.orgId)))
        .for('update');
      if (!target) throw notFound('That person');
      if (body.updatedAt) {
        const [same] = await tx
          .select({ id: orgMembers.id })
          .from(orgMembers)
          .where(and(eq(orgMembers.id, target.id), sameMemberVersion(body.updatedAt)));
        if (!same) throw new ApiError('conflict', 'Someone else changed this person. Reload and try again.');
      }
      const isOwner = (await ownerOf(tx, auth.orgId)) === target.userId;
      const changesAccess = !!body.roleId || !!body.status;
      if (changesAccess && target.userId === auth.user.id) throw forbidden('You cannot change your own role or status.');
      if (changesAccess && isOwner) throw forbidden('Nobody can change the Super admin. They can transfer the seat first.');
      const [current] = target.roleId ? await tx.select().from(orgRoles).where(eq(orgRoles.id, target.roleId)) : [];
      const next = body.roleId ? await roleOrEmployee(tx, auth.orgId, body.roleId) : null;
      // Deactivating follows the same rule as moving: nobody acts on someone who has more than they do.
      if (changesAccess) assertCanGrant(auth, { userId: target.userId, isOwner }, current ?? null, next ?? current ?? (await roleOrEmployee(tx, auth.orgId, null)));
      const [updated] = await tx
        .update(orgMembers)
        .set({
          ...(next ? { roleId: next.id, role: legacyRole(false, next.key) } : {}),
          ...(body.status ? { status: body.status, deactivatedAt: body.status === 'deactivated' ? new Date() : null } : {}),
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.department !== undefined ? { department: body.department } : {}),
          updatedAt: new Date(),
        })
        .where(eq(orgMembers.id, target.id))
        .returning();
      if (body.status === 'deactivated') {
        // Signed-out in this company at once (each request also re-checks the membership).
        await tx
          .update(authSessions)
          .set({ revokedAt: new Date(), revokeReason: 'member_deactivated' })
          .where(and(eq(authSessions.userId, target.userId), eq(authSessions.activeOrgId, auth.orgId)));
      }
      const [user] = await tx.select().from(users).where(eq(users.id, target.userId));
      return { target, updated: updated!, user: user!, role: next ?? current ?? null, fromRoleId: target.roleId, isOwner };
    });
    const roleChanged = !!body.roleId && body.roleId !== result.fromRoleId;
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: body.status === 'deactivated' ? 'member.deactivated' : body.status === 'active' ? 'member.reactivated' : roleChanged ? 'member.role_changed' : 'member.updated',
      targetType: 'member',
      targetId: result.target.id,
      metadata: { ...body, ...(roleChanged ? { fromRoleId: result.fromRoleId, toRoleId: body.roleId } : {}) },
    });
    return memberDto(result.updated, result.user, result.role, result.isOwner ? result.user.id : null);
  });

  // ---------------------------------------------------------------- the Super admin seat

  /**
   * Give the Super admin seat to an active Admin, after re-entering your password. Only the seat
   * holder can; they stay an Admin. Exactly one of two transfers at once wins (a conditional update).
   */
  app.post<OrgParams>('/orgs/:orgId/owner/transfer', { config: perUserLimit(5, '1 minute') }, async (req) => {
    const auth = activeCompany(req);
    if (!auth.isOwner) throw forbidden('Only the Super admin can transfer the seat.');
    const body = parse(transferOwnerSchema, req.body);
    const account = await db.query.authAccounts.findFirst({ where: and(eq(authAccounts.userId, auth.user.id), eq(authAccounts.provider, 'password')) });
    if (!account?.passwordHash || !(await verifyPassword(account.passwordHash, body.password))) throw new ApiError('password-wrong', 'That password is not right.');
    const to = await db.transaction(async (tx) => {
      const [target] = await tx
        .select({ m: orgMembers, r: orgRoles })
        .from(orgMembers)
        .innerJoin(orgRoles, eq(orgRoles.id, orgMembers.roleId))
        .where(and(eq(orgMembers.id, body.memberId), eq(orgMembers.orgId, auth.orgId)))
        .for('update', { of: orgMembers });
      if (!target) throw notFound('That person');
      if (target.m.userId === auth.user.id || target.m.status !== 'active' || target.r.key !== 'admin') throw forbidden('The Super admin seat can only go to an active Admin.');
      const moved = await tx
        .update(organizations)
        .set({ ownerUserId: target.m.userId, updatedAt: new Date() })
        .where(and(eq(organizations.id, auth.orgId), eq(organizations.ownerUserId, auth.user.id)))
        .returning({ id: organizations.id });
      if (!moved.length) throw new ApiError('conflict', 'The Super admin seat changed meanwhile. Reload and try again.');
      // The legacy role column (read only by the previous release).
      await tx.update(orgMembers).set({ role: 'owner', updatedAt: new Date() }).where(eq(orgMembers.id, target.m.id));
      await tx.update(orgMembers).set({ role: 'admin', updatedAt: new Date() }).where(eq(orgMembers.id, auth.member.id));
      return target.m;
    });
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'org.owner_transferred',
      targetType: 'user',
      targetId: to.userId,
      metadata: { fromUserId: auth.user.id, toUserId: to.userId },
    });
    const token = await signAccessToken(auth.user.id, auth.sessionId, auth.orgId);
    return { ...token, me: await meResponse(db, auth.user, auth.orgId) } satisfies AuthResponse;
  });
}
