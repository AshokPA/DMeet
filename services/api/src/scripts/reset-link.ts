/**
 * Support: a password reset link for someone, for while email doesn't work. Check who is asking first:
 * whoever opens the link can take over the account. It works once, for an hour, and is recorded in the
 * audit log. An older link of that person stops working.
 *   npm run reset-link -w @dmeet/api -- <email>
 * On the server: sudo systemd-run --quiet --pipe --wait --uid=dmeet -p EnvironmentFile=/etc/dmeet/dmeet.env -p WorkingDirectory=/opt/dmeet/services/api /usr/bin/npx tsx src/scripts/reset-link.ts <email>
 */
import { auditLogs, createDb, createResetToken, RESET_LINK_MINUTES, resetLink, resettableAccount, safeError } from '@dmeet/db';
import { config } from '../config.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email?.includes('@')) {
  console.error('Usage: reset-link <email>');
  process.exit(1);
}

const { db, close } = createDb();
let ok = false;
try {
  const account = await resettableAccount(db, email);
  if (!account) {
    console.error('No active account with a password has this email.');
  } else {
    const token = await createResetToken(db, account.userId);
    await db.insert(auditLogs).values({ orgId: null, actorType: 'system', action: 'user.reset_link_created', targetType: 'user', targetId: account.userId });
    console.log(`Works once, for ${RESET_LINK_MINUTES} minutes:\n${resetLink(config.publicWebUrl, token)}`);
    ok = true;
  }
} catch (err) {
  console.error(safeError(err).message);
} finally {
  await close();
}
process.exitCode = ok ? 0 : 1;
