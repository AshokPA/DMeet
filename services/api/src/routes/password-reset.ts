import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { forgotPasswordSchema, mailWorks, resetPasswordSchema } from '@dmeet/contracts';
import { EMAIL_UNAVAILABLE, PASSWORD_RESET_LINK_INVALID } from '@dmeet/core/errors';
import { findResetToken, RESET_LINK_MINUTES, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { ApiError, parse } from '../lib/errors.js';
import { readMailStatus } from '../lib/mail-status.js';
import { clearPasswordTries, mayAskForReset } from '../lib/password-tries.js';
import { assertUncommonPassword, passwordAccount, passwordChangedEmail, resetPassword } from '../lib/passwords.js';

/** Forgotten passwords: ask for a link by email, and use it. Both are for people who aren't signed in. */
export async function passwordResetRoutes(app: FastifyInstance, { db, valkey }: Deps) {
  /**
   * The same answer and the same work for every email: this route never looks the account up, the
   * worker does. An email that asked too often also gets 202, and no email.
   */
  app.post('/auth/password/forgot', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parse(forgotPasswordSchema, req.body);
    const status = await readMailStatus(valkey, req.log);
    if (!mailWorks(status?.state)) throw new ApiError(EMAIL_UNAVAILABLE, { cause: `email is ${status?.state ?? 'stopped'}` });
    if (await mayAskForReset({ valkey, req, email: body.email })) {
      const expiresAt = new Date(Date.now() + RESET_LINK_MINUTES * 60_000).toISOString();
      const queued = await valkey.queueEmail({ template: 'password-reset', to: body.email, locale: body.locale, expiresAt });
      if (!queued) throw new ApiError(EMAIL_UNAVAILABLE, { cause: 'the email could not be queued' });
    }
    return reply.code(202).send();
  });

  /** Sets a new password with the token from the link, and signs out every device. It doesn't sign in. */
  app.post('/auth/password/reset', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parse(resetPasswordSchema, req.body);
    // Before any password hashing, so guessed tokens cost nothing.
    const found = await findResetToken(db, body.token);
    if (!found) throw new ApiError(PASSWORD_RESET_LINK_INVALID, { cause: 'unknown, used, replaced or expired' });
    const user = await db.query.users.findFirst({ where: eq(users.id, found.userId) });
    const account = user?.status === 'active' ? await passwordAccount(db, user.id) : null;
    if (!user || !account) throw new ApiError(PASSWORD_RESET_LINK_INVALID, { cause: 'the account is not active or has no password' });
    assertUncommonPassword(body.newPassword, user.email);
    await resetPassword(db, { accountId: account.id, userId: user.id, token: body.token, newPassword: body.newPassword });
    await clearPasswordTries({ valkey, req, email: user.email });
    await audit(db, req, { orgId: user.lastActiveOrgId, actorUserId: user.id, action: 'user.password_reset', targetType: 'user', targetId: user.id });
    await valkey.queueEmail(passwordChangedEmail(user));
    return reply.code(204).send();
  });
}
