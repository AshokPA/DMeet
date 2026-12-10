import { and, eq } from 'drizzle-orm';
import { EMPLOYEE_DEFAULT_PERMISSIONS, type BuiltInRoleKey, type RoleRefDto } from '@dmeet/contracts';
import { orgMembers, orgRoles, organizations } from '@dmeet/db';
import { slugify } from './crypto.js';
import { ROLE_NOT_FOUND } from '@dmeet/core/errors';
import { ApiError } from './errors.js';
import type { DbOrTx, Tx } from './personal-workspace.js';

export type RoleRow = typeof orgRoles.$inferSelect;

/**
 * A new company with its two built-in roles. With `ownerUserId` that person takes the Super admin seat
 * and joins as an Admin; with null (DMeet staff creating it) the company has nobody until its Super
 * admin invitation is accepted. Run it inside a transaction.
 */
export async function createCompany(tx: Tx, input: { name: string; createdByUserId: string; ownerUserId: string | null }) {
  const [org] = await tx
    .insert(organizations)
    .values({ type: 'company', name: input.name, slug: slugify(input.name), createdByUserId: input.createdByUserId, ownerUserId: input.ownerUserId })
    .returning();
  const roles = await tx
    .insert(orgRoles)
    .values([
      { orgId: org!.id, key: 'admin', name: 'Admin', permissions: [], createdByUserId: input.createdByUserId },
      { orgId: org!.id, key: 'employee', name: 'Employee', permissions: [...EMPLOYEE_DEFAULT_PERMISSIONS], createdByUserId: input.createdByUserId },
    ])
    .returning();
  const admin = roles.find((r) => r.key === 'admin')!;
  if (input.ownerUserId) await tx.insert(orgMembers).values({ orgId: org!.id, userId: input.ownerUserId, roleId: admin.id, role: 'owner', source: 'signup' });
  return { org: org!, admin };
}

/** A company's built-in role (every company has both). */
export async function builtInRole(tx: DbOrTx, orgId: string, key: BuiltInRoleKey): Promise<RoleRow> {
  const [role] = await tx
    .select()
    .from(orgRoles)
    .where(and(eq(orgRoles.orgId, orgId), eq(orgRoles.key, key)));
  if (!role) throw new ApiError(ROLE_NOT_FOUND);
  return role;
}

/** One of the company's roles by id, or Employee when none is given. 404 for another company's role. */
export async function roleOrEmployee(tx: DbOrTx, orgId: string, roleId: string | undefined | null): Promise<RoleRow> {
  if (!roleId) return builtInRole(tx, orgId, 'employee');
  const [role] = await tx
    .select()
    .from(orgRoles)
    .where(and(eq(orgRoles.id, roleId), eq(orgRoles.orgId, orgId)));
  if (!role) throw new ApiError(ROLE_NOT_FOUND);
  return role;
}

export const roleRef = (r: Pick<RoleRow, 'id' | 'key' | 'name'> | null | undefined): RoleRefDto | null => (r ? { id: r.id, key: r.key, name: r.name } : null);
