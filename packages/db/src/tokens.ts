import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Db } from './index.js';
import { authAccounts, users, verificationTokens } from './schema.js';

/** Password reset links, made by the worker (by email) and by support, and used by the API. */
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const PURPOSE = 'reset_password';
/** How long a link works, from when it is sent. */
export const RESET_LINK_MINUTES = 60;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** The active account with a password that has this email, if there is one: only those can be reset. */
export async function resettableAccount(db: Db, email: string): Promise<{ userId: string } | null> {
  const [row] = await db
    .select({ userId: users.id })
    .from(users)
    .innerJoin(authAccounts, and(eq(authAccounts.userId, users.id), eq(authAccounts.provider, 'password')))
    .where(and(eq(users.email, email), eq(users.status, 'active')));
  return row ?? null;
}

/** A new token for someone, who has one at a time: an older link stops working. Only its hash is stored. */
export async function createResetToken(db: Db, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const row = { tokenHash: hash(token), expiresAt: new Date(now.getTime() + RESET_LINK_MINUTES * 60_000), createdAt: now };
  await db
    .insert(verificationTokens)
    .values({ userId, purpose: PURPOSE, ...row })
    .onConflictDoUpdate({ target: [verificationTokens.userId, verificationTokens.purpose], set: row });
  return token;
}

/** The token goes after the #, which browsers never send to a server or to other sites. */
export const resetLink = (publicWebUrl: string, token: string) => `${publicWebUrl}/reset-password#token=${token}`;

/** Whose token it is, while it works. */
export async function findResetToken(db: Db, token: string): Promise<{ userId: string } | null> {
  const [row] = await db
    .select({ userId: verificationTokens.userId })
    .from(verificationTokens)
    .where(and(eq(verificationTokens.tokenHash, hash(token)), eq(verificationTokens.purpose, PURPOSE), gt(verificationTokens.expiresAt, new Date())));
  return row ?? null;
}

/** Uses the token up. False when it no longer works: of two uses at once, only one gets true. */
export async function takeResetToken(tx: Tx, token: string): Promise<boolean> {
  const taken = await tx
    .delete(verificationTokens)
    .where(and(eq(verificationTokens.tokenHash, hash(token)), eq(verificationTokens.purpose, PURPOSE), gt(verificationTokens.expiresAt, new Date())))
    .returning({ id: verificationTokens.id });
  return taken.length > 0;
}

/** After a password change: an open reset link must not change it again. */
export async function deleteResetToken(tx: Tx, userId: string): Promise<void> {
  await tx.delete(verificationTokens).where(and(eq(verificationTokens.userId, userId), eq(verificationTokens.purpose, PURPOSE)));
}
