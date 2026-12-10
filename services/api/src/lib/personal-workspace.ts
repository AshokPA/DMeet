import { eq } from 'drizzle-orm';
import { orgMembers, organizations, users, type Db } from '@dmeet/db';
import { slugify } from './crypto.js';

/** A transaction, or the database itself (drizzle gives both the same query API). */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Either: for helpers that run inside or outside a transaction. */
export type DbOrTx = Db | Tx;

/**
 * The person's own personal workspace, created (with them as owner) if it is missing. Every account
 * has one: their personal room and "in your workspace" meetings live there. Locks the user row, so
 * two requests at once can't create two workspaces. Run it inside a transaction.
 */
export async function ensurePersonalWorkspace(tx: Tx, userId: string): Promise<string> {
  const [user] = await tx.select({ personalOrgId: users.personalOrgId, displayName: users.displayName }).from(users).where(eq(users.id, userId)).for('update');
  if (!user) throw new Error(`user ${userId} not found`);
  if (user.personalOrgId) return user.personalOrgId;
  const name = `${user.displayName}'s workspace`;
  const [org] = await tx
    .insert(organizations)
    .values({ type: 'personal', name, slug: slugify(name), createdByUserId: userId, ownerUserId: userId })
    .returning({ id: organizations.id });
  // No role: the person owns their workspace (the owner seat), which gives every permission there.
  await tx.insert(orgMembers).values({ orgId: org!.id, userId, role: 'owner', source: 'signup' });
  await tx.update(users).set({ personalOrgId: org!.id }).where(eq(users.id, userId));
  return org!.id;
}
