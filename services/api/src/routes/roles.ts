import { and, count, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  canEditRole,
  createRoleSchema,
  deleteRoleQuery,
  isReservedRoleName,
  isSubset,
  legacyRole,
  MAX_CUSTOM_ROLES,
  rolePermissions,
  updateRoleSchema,
  type RoleDto,
} from '@dmeet/contracts';
import { orgInvitations, orgMembers, orgRoles } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import type { OrgAuth } from '../lib/auth.js';
import { builtInRole, type RoleRow } from '../lib/company.js';
import { ApiError, forbidden, notFound, parse } from '../lib/errors.js';
import { idempotencyKey, idempotent } from '../lib/idempotency.js';
import { activeCompany, FOREIGN_KEY_VIOLATION, perUserLimit, pgCode, UNIQUE_VIOLATION, type OrgParams } from '../lib/org-scope.js';
import type { DbOrTx, Tx } from '../lib/personal-workspace.js';

type RoleParams = { Params: { orgId: string; roleId: string } };
const writeLimit = perUserLimit(30, '1 minute');
const sameRoleVersion = (updatedAt: string) => sql`date_trunc('milliseconds', ${orgRoles.updatedAt}) = ${updatedAt}::timestamptz`;
const nameTaken = () => new ApiError('conflict', 'A role with this name already exists, or the name is reserved.');
/** Built-in first (Admin, Employee), then custom roles by name. */
const order = (r: RoleRow) => (r.key === 'admin' ? '0' : r.key === 'employee' ? '1' : `2${r.name.toLowerCase()}`);

/** What the caller may do with this role. */
function roleDto(auth: OrgAuth, r: RoleRow, memberCount: number): RoleDto {
  const permissions = rolePermissions(r);
  const editable = canEditRole({ actorIsOwner: auth.isOwner, actorPermissions: auth.permissions, roleKey: r.key, currentPermissions: permissions, nextPermissions: permissions });
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    permissions,
    builtIn: r.key !== null,
    editable,
    deletable: r.key === null && editable,
    memberCount,
    updatedAt: r.updatedAt.toISOString(),
  };
}

async function memberCounts(db: DbOrTx, orgId: string) {
  const rows = await db.select({ roleId: orgMembers.roleId, n: count() }).from(orgMembers).where(eq(orgMembers.orgId, orgId)).groupBy(orgMembers.roleId);
  return new Map(rows.map((r) => [r.roleId, r.n]));
}

async function lockRole(tx: Tx, orgId: string, roleId: string): Promise<RoleRow> {
  if (!/^[0-9a-f-]{36}$/.test(roleId)) throw notFound('That role');
  const [role] = await tx
    .select()
    .from(orgRoles)
    .where(and(eq(orgRoles.id, roleId), eq(orgRoles.orgId, orgId)))
    .for('update');
  if (!role) throw notFound('That role');
  return role;
}

/** Diff of two permission lists, for the audit log. */
const changed = (before: readonly string[], after: readonly string[]) => ({ added: after.filter((p) => !before.includes(p)), removed: before.filter((p) => !after.includes(p)) });

/**
 * A company's roles: Admin (fixed), Employee (permissions editable) and up to 50 custom ones. Nobody
 * can put a permission in a role that they don't hold themselves (canEditRole).
 */
