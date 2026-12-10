// Real meetings for the browser tests: only the DMeet API makes meetings (a made-up code is refused).
// Signs in as a fixed development account (made with the create-account script on first use, since
// accounts otherwise start from an invitation), whose personal workspace has the waiting room off by
// default, and creates meetings there.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Needs the DMeet API (API_URL, default http://localhost:4100/api/v1), PostgreSQL and Valkey.
export const API_URL = process.env.API_URL ?? 'http://localhost:4100/api/v1';
export const DEV_ACCOUNT = { email: 'e2e@dmeet.test', password: 'e2e-dev-password-1', displayName: 'Ashok' };

/** One API request; throws with `status` and `code` on an error answer. Waits out a rate limit (sign-in is 10 a minute). */
export async function call(method, path, { body, token } = {}, tries = 3) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429 && tries > 1) {
    const wait = Number(res.headers.get('retry-after')) || 20;
    await new Promise((r) => setTimeout(r, Math.min(wait, 60) * 1000 + 500));
    return call(method, path, { body, token }, tries - 1);
  }
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok)
    throw Object.assign(new Error(`${method} ${path}: ${res.status} ${json?.error?.code ?? ''} ${json?.error?.message ?? ''}`), {
      status: res.status,
      code: json?.error?.code,
      errorId: json?.error?.errorId,
      ref: json?.error?.ref,
      requestId: res.headers.get('x-request-id'),
    });
  return json;
}

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * Signs in, making the account first with `npm run create-account` (on a fresh database). That is
 * how accounts without an invitation come about (the first DMeet staff account, `staff: true`).
 * Returns the sign-in answer.
 */
export async function ensureAccount({ email, name, password, staff = false }) {
  try {
    return await call('POST', '/auth/login', { body: { email, password } });
  } catch (err) {
    if (err.status !== 401) throw err;
  }
  execFileSync('npm', ['run', 'create-account', '-w', '@dmeet/api', '--', email, '--name', name, ...(staff ? ['--staff'] : [])], {
    cwd: ROOT,
    env: { ...process.env, DMEET_ACCOUNT_PASSWORD: password },
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  return call('POST', '/auth/login', { body: { email, password } });
}

let account = null;
/** The development account, signed in, with its personal workspace active and the waiting room off there. */
export async function devAccount() {
  if (account) return account;
  let auth = await ensureAccount({ email: DEV_ACCOUNT.email, name: DEV_ACCOUNT.displayName, password: DEV_ACCOUNT.password });
  const personal = auth.me.memberships.find((m) => m.orgType === 'personal');
  if (!personal) throw new Error('the development account has no personal workspace');
  if (auth.me.activeOrgId !== personal.orgId) auth = await call('POST', '/session/org', { body: { orgId: personal.orgId }, token: auth.accessToken });
  await call('PATCH', `/orgs/${personal.orgId}`, { body: { meetingDefaults: { waitingRoom: false } }, token: auth.accessToken });
  account = { token: auth.accessToken, me: auth.me, orgId: personal.orgId };
  return account;
}

/** A meeting made by the development account. Returns the meeting (with `code`). */
export async function createMeeting({ type = 'instant', title = 'E2E meeting', settings, passcode } = {}) {
  const { token } = await devAccount();
  return call('POST', '/meetings', { body: { type, title, settings, passcode }, token });
}

/** A join ticket as the organizer (host). */
export async function hostTicket(code) {
  const { token } = await devAccount();
  return (await call('POST', `/meetings/by-code/${code}/join-ticket`, { body: {}, token })).ticket;
}

/** A join ticket for someone not signed in. */
export async function guestTicket(code, displayName) {
  return (await call('POST', `/meetings/by-code/${code}/join-ticket`, { body: { displayName } })).ticket;
}
