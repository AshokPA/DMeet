import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { loginSchema, mailWorks, registerSchema, type AuthResponse, type RegistrationOptionsDto } from '@dmeet/contracts';
import { authAccounts, authSessions, orgInvitations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { clearRefreshCookie, createSession, REFRESH_COOKIE, rotateRefreshToken, setRefreshCookie, signAccessToken } from '../lib/auth.js';
import { fakeVerify, hashPassword, sha256, verifyPassword } from '../lib/crypto.js';
import { ACCOUNT_DEACTIVATED, ACCOUNT_EXISTS, ACCOUNT_NOT_ACTIVE, WRONG_EMAIL_OR_PASSWORD } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { joinWithInvitation } from '../lib/invitations.js';
import { readMailStatus } from '../lib/mail-status.js';
import { meResponse, memberships, pickOrg } from '../lib/me.js';
import { pgCode, UNIQUE_VIOLATION } from '../lib/org-scope.js';
import { clearPasswordTries, countPasswordTry } from '../lib/password-tries.js';
import { assertUncommonPassword, holdCheckedPassword, passwordAccount } from '../lib/passwords.js';
import { ensurePersonalWorkspace } from '../lib/personal-workspace.js';
import { registrationDecision } from '../lib/registration.js';

const authLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };
const accountExists = () => new ApiError(ACCOUNT_EXISTS);

export async function authRoutes(app: FastifyInstance, { db, valkey }: Deps) {
  /** Public: whether an account can be made without an invitation (the sign-up page shows "invitation needed"), and whether email works. */
  app.get(
    '/auth/options',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req) => ({ registration: config.registrationMode, email: mailWorks((await readMailStatus(valkey, req.log))?.state) }) satisfies RegistrationOptionsDto,
  );

  /**
   * Sign up from an invitation link (the only way, unless REGISTRATION_MODE=open). Always creates the
   * person's personal workspace, and joins the invitation's company; a Super admin invitation also
   * takes the owner seat and may set the company name.
   */
  app.post('/auth/register', { config: authLimit }, async (req, reply) => {
    const body = parse(registerSchema, req.body);
    const invitation = body.inviteToken ? ((await db.query.orgInvitations.findFirst({ where: eq(orgInvitations.tokenHash, sha256(body.inviteToken)) })) ?? null) : null;
    const decision = registrationDecision({ mode: config.registrationMode, hasToken: !!body.inviteToken, invitation, email: body.email, companyName: body.companyName });
    if (!decision.ok) throw new ApiError(decision.error, { params: decision.params });
    // Only after the invitation checks out, so this can't be used to find out which emails have accounts.
    const exists = await db.query.users.findFirst({ where: eq(users.email, body.email), columns: { id: true } });
    if (exists) throw accountExists();

    assertUncommonPassword(body.password, body.email);

    const passwordHash = await hashPassword(body.password);
    const { user, orgId, joined } = await db
      .transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email: body.email, displayName: body.displayName, emailVerifiedAt: invitation ? new Date() : null, locale: body.locale })
          .returning();
        await tx.insert(authAccounts).values({ userId: user!.id, provider: 'password', providerAccountId: body.email, passwordHash });
        // Everyone gets a personal workspace (their personal room lives there).
        const personalOrgId = await ensurePersonalWorkspace(tx, user!.id);
        const joined = invitation ? await joinWithInvitation(tx, invitation, user!.id, { companyName: body.companyName }) : null;
        const orgId = invitation?.orgId ?? personalOrgId;
        const [updated] = await tx.update(users).set({ lastActiveOrgId: orgId, lastLoginAt: new Date() }).where(eq(users.id, user!.id)).returning();
        return { user: updated!, orgId, joined };
      })
      .catch((err: unknown) => {
        // Two sign-ups with the same email at once.
        throw pgCode(err) === UNIQUE_VIOLATION ? accountExists() : err;
      });

    const session = await createSession(db, req, user.id, orgId);
    setRefreshCookie(reply, session.refreshToken);
    await audit(db, req, { orgId, actorUserId: user.id, action: invitation ? 'invitation.accepted' : 'user.registered', targetType: 'user', targetId: user.id });
    if (joined?.ownerClaimed)
      await audit(db, req, { orgId, actorUserId: user.id, action: 'org.owner_claimed', targetType: 'org', targetId: orgId, metadata: { nameChanged: joined.nameChanged } });
    const token = await signAccessToken(user.id, session.sessionId, orgId);
    const response: AuthResponse = { ...token, me: await meResponse(db, user, orgId) };
    return reply.code(201).send(response);
  });

  app.post('/auth/login', { config: authLimit }, async (req, reply) => {
    const body = parse(loginSchema, req.body);
    const tries = { valkey, req, email: body.email };
    await countPasswordTry(tries);
    const user = await db.query.users.findFirst({ where: eq(users.email, body.email) });
    const account = user ? await passwordAccount(db, user.id) : null;
    const ok = account ? await verifyPassword(account.passwordHash, body.password) : await fakeVerify();
    // One answer for both, so nobody can find out which emails have an account; the log says which.
    if (!user || !account || !ok) throw new ApiError(WRONG_EMAIL_OR_PASSWORD, { cause: user ? 'wrong password' : 'unknown email' });
    await clearPasswordTries(tries);
    if (user.status !== 'active') throw new ApiError(ACCOUNT_DEACTIVATED);

    const orgId = pickOrg(await memberships(db, user.id), user.lastActiveOrgId);
    const { updated, session } = await db.transaction(async (tx) => {
      await holdCheckedPassword(tx, account);
      const [updated] = await tx.update(users).set({ lastLoginAt: new Date(), lastActiveOrgId: orgId }).where(eq(users.id, user.id)).returning();
      return { updated, session: await createSession(tx, req, user.id, orgId) };
    });
    setRefreshCookie(reply, session.refreshToken);
    await audit(db, req, { orgId, actorUserId: user.id, action: 'user.signed_in', targetType: 'user', targetId: user.id });
    const token = await signAccessToken(user.id, session.sessionId, orgId);
    return { ...token, me: await meResponse(db, updated!, orgId) } satisfies AuthResponse;
  });

  /** New access token from the refresh cookie (rotates the cookie). */
  app.post('/auth/refresh', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    // No session cookie at all: a visitor who isn't signed in. 204, so browsers don't log an error.
    if (!req.cookies[REFRESH_COOKIE]) return reply.code(204).send();
    const { session, refreshToken } = await rotateRefreshToken(db, req.cookies[REFRESH_COOKIE]);
    const user = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
    if (!user || user.status !== 'active') throw new ApiError(ACCOUNT_NOT_ACTIVE);
    if (refreshToken) setRefreshCookie(reply, refreshToken);
    const orgId = pickOrg(await memberships(db, user.id), session.activeOrgId);
    const token = await signAccessToken(user.id, session.id, orgId);
    return { ...token, me: await meResponse(db, user, orgId) } satisfies AuthResponse;
  });

  app.post('/auth/logout', async (req, reply) => {
    const [sessionId] = (req.cookies[REFRESH_COOKIE] ?? '').split('.');
    if (sessionId && /^[0-9a-f-]{36}$/.test(sessionId)) {
      await db.update(authSessions).set({ revokedAt: new Date(), revokeReason: 'signed_out' }).where(eq(authSessions.id, sessionId));
    }
    clearRefreshCookie(reply);
    return reply.code(204).send();
  });
}
