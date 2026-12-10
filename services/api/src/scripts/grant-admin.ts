/**
 * Gives a DMeet account the platform admin role (DMeet staff: every company and every session in the portal).
 *   npm run grant-admin -w @dmeet/api -- someone@example.com          (grant)
 *   npm run grant-admin -w @dmeet/api -- someone@example.com --revoke (take away)
 * On the server: sudo systemd-run --quiet --pipe --wait --uid=dmeet -p EnvironmentFile=/etc/dmeet/dmeet.env -p WorkingDirectory=/opt/dmeet/services/api /usr/bin/npx tsx src/scripts/grant-admin.ts <email>
 */
import { eq } from 'drizzle-orm';
import { auditLogs, createDb, users } from '@dmeet/db';

const email = process.argv[2]?.trim().toLowerCase();
const revoke = process.argv.includes('--revoke');
if (!email) {
  console.error('Usage: grant-admin <email> [--revoke]');
  process.exit(1);
}
const { db, close } = createDb();
const [user] = await db
  .update(users)
  .set({ platformRole: revoke ? 'none' : 'platform_admin' })
  .where(eq(users.email, email))
  .returning();
if (!user) console.error(`No account with the email ${email}. Create it with create-account first.`);
else {
  await db
    .insert(auditLogs)
    .values({ orgId: null, actorType: 'system', action: revoke ? 'platform_admin.revoked' : 'platform_admin.granted', targetType: 'user', targetId: user.id });
  console.log(`${email} is ${revoke ? 'no longer' : 'now'} a platform admin.`);
}
await close();
process.exitCode = user ? 0 : 1;
