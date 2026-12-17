import { and, eq, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { emailLocale, legacyRole, mailWorks, type InvitationDto } from '@dmeet/contracts';
import { orgInvitations, orgMembers, organizations, users, type Db } from '@dmeet/db';
import { config } from '../config.js';
import { builtInRole, roleOrEmployee, roleRef, type RoleRow } from './company.js';
import { randomToken, sha256 } from './crypto.js';
import { COMPANY_ALREADY_HAS_SUPER_ADMIN, INVITATION_NO_LONGER_VALID } from '@dmeet/core/errors';
import { ApiError } from './errors.js';
import type { Tx } from './personal-workspace.js';
import { invitationExpiresAt, invitationStatus } from './registration.js';
import { readMailStatus } from './mail-status.js';
import type { Valkey } from './valkey.js';

export type InvitationRow = typeof orgInvitations.$inferSelect;

export function invitationDto(i: InvitationRow, role: Pick<RoleRow, 'id' | 'key' | 'name'> | null, inviter: string | null): InvitationDto {
  return {
    id: i.id,
    email: i.email,
    roleRef: roleRef(role),
    status: invitationStatus(i),
    grantsOwner: i.grantsOwner,
    invitedByName: inviter,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  };
}

/**
 * A new invitation that works for 48 hours. It replaces (revokes) the pending invitation for the same
 * email, and for a Super admin invitation also the company's pending one, so the old link stops
 * working. Returns the row and the link (the token itself is stored only as a hash). Run it inside a
 * transaction.
 */
export async function createInvitation(
  tx: Tx,
  input: { orgId: string; email: string; role: RoleRow; grantsOwner: boolean; invitedByMemberId?: string | null; invitedByUserId?: string | null },
): Promise<{ row: InvitationRow; link: string; replaced: InvitationRow[] }> {
  const replaced = await tx
    .update(orgInvitations)
    .set({ status: 'revoked' })
    .where(
      and(
        eq(orgInvitations.orgId, input.orgId),
        eq(orgInvitations.status, 'pending'),
        input.grantsOwner ? sql`(${orgInvitations.email} = ${input.email} or ${orgInvitations.grantsOwner})` : eq(orgInvitations.email, input.email),
      ),
    )
    .returning();
  const token = randomToken();
  const [row] = await tx
    .insert(orgInvitations)
    .values({
      orgId: input.orgId,
      email: input.email,
      roleId: input.role.id,
      role: input.grantsOwner ? 'owner' : legacyRole(false, input.role.key),
      invitedByMemberId: input.invitedByMemberId ?? null,
      invitedByUserId: input.invitedByUserId ?? null,
      grantsOwner: input.grantsOwner,
      tokenHash: sha256(token),
      expiresAt: invitationExpiresAt(new Date(), config.invitationTtlHours),
    })
    .returning();
  return { row: row!, link: `${config.publicWebUrl}/invite/${token}`, replaced };
}

/** Invitation emails a company may send in a day: one company can't use up the mailbox for everyone. */
const EMAILS_PER_COMPANY = 100;

/**
 * Emails an invitation, in the invited person's language if they have an account, otherwise the
 * inviter's. False when it wasn't: email isn't working, or the company sent 100 today. The link is
 * returned to copy either way.
 */
export async function emailInvitation(
  { db, valkey, log }: { db: Db; valkey: Valkey; log: FastifyBaseLogger },
  input: { row: InvitationRow; link: string; orgName: string; inviter: { displayName: string; locale: string }; role?: string },
): Promise<boolean> {
  const { row } = input;
  if (!mailWorks((await readMailStatus(valkey, log))?.state)) return false;
  try {
    const key = `dmeet:mail:company:${row.orgId}`;
    const results = await valkey.redis
      .multi()
      .incr(key)
      .expire(key, 24 * 60 * 60, 'NX')
      .exec();
    if (Number(results?.[0]?.[1]) > EMAILS_PER_COMPANY) {
      log.info({ org: row.orgId }, 'the company sent its invitation emails for today');
      return false;
    }
  } catch (err) {
    log.warn({ err: (err as Error).message }, 'invitation emails could not be counted');
    return false;
  }
  const [account] = await db.select({ locale: users.locale }).from(users).where(eq(users.email, row.email));
  return valkey.queueEmail({
    template: row.grantsOwner ? 'owner-invitation' : 'invitation',
    to: row.email,
    locale: emailLocale.catch('en').parse(account?.locale ?? input.inviter.locale),
    expiresAt: row.expiresAt.toISOString(),
    params: { link: input.link, orgName: input.orgName, inviterName: input.inviter.displayName, ...(input.role ? { role: input.role } : {}) },
  });
}

/**
 * Joins (or rejoins) the invitation's company and marks the invitation accepted. The claim comes
 * first and is conditional (still pending, not expired), so two tabs, or a resend racing an accept,
 * end with exactly one winner. A Super admin invitation also takes the empty owner seat (Admin role)
 * and may set the company name. Used when signing up from the link and when accepting signed in.
 */
export async function joinWithInvitation(tx: Tx, i: InvitationRow, userId: string, opts: { companyName?: string } = {}): Promise<{ ownerClaimed: boolean; nameChanged: boolean }> {
  const claimed = await tx
    .update(orgInvitations)
    .set({ status: 'accepted', acceptedAt: new Date(), acceptedByUserId: userId })
    .where(and(eq(orgInvitations.id, i.id), eq(orgInvitations.status, 'pending'), sql`${orgInvitations.expiresAt} > now()`))
    .returning({ id: orgInvitations.id });
  if (!claimed.length) throw new ApiError(INVITATION_NO_LONGER_VALID);

  let nameChanged = false;
  if (i.grantsOwner) {
    const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, i.orgId));
    const name = opts.companyName?.trim();
    nameChanged = !!name && name !== org?.name;
    const seated = await tx
      .update(organizations)
      .set({ ownerUserId: userId, ...(nameChanged ? { name } : {}), updatedAt: new Date() })
      .where(and(eq(organizations.id, i.orgId), sql`${organizations.ownerUserId} is null`))
      .returning({ id: organizations.id });
    if (!seated.length) throw new ApiError(COMPANY_ALREADY_HAS_SUPER_ADMIN);
  }

  const role = i.grantsOwner ? await builtInRole(tx, i.orgId, 'admin') : await roleOrEmployee(tx, i.orgId, i.roleId);
  const values = { roleId: role.id, role: i.grantsOwner ? ('owner' as const) : legacyRole(false, role.key) };
  const [existing] = await tx
    .select()
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, i.orgId), eq(orgMembers.userId, userId)));
  if (existing) {
    await tx
      .update(orgMembers)
      .set({ ...values, status: 'active', deactivatedAt: null, updatedAt: new Date() })
      .where(eq(orgMembers.id, existing.id));
  } else {
    await tx.insert(orgMembers).values({ orgId: i.orgId, userId, ...values, source: 'invite', invitedByMemberId: i.invitedByMemberId });
  }
  return { ownerClaimed: i.grantsOwner, nameChanged };
}