export async function roleRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  app.get<OrgParams>('/orgs/:orgId/roles', async (req) => {
    const auth = activeCompany(req);
    if (!(['members.view', 'members.manage', 'roles.manage'] as const).some((p) => auth.permissions.includes(p))) throw forbidden('Your role does not allow this.');
    const [roles, counts] = await Promise.all([db.select().from(orgRoles).where(eq(orgRoles.orgId, auth.orgId)), memberCounts(db, auth.orgId)]);
    return roles.sort((a, b) => order(a).localeCompare(order(b))).map((r) => roleDto(auth, r, counts.get(r.id) ?? 0));
  });

  app.post<OrgParams>('/orgs/:orgId/roles', { config: writeLimit }, async (req, reply) => {
    const auth = activeCompany(req, 'roles.manage');
    const body = parse(createRoleSchema, req.body);
    if (isReservedRoleName(body.name)) throw nameTaken();
    if (!canEditRole({ actorIsOwner: auth.isOwner, actorPermissions: auth.permissions, roleKey: null, currentPermissions: [], nextPermissions: body.permissions }))
      throw forbidden('A role can only hold permissions you have yourself.');
    const replay = async (id: string) => {
      const [r] = await db
        .select()
        .from(orgRoles)
        .where(and(eq(orgRoles.id, id), eq(orgRoles.orgId, auth.orgId)));
      if (!r) throw notFound('That role');
      return roleDto(auth, r, 0);
    };
    const dto = await idempotent(
      deps.valkey,
      idempotencyKey(req, 'role', auth.user.id),
      async () => {
        const role = await db
          .transaction(async (tx) => {
            const [custom] = await tx
              .select({ n: count() })
              .from(orgRoles)
              .where(and(eq(orgRoles.orgId, auth.orgId), isNull(orgRoles.key)));
            if ((custom?.n ?? 0) >= MAX_CUSTOM_ROLES) throw new ApiError('limit-reached', `A company can have at most ${MAX_CUSTOM_ROLES} custom roles.`);
            const [row] = await tx
              .insert(orgRoles)
              .values({ orgId: auth.orgId, key: null, name: body.name, description: body.description ?? null, permissions: body.permissions, createdByUserId: auth.user.id })
              .returning();
            return row!;
          })
          .catch((err: unknown) => {
            throw pgCode(err) === UNIQUE_VIOLATION ? nameTaken() : err;
          });
        await audit(db, req, {
          orgId: auth.orgId,
          actorUserId: auth.user.id,
          action: 'role.created',
          targetType: 'role',
          targetId: role.id,
          metadata: { name: role.name, permissions: role.permissions },
        });
        return { id: role.id, value: roleDto(auth, role, 0) };
      },
      replay,
    );
    return reply.code(201).send(dto);
  });

  /** Rename or re-permission a role. Admin can't change; Employee can't be renamed. Send `updatedAt` ("conflict" if it changed since). */
  app.patch<RoleParams>('/orgs/:orgId/roles/:roleId', { config: writeLimit }, async (req) => {
    const auth = activeCompany(req, 'roles.manage');
    const body = parse(updateRoleSchema, req.body);
    const result = await db
      .transaction(async (tx) => {
        const role = await lockRole(tx, auth.orgId, req.params.roleId);
        const [same] = await tx
          .select({ id: orgRoles.id })
          .from(orgRoles)
          .where(and(eq(orgRoles.id, role.id), sameRoleVersion(body.updatedAt)));
        if (!same) throw new ApiError('conflict', 'Someone else changed this role. Reload and try again.');
        const current = rolePermissions(role);
        const next = body.permissions ?? current;
        if (!canEditRole({ actorIsOwner: auth.isOwner, actorPermissions: auth.permissions, roleKey: role.key, currentPermissions: current, nextPermissions: next }))
          throw forbidden(role.key === 'admin' ? 'The Admin role always has every permission.' : 'A role can only hold permissions you have yourself.');
        const renames = (body.name !== undefined && body.name !== role.name) || (body.description !== undefined && body.description !== role.description);
        if (role.key && renames) throw forbidden('Built-in roles keep their name.');
        if (body.name !== undefined && body.name !== role.name && isReservedRoleName(body.name)) throw nameTaken();
        const [updated] = await tx
          .update(orgRoles)
          .set({
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.description !== undefined ? { description: body.description } : {}),
            ...(body.permissions ? { permissions: body.permissions } : {}),
            updatedAt: new Date(),
          })
          .where(eq(orgRoles.id, role.id))
          .returning();
        const counts = await memberCounts(tx, auth.orgId);
        return { updated: updated!, before: current, count: counts.get(role.id) ?? 0 };
      })
      .catch((err: unknown) => {
        throw pgCode(err) === UNIQUE_VIOLATION ? nameTaken() : err;
      });
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'role.updated',
      targetType: 'role',
      targetId: result.updated.id,
      metadata: { ...changed(result.before, rolePermissions(result.updated)), ...(body.name ? { name: body.name } : {}) },
    });
    return roleDto(auth, result.updated, result.count);
  });

  /**
   * Delete a custom role. If people hold it, `?reassignTo=` says which role they move to (that needs
   * members.manage, and a role you could give them); without it the answer is `role-in-use`.
   */
  app.delete<RoleParams & { Querystring: Record<string, string> }>('/orgs/:orgId/roles/:roleId', { config: writeLimit }, async (req, reply) => {
    const auth = activeCompany(req, 'roles.manage');
    const { reassignTo } = parse(deleteRoleQuery, req.query);
    const result = await db
      .transaction(async (tx) => {
        const role = await lockRole(tx, auth.orgId, req.params.roleId);
        const current = rolePermissions(role);
        if (role.key) throw forbidden('Built-in roles can’t be deleted.');
        if (!canEditRole({ actorIsOwner: auth.isOwner, actorPermissions: auth.permissions, roleKey: role.key, currentPermissions: current, nextPermissions: current }))
          throw forbidden('You can only delete roles whose permissions you have yourself.');
        const [held] = await tx.select({ n: count() }).from(orgMembers).where(eq(orgMembers.roleId, role.id));
        const people = held?.n ?? 0;
        const target = reassignTo ? await lockRole(tx, auth.orgId, reassignTo) : null;
        if (target?.id === role.id) throw new ApiError('invalid-request', 'Choose a different role to move people to.');
        if (people) {
          if (!target) throw new ApiError('role-in-use', `${people} people have this role. Choose a role to move them to first.`);
          if (!auth.permissions.includes('members.manage')) throw forbidden('Moving people to another role needs permission to manage people.');
          if (!auth.isOwner && !isSubset(rolePermissions(target), auth.permissions)) throw forbidden('You can only move people to a role whose permissions you have yourself.');
          await tx
            .update(orgMembers)
            .set({ roleId: target.id, role: legacyRole(false, target.key), updatedAt: new Date() })
            .where(eq(orgMembers.roleId, role.id));
        }
        // Invitations that would have given this role give the new one (or Employee) instead.
        const fallback = target ?? (await builtInRole(tx, auth.orgId, 'employee'));
        await tx
          .update(orgInvitations)
          .set({ roleId: fallback.id, role: legacyRole(false, fallback.key) })
          .where(eq(orgInvitations.roleId, role.id));
        await tx.delete(orgRoles).where(eq(orgRoles.id, role.id));
        return { role, moved: people, reassignedTo: people ? (target?.id ?? null) : null };
      })
      .catch((err: unknown) => {
        // Someone was given this role while it was being deleted: ON DELETE RESTRICT stops it.
        throw pgCode(err) === FOREIGN_KEY_VIOLATION ? new ApiError('role-in-use', 'Someone was just given this role. Try again.') : err;
      });
    await audit(db, req, {
      orgId: auth.orgId,
      actorUserId: auth.user.id,
      action: 'role.deleted',
      targetType: 'role',
      targetId: result.role.id,
      metadata: { name: result.role.name, reassignedTo: result.reassignedTo, moved: result.moved },
    });
    return reply.code(204).send();
  });
}
