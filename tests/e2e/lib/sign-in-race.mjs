// Forces the race "someone signs in with the old password while it is being changed".
import postgres from 'postgres';
import { call } from './api.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const outcome = (p) => p.then((value) => ({ value })).catch((error) => ({ error }));

/**
 * Holds the person's `users` row, so a sign-in stops just after it checked the password and before it
 * has a session; changes the password meanwhile; then lets go. Returns whether the old password's
 * sign-in ended with a session that still works (it must not).
 */
export async function oldPasswordSurvivesChange({ email, password, newPassword }) {
  const signedIn = await call('POST', '/auth/login', { body: { email, password } });
  const sql = postgres(process.env.DATABASE_URL ?? 'postgres://dmeet:dmeet@localhost:5432/dmeet', { max: 1 });
  try {
    let signIn, change;
    await sql.begin(async (tx) => {
      await tx`select id from users where email = ${email} for no key update`;
      signIn = outcome(call('POST', '/auth/login', { body: { email, password } }));
      await sleep(700);
      change = outcome(call('POST', '/me/password', { body: { currentPassword: password, newPassword }, token: signedIn.accessToken }));
      await sleep(700);
    });
    const [late, changed] = await Promise.all([signIn, change]);
    if (changed.error) throw changed.error;
    // The device that changed it stays signed in.
    await call('GET', '/me', { token: signedIn.accessToken });
    if (late.error) return false;
    return outcome(call('GET', '/me', { token: late.value.accessToken })).then((r) => !r.error);
  } finally {
    await sql.end();
  }
}
