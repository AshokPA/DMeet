import { and, eq, isNull, ne } from 'drizzle-orm';
import { emailLocale, type EmailJob } from '@dmeet/contracts';
import type { Db } from '@dmeet/db';
import { authAccounts, authSessions, deleteResetToken, takeResetToken } from '@dmeet/db';
import { PASSWORD_CONFIRM_WRONG, PASSWORD_RESET_LINK_INVALID, PASSWORD_TOO_COMMON, WRONG_EMAIL_OR_PASSWORD } from '@dmeet/core/errors';
import { COMMON_PASSWORDS } from './common-passwords.js';
import { hashPassword } from './crypto.js';
import { ApiError } from './errors.js';
import type { Tx } from './personal-workspace.js';

/** The person's email-and-password sign-in (none for an account that has no password). */
export async function passwordAccount(db: Db | Tx, userId: string): Promise<{ id: string; passwordHash: string } | null> {
  const [row] = await db
    .select({ id: authAccounts.id, passwordHash: authAccounts.passwordHash })
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, userId), eq(authAccounts.provider, 'password')));
  return row?.passwordHash ? { id: row.id, passwordHash: row.passwordHash } : null;
}

/**
 * Whether a password is one of the first an attacker would try: on the common list, or little more
 * than the account's own email, "dmeet" or "password" with some digits and punctuation around it.
 */
export function isCommonPassword(password: string, email: string): boolean {
  const p = password.normalize('NFKC').toLowerCase();
  if (COMMON_PASSWORDS.has(p.trim())) return true;
  const [local = '', domain = ''] = email.toLowerCase().split('@');
  // Short pieces ("al", "new") are part of ordinary words, so they don't count.
  const own = [email.toLowerCase(), domain, local, ...local.split(/[^\p{L}\p{N}]+/u), domain.split('.')[0] ?? '', 'dmeet', 'password'].filter((w) => w.length >= 4);
  let rest = p;
  for (const word of own.sort((a, b) => b.length - a.length)) rest = rest.replaceAll(word, ' ');
  if (rest === p) return false;
  const left = rest.replace(/[^\p{L}\p{N}]/gu, '');
  return left.length < 6 || /^\p{N}*$/u.test(left);
}

/** Refuses a password nobody should have (10106). Its length is already checked by the contract. */
export function assertUncommonPassword(password: string, email: string): void {
  if (isCommonPassword(password, email)) throw new ApiError(PASSWORD_TOO_COMMON);
}

/**
 * Changes a password and signs out every other device, in one transaction. `checkedHash` is the hash
 * the current password was just checked against: if it changed meanwhile (two changes at once), this
 * one is refused like a wrong password. Changes, resets and sign-ins always lock in the same order
 * (password, reset link, sessions), so they can't deadlock.
 */
export async function changePassword(db: Db, input: { accountId: string; checkedHash: string; userId: string; keepSessionId: string; newPassword: string }): Promise<void> {
  const passwordHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(authAccounts)
      .set({ passwordHash })
      .where(and(eq(authAccounts.id, input.accountId), eq(authAccounts.passwordHash, input.checkedHash)))
      .returning({ id: authAccounts.id });
    if (!changed.length) throw new ApiError(PASSWORD_CONFIRM_WRONG, { cause: 'the password changed meanwhile' });
    await deleteResetToken(tx, input.userId);
    await tx
      .update(authSessions)
      .set({ revokedAt: new Date(), revokeReason: 'password_changed' })
      .where(and(eq(authSessions.userId, input.userId), ne(authSessions.id, input.keepSessionId), isNull(authSessions.revokedAt)));
  });
}

/**
 * Sets a new password with a reset link and signs out every device, in one transaction. Using the link
 * up is what makes it single use: of two resets at once, the second finds it gone.
 */
export async function resetPassword(db: Db, input: { accountId: string; userId: string; token: string; newPassword: string }): Promise<void> {
  const passwordHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx.select({ id: authAccounts.id }).from(authAccounts).where(eq(authAccounts.id, input.accountId)).for('update');
    if (!(await takeResetToken(tx, input.token))) throw new ApiError(PASSWORD_RESET_LINK_INVALID, { cause: 'used or replaced meanwhile' });
    await tx.update(authAccounts).set({ passwordHash }).where(eq(authAccounts.id, input.accountId));
    await tx
      .update(authSessions)
      .set({ revokedAt: new Date(), revokeReason: 'password_reset' })
      .where(and(eq(authSessions.userId, input.userId), isNull(authSessions.revokedAt)));
  });
}

/** "Your password was changed", sent after a change or a reset. Pointless a day later. */
export function passwordChangedEmail(user: { email: string; locale: string }): EmailJob {
  const now = Date.now();
  return {
    template: 'password-changed',
    to: user.email,
    locale: emailLocale.catch('en').parse(user.locale),
    expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    params: { at: new Date(now).toISOString() },
  };
}

/**
 * For signing in: holds the password row until the transaction that makes the session ends, and
 * refuses if the password is no longer the one just checked. So a session made with the old password
 * either exists before a change revokes the others (and is revoked with them), or is never made.
 */
export async function holdCheckedPassword(tx: Tx, account: { id: string; passwordHash: string }): Promise<void> {
  const [row] = await tx.select({ passwordHash: authAccounts.passwordHash }).from(authAccounts).where(eq(authAccounts.id, account.id)).for('share');
  if (row?.passwordHash !== account.passwordHash) throw new ApiError(WRONG_EMAIL_OR_PASSWORD, { cause: 'the password changed while signing in' });
}
