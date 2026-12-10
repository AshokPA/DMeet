/**
 * DMeet support: puts someone in a company's Super admin seat when the owner is gone (left, lost their
 * account). The person must already be a member; they are made an active Admin. Audited as
 * org.owner_recovered (actor "support") with the reason. There is no web endpoint for this on purpose,
 * so a stolen platform session can't take over companies.
 *   npm run set-company-owner -w @dmeet/api -- <org-slug> <email> --reason "<ticket or note>"
 * On the server: sudo systemd-run --quiet --pipe --wait --uid=dmeet -p EnvironmentFile=/etc/dmeet/dmeet.env -p WorkingDirectory=/opt/dmeet/services/api /usr/bin/npx tsx src/scripts/set-company-owner.ts <org-slug> <email> --reason "..."
 */
import { and, eq } from 'drizzle-orm';
import { auditLogs, createDb, orgMembers, orgRoles, organizations, users } from '@dmeet/db';

const [slug, rawEmail] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--reason');
const reasonAt = process.argv.indexOf('--reason');
const reason = reasonAt > 0 ? process.argv[reasonAt + 1]?.trim() : '';
const email = rawEmail?.trim().toLowerCase();
if (!slug || !email || !reason) {
  console.error('Usage: set-company-owner <org-slug> <email> --reason "<ticket or note>"');
  process.exit(1);
}

const { db, close } = createDb();
let ok = false;
try {
  const result = await db.transaction(async (tx) => {
    const [org] = await tx.select().from(organizations).where(eq(organizations.slug, slug)).for('update');
    if (!org || org.type !== 'company') return `No company with the slug ${slug}.`;
    const [user] = await tx.select().from(users).where(eq(users.email, email));
    if (!user) return `No account with the email ${email}.`;
    const [member] = await tx
      .select()
      .from(orgMembers)
      .where(and(eq(orgMembers.orgId, org.id), eq(orgMembers.userId, user.id)));
    if (!member) return `${email} is not a member of ${org.name}. Invite them first.`;
    const [admin] = await tx
      .select()
      .from(orgRoles)
      .where(and(eq(orgRoles.orgId, org.id), eq(orgRoles.key, 'admin')));
    if (!admin) return `${org.name} has no Admin role (run the database migrations).`;
    await tx.update(orgMembers).set({ roleId: admin.id, role: 'owner', status: 'active', deactivatedAt: null, updatedAt: new Date() }).where(eq(orgMembers.id, member.id));
    if (org.ownerUserId && org.ownerUserId !== user.id) {
      await tx
        .update(orgMembers)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(and(eq(orgMembers.orgId, org.id), eq(orgMembers.userId, org.ownerUserId)));
    }
    await tx.update(organizations).set({ ownerUserId: user.id, updatedAt: new Date() }).where(eq(organizations.id, org.id));
    await tx.insert(auditLogs).values({
      orgId: org.id,
      actorType: 'support',
      action: 'org.owner_recovered',
      targetType: 'user',
      targetId: user.id,
      metadata: { reason: reason.slice(0, 500), fromUserId: org.ownerUserId },
    });
    ok = true;
    return `${email} is now the Super admin of ${org.name}.`;
  });
  (ok ? console.log : console.error)(result);
} finally {
  await close();
}
process.exitCode = ok ? 0 : 1;
