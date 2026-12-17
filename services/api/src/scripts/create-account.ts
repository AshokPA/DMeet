/**
 * Makes a DMeet account from the command line, with its personal workspace. Accounts are otherwise
 * made only from an invitation link, so this is how the first DMeet staff account on a new server
 * starts (`--staff` makes it a platform admin, who then creates companies in the portal).
 *   npm run create-account -w @dmeet/api -- <email> --name "<display name>" [--staff]
 * The password comes from DMEET_ACCOUNT_PASSWORD, or one line on stdin (never from the command line,
 * which shell history and `ps` would keep).
 * On the server: sudo systemd-run --quiet --pipe --wait --uid=dmeet -p EnvironmentFile=/etc/dmeet/dmeet.env -p WorkingDirectory=/opt/dmeet/services/api /usr/bin/npx tsx src/scripts/create-account.ts <email> --name "..." --staff
 */
import { createInterface } from 'node:readline';
import { eq } from 'drizzle-orm';
import { registerSchema } from '@dmeet/contracts';
import { auditLogs, authAccounts, createDb, users } from '@dmeet/db';
import { hashPassword } from '../lib/crypto.js';
import { isCommonPassword } from '../lib/passwords.js';
import { ensurePersonalWorkspace } from '../lib/personal-workspace.js';

const args = process.argv.slice(2);
const nameAt = args.indexOf('--name');
const name = nameAt >= 0 ? args[nameAt + 1] : undefined;
const email = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--name');
const staff = args.includes('--staff');
if (!email || !name) {
  console.error('Usage: create-account <email> --name "<display name>" [--staff]   (password: DMEET_ACCOUNT_PASSWORD or stdin)');
  process.exit(1);
}

/** One line from stdin (the password when DMEET_ACCOUNT_PASSWORD isn't set). */
async function readLine(prompt: string): Promise<string> {
  if (process.stdin.isTTY) process.stderr.write(prompt);
  const rl = createInterface({ input: process.stdin });
  for await (const line of rl) {
    rl.close();
    return line;
  }
  return '';
}

const password = process.env.DMEET_ACCOUNT_PASSWORD || (await readLine('Password: '));
// The same limits as signing up in the app.
const input = registerSchema.safeParse({ email, displayName: name, password });
if (!input.success) {
  console.error(input.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
  process.exit(1);
}
const body = input.data;
if (isCommonPassword(body.password, body.email)) {
  console.error('password: too easy to guess. Choose one that is not common and not based on the email.');
  process.exit(1);
}

const { db, close } = createDb();
let ok = false;
try {
  const exists = await db.query.users.findFirst({ where: eq(users.email, body.email), columns: { id: true } });
  if (exists) {
    console.error(`An account with the email ${body.email} already exists.${staff ? ' Make it staff with: npm run grant-admin -w @dmeet/api -- ' + body.email : ''}`);
  } else {
    const passwordHash = await hashPassword(body.password);
    await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email: body.email, displayName: body.displayName, emailVerifiedAt: new Date(), platformRole: staff ? 'platform_admin' : 'none' })
        .returning();
      await tx.insert(authAccounts).values({ userId: user!.id, provider: 'password', providerAccountId: body.email, passwordHash });
      const personalOrgId = await ensurePersonalWorkspace(tx, user!.id);
      await tx.update(users).set({ lastActiveOrgId: personalOrgId }).where(eq(users.id, user!.id));
      await tx.insert(auditLogs).values({ orgId: null, actorType: 'system', action: 'user.created_by_cli', targetType: 'user', targetId: user!.id });
      if (staff) await tx.insert(auditLogs).values({ orgId: null, actorType: 'system', action: 'platform_admin.granted', targetType: 'user', targetId: user!.id });
    });
    ok = true;
    console.log(`Created ${body.email}${staff ? ' (DMeet staff: platform admin)' : ''}.`);
  }
} finally {
  await close();
}
process.exitCode = ok ? 0 : 1;
