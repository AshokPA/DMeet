// End-to-end test of the portal (apps/web /app) against the running stack:
// invite-only sign-up (DMeet staff create the company, its Super admin accepts and names it, a member
// invitation, resending), role-based pages, scheduled and instant meetings,
// joining with a ticket, an abrupt drop, and Meeting Insights for that session; the personal room,
// a meeting for later, one room per person outside the company, and a company guest's own meetings;
// the Super admin seat, roles, staff permissions, meeting invitees and ownership transfer;
// passwords and email (email.portal.mjs, with its own API, worker and mail catcher).
// Needs: media server, DMeet server (:4000), DMeet API (:4100), worker, web dev server (:5173).
// Usage: npm run test:portal   (screenshots go to tests/e2e/shots/portal-*.png)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { axeProblems } from './a11y.mjs';
import { emailChecks } from './email.portal.mjs';
import { call, ensureAccount } from './lib/api.mjs';

const OUT = process.argv[2] ?? fileURLToPath(new URL('./shots', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.WEB_URL ?? 'http://localhost:5173';
const RUN = Date.now().toString(36);
const DOMAIN = `acme-${RUN}.test`;
const STAFF = { name: 'Sam Staff', email: `staff-${RUN}@dmeet.test`, password: 'staff-pass-123' };
const OWNER = { name: 'Olivia Owner', email: `owner@${DOMAIN}`, password: 'owner-pass-123' };
const MEMBER = { name: 'Max Member', email: `member-${RUN}@example.test`, password: 'member-pass-123' };
const GUEST = { name: 'Gus Guest', email: `guest-${RUN}@example.test`, password: 'guest-pass-123' };
const LEAD = { name: 'Lena Lead', email: `lead-${RUN}@example.test`, password: 'lead-pass-123' };
const NEWBIE = { name: 'Nia New', email: `new@${DOMAIN}`, password: 'new-pass-1234' };
const OUTSIDER = { name: 'Oscar Outside', email: `outsider-${RUN}@example.com`, password: 'far-from-the-office' };
const RESENT = { name: 'Rita Resent', email: `resent-${RUN}@example.test`, password: 'resent-pass-123' };
const COMPANY = `Acme ${RUN}`;
const results = [];
const users = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (id) => `[data-testid="${id}"]`;
/** 200, or "<status> <code>" for an error answer. */
/** '403 invitation-required 10102': the status, the legacy code and the error id of a refusal. */
const status = (p) => p.then(() => 200).catch((e) => `${e.status} ${e.code} ${e.errorId}`);
const tokenOf = (link) => link.split('/').pop();
const local = (link) => link.replace(/^https?:\/\/[^/]+/, BASE);

async function browser(name) {
  const b = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });
  await b.defaultBrowserContext().overridePermissions(BASE, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  const page = await b.newPage();
  await page.setViewport({ width: 1366, height: 860 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.evaluateOnNewDocument(
    () =>
      localStorage.getItem('dmeet.preferences') ||
      localStorage.setItem(
        'dmeet.preferences',
        JSON.stringify({
          state: { theme: 'light', language: 'en', displayName: '', micEnabled: true, cameraEnabled: true, microphoneId: '', cameraId: '', speakerId: '' },
          version: 1,
        }),
      ),
  );
  const u = { name, browser: b, page, errors };
  users.push(u);
  return u;
}
const waitFor = async (u, fn, arg, timeout = 15000) => {
  try {
    await u.page.waitForFunction(fn, { timeout, polling: 200 }, arg);
    return true;
  } catch {
    return false;
  }
};
const has = (u, sel, timeout = 15000) => waitFor(u, (s) => !!document.querySelector(s), sel, timeout);
const text = (u, sel) => u.page.$eval(sel, (e) => e.textContent ?? '').catch(() => '');
const type = async (u, sel, value) => {
  await u.page.waitForSelector(sel);
  await u.page.click(sel, { count: 3 });
  await u.page.type(sel, value);
};
// fullPage: false for short right-to-left pages, which a full-page capture draws shifted.
const shot = (u, file, fullPage = true) => u.page.screenshot({ path: `${OUT}/portal-${file}.png`, fullPage });
const path = (u) => new URL(u.page.url()).pathname;
/** Waits until entry animations finish (axe measures colours as drawn, mid-fade too). */
const settled = (u) => waitFor(u, () => document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity || a.playState !== 'running'), null, 5000);
const setPreference = (u, key, value) =>
  u.page.evaluate(
    (k, v) => {
      const p = JSON.parse(localStorage.getItem('dmeet.preferences'));
      p.state[k] = v;
      localStorage.setItem('dmeet.preferences', JSON.stringify(p));
    },
    key,
    value,
  );

try {
  // ------------------------------------------------------------ nobody signs up without an invitation
  {
    const v = await browser('visitor');
    await v.page.goto(`${BASE}/register`);
    check('Sign-up without an invitation says one is needed', (await has(v, $('register-invite-only'))) && !(await v.page.$($('register-email'))));
    await settled(v);
    await shot(v, 'register-invite-only');
    const problems = await axeProblems(v.page);
    check('Invite-only sign-up: no serious accessibility problems', !problems, problems);
    await v.page.goto(`${BASE}/login`);
    check('Sign-in has no "create account" link, only the invitation hint', (await has(v, $('login-invite-hint'))) && !(await v.page.$('a[href^="/register"]')));
    await v.browser.close();
    users.splice(users.indexOf(v), 1);
  }
  check(
    'Registering without a token is refused (403 invitation-required 10102)',
    (await status(call('POST', '/auth/register', { body: { displayName: 'No Invite', email: `noinvite-${RUN}@example.test`, password: 'no-invite-pass' } }))) ===
      '403 invitation-required 10102',
  );
  check('POST /orgs is gone (404)', (await status(call('POST', '/orgs', { body: { name: 'Nope Inc' } }))).startsWith('404'));

  // ------------------------------------------------------------ DMeet staff create the company
  const staffAuth = await ensureAccount({ email: STAFF.email, name: STAFF.name, password: STAFF.password, staff: true });
  const asStaff = { token: staffAuth.accessToken };
  check('The CLI staff account has platform.manage', staffAuth.me.permissions.includes('platform.manage'));
  const staff = await browser('staff');
  await staff.page.goto(`${BASE}/login?redirect=%2Fapp%2Fplatform`);
  await type(staff, $('login-email'), STAFF.email);
  await type(staff, $('login-password'), STAFF.password);
  await staff.page.click($('login-submit'));
  await staff.page.waitForSelector($('platform-new-company'));
  await staff.page.click($('platform-new-company'));
  await type(staff, $('platform-company-name'), `${COMPANY} draft`);
  await type(staff, $('platform-owner-email'), OWNER.email);
  await staff.page.click($('platform-create-submit'));
  check('Staff get the Super admin link', await has(staff, $('platform-invite-link')));
  const firstOwnerLink = await staff.page.$eval($('platform-invite-link'), (e) => e.value);
  await settled(staff);
  await shot(staff, 'platform-new-company-link', false);
  await staff.page.keyboard.press('Escape');
  const draftRow = `[data-testid="platform-org-row"][data-org="${COMPANY} draft"]`;
  check(
    'The new company waits for its Super admin',
    await waitFor(staff, (s) => document.querySelector(`${s} [data-testid="platform-owner-status"]`)?.dataset.status === 'pending', draftRow),
  );
  for (const [theme, language, file] of [
    ['light', 'en', 'platform-new-company'],
    ['dark', 'en', 'platform-new-company-dark'],
    ['light', 'ar', 'platform-new-company-ar'],
  ]) {
    await setPreference(staff, 'theme', theme);
    await setPreference(staff, 'language', language);
    await staff.page.reload();
    await staff.page.waitForSelector(draftRow);
    await settled(staff);
    await shot(staff, file, language !== 'ar');
    const problems = await axeProblems(staff.page);
    check(`Platform (${theme}, ${language}): no serious accessibility problems`, !problems, problems);
  }
  await setPreference(staff, 'theme', 'light');
  await setPreference(staff, 'language', 'en');
  const draft = (await call('GET', '/platform/orgs?limit=100', asStaff)).items.find((o) => o.name === `${COMPANY} draft`);
  check('It has no owner and can still be re-invited', draft?.ownerless === true && draft.claimable === true && draft.ownerInvitation?.email === OWNER.email);

  // Staff send a new link: the first one stops working.
  const resentOwner = await call('POST', `/platform/companies/${draft.id}/owner-invitation`, { body: { email: OWNER.email }, ...asStaff });
  check('The first Super admin link is now revoked', (await call('GET', `/invitations/${tokenOf(firstOwnerLink)}`)).status === 'revoked');

  // ------------------------------------------------------------ the Super admin accepts and names the company
  const owner = await browser('owner');
  await owner.page.goto(local(firstOwnerLink));
  check('The old link explains it was replaced', await waitFor(owner, () => document.querySelector('[data-testid="invite-invalid"]')?.dataset.reason === 'revoked'));
  await shot(owner, 'invite-revoked');
  await owner.page.goto(local(resentOwner.link));
  check('The invitation says it is for the Super admin', await has(owner, $('invite-owner-badge')));
  await owner.page.click($('invite-register'));
  check('Sign-up shows the Super admin badge', await has(owner, $('register-owner-badge')));
  check(
    'The company name is prefilled with what staff entered',
    await waitFor(owner, (n) => document.querySelector('[data-testid="register-company-name"]')?.value === n, `${COMPANY} draft`),
  );
  await type(owner, $('register-company-name'), COMPANY);
  await type(owner, $('register-name'), OWNER.name);
  await type(owner, $('register-password'), OWNER.password);
  await settled(owner);
  await shot(owner, 'register-owner');
  await owner.page.click($('register-submit'));
  check('Owner lands on Meetings after sign-up', await has(owner, $('meetings-page')), path(owner));
  check('Owner role shown as Super admin', (await text(owner, $('my-role'))) === 'Super admin');
  const ownerNav = await owner.page.$$eval('[data-testid^="nav-"]', (els) => els.map((e) => e.getAttribute('data-testid')));
  check(
    'Owner sees admin pages',
    ['nav-meetings', 'nav-insights', 'nav-people', 'nav-company', 'nav-audit', 'nav-profile'].every((n) => ownerNav.includes(n)),
    ownerNav.join(','),
  );
  check('Owner does not see Platform', !ownerNav.includes('nav-platform'));

  // ------------------------------------------------------------ schedule a meeting with a passcode
  await owner.page.click($('schedule-meeting'));
  await type(owner, $('meeting-title'), 'Quarterly planning');
  await type(owner, $('meeting-passcode'), 'abc123');
  check('Meeting options are shown open on create', await has(owner, $('meeting-options')));
  await shot(owner, 'schedule-dialog');
  await owner.page.click($('meeting-save'));
  check(
    'Scheduled meeting appears in the list',
    await waitFor(owner, () => [...document.querySelectorAll('[data-testid="meeting-card"]')].some((c) => c.textContent.includes('Quarterly planning'))),
  );
  await owner.page.evaluate(() => [...document.querySelectorAll('[data-testid="meeting-card"] a')].find((a) => a.textContent.includes('Quarterly planning')).click());
  check('Meeting detail opens', await has(owner, $('meeting-code')));
  const scheduledCode = (await text(owner, $('meeting-code'))).trim();
  await shot(owner, 'meeting-detail');

  // ------------------------------------------------------------ a stranger needs the passcode
  const guest = await browser('guest');
  await guest.page.goto(`${BASE}/${scheduledCode}`);
  check('Guest sees the company meeting title', await waitFor(guest, () => document.querySelector('[data-testid="meeting-preview"]')?.textContent.includes('Quarterly planning')));
  check('Guest is asked for the passcode', await has(guest, $('meeting-passcode-input')));
  await type(guest, $('display-name'), 'Gina Guest');
  await type(guest, $('meeting-passcode-input'), 'wrong1');
  // The ref under the error is the API's x-request-id of the refused /join-ticket answer.
  let ticketRequestId = null;
  guest.page.on('response', (r) => {
    if (r.url().includes('/join-ticket') && r.status() >= 400) ticketRequestId = r.headers()['x-request-id'] ?? null;
  });
  await guest.page.click($('join-button'));
  check('Wrong passcode is refused', await waitFor(guest, () => /passcode is not right/.test(document.querySelector('[data-testid="access-error"]')?.textContent ?? '')));
  check(
    'The passcode error shows Error 20107 with the request ref',
    await waitFor(guest, () => {
      const el = document.querySelector('[data-testid="access-error"] [data-testid="error-ref"]');
      return el?.getAttribute('data-error-id') === '20107' && /^[0-9A-HJKMNP-TV-Z]{10}$/.test(el.getAttribute('data-ref') ?? '');
    }),
  );
  {
    const shown = await guest.page.$eval('[data-testid="access-error"] [data-testid="error-ref"]', (el) => el.getAttribute('data-ref')).catch(() => null);
    check('The shown ref is the x-request-id of the refused request', !!shown && shown === ticketRequestId, `${shown} vs ${ticketRequestId}`);
  }
  await shot(guest, 'passcode-error-ref');
  // The refused passcode is a 403 the browser logs; that's expected here.
  await guest.browser.close();
  users.splice(users.indexOf(guest), 1);

  // ------------------------------------------------------------ invite a member
  await owner.page.click($('nav-people'));
  await owner.page.waitForSelector($('invite-button'));
  await owner.page.click($('invite-button'));
  await type(owner, $('invite-email'), MEMBER.email);
  await owner.page.click($('invite-submit'));
  check('Invitation link created', await has(owner, $('invite-link')));
  const inviteLink = await owner.page.$eval($('invite-link'), (e) => e.value);
  await owner.page.keyboard.press('Escape');
  check('Pending invitation listed', await has(owner, $('invitation-row')));

  const member = await browser('member');
  await member.page.goto(local(inviteLink));
  await member.page.waitForSelector($('invite-register'));
  await member.page.click($('invite-register'));
  await type(member, $('register-name'), MEMBER.name);
  check('Invited email is prefilled', await waitFor(member, (e) => document.querySelector('[data-testid="register-email"]')?.value === e, MEMBER.email));
  check('A member invitation has no company field', !(await member.page.$($('register-company-name'))) && !(await member.page.$($('register-company'))));
  await type(member, $('register-password'), MEMBER.password);
  await member.page.click($('register-submit'));
  check('Member lands in the portal', await has(member, $('meetings-page')));
  check('Member is in the company', (await text(member, $('active-company'))).includes(COMPANY) || (await member.page.$($('company-switcher'))) !== null);
  check('Member role shown as Employee', (await text(member, $('my-role'))) === 'Employee');
  const memberNav = await member.page.$$eval('[data-testid^="nav-"]', (els) => els.map((e) => e.getAttribute('data-testid')));
  check(
    'Member sees Meetings, Insights, People',
    ['nav-meetings', 'nav-insights', 'nav-people'].every((n) => memberNav.includes(n)),
    memberNav.join(','),
  );
  check('Member does not see Company or Audit', !memberNav.includes('nav-company') && !memberNav.includes('nav-audit'));
  await member.page.goto(`${BASE}/app/audit`);
  check('Member opening Audit directly is refused', await has(member, $('no-access')));
  await member.page.goto(`${BASE}/app/meetings`);
  await member.page.waitForSelector($('meetings-page'));

  await owner.page.goto(`${BASE}/app/people`);
  check('Member listed in People', await waitFor(owner, (e) => document.querySelector('[data-testid="members-table"]')?.textContent.includes(e), MEMBER.email));

  // ------------------------------------------------------------ resending an invitation
  await owner.page.click($('invite-button'));
  await type(owner, $('invite-email'), RESENT.email);
  await owner.page.click($('invite-submit'));
  await owner.page.waitForSelector($('invite-link'));
  const firstResentLink = await owner.page.$eval($('invite-link'), (e) => e.value);
  await owner.page.keyboard.press('Escape');
  const resentRow = `[data-testid="invitation-row"][data-email="${RESENT.email}"]`;
  await owner.page.waitForSelector(`${resentRow} ${$('invitation-resend')}`);
  await owner.page.click(`${resentRow} ${$('invitation-resend')}`);
  check(
    'Resend shows a new link',
    await waitFor(owner, (old) => !!document.querySelector('[data-testid="invite-link"]') && document.querySelector('[data-testid="invite-link"]').value !== old, firstResentLink),
  );
  const newResentLink = await owner.page.$eval($('invite-link'), (e) => e.value);
  await owner.page.keyboard.press('Escape');
  check('The old link is revoked', (await call('GET', `/invitations/${tokenOf(firstResentLink)}`)).status === 'revoked');
  check('The pending invitation shows when it expires', /in|tomorrow/i.test(await text(owner, `${resentRow} td:nth-child(3)`)));
  const resentAuth = await call('POST', '/auth/register', {
    body: { displayName: RESENT.name, email: RESENT.email, password: RESENT.password, inviteToken: tokenOf(newResentLink) },
  });
  check(
    'The new link registers',
    resentAuth.me.memberships.some((m) => m.orgName === COMPANY),
  );
  await shot(owner, 'people');
  {
    const problems = await axeProblems(owner.page);
    check('People: no serious accessibility problems', !problems, problems);
  }

  // ------------------------------------------------------------ instant meeting, member joins with a ticket
  await owner.page.goto(`${BASE}/app/meetings`);
  await owner.page.waitForSelector($('start-instant'));
  await owner.page.click($('start-instant'));
  check('Instant meeting opens the pre-join screen', await has(owner, $('join-button')));
  const code = path(owner).slice(1);
  check('Pre-join shows the company meeting', await waitFor(owner, () => document.querySelector('[data-testid="meeting-preview"]')?.textContent.includes('Olivia Owner')));
  check(
    'Name comes from the account',
    await waitFor(owner, (n) => document.querySelector('[data-testid="display-name"]')?.value === n && document.querySelector('[data-testid="display-name"]').readOnly, OWNER.name),
  );
  await owner.page.goto(`${BASE}/${code}?debug=true`);
  await owner.page.waitForSelector($('join-button'));
  await sleep(500);
  await owner.page.click($('join-button'));
  check('Owner joins the instant meeting', await waitFor(owner, () => window.meeting?.state === 'joined', null, 30000));
  check('Owner is the host', await waitFor(owner, () => window.meeting?.local?.role === 'host'));

  await member.page.goto(`${BASE}/${code}?debug=true`);
  await member.page.waitForSelector($('join-button'));
  await sleep(500);
  await member.page.click($('join-button'));
  check('Member joins straight in (company skips the waiting room)', await waitFor(member, () => window.meeting?.state === 'joined', null, 30000));
  check('Member joins with the account name', await waitFor(owner, (n) => window.meeting?.participants?.some((p) => p.displayName === n), MEMBER.name));
  await sleep(4000);

  // ------------------------------------------------------------ the member's app dies
  member.browser.process()?.kill('SIGKILL');
  users.splice(users.indexOf(member), 1);
  await sleep(3000);
  await owner.page.evaluate(() => window.meeting.leave());
  await sleep(1500);

  // ------------------------------------------------------------ insights
  await owner.page.goto(`${BASE}/app/insights`);
  check('Session listed in Insights', await waitFor(owner, () => document.querySelectorAll('[data-testid="session-row"]').length > 0, null, 30000));
  await owner.page.evaluate(() => [...document.querySelectorAll('[data-testid="session-row"] a')].find((a) => a.textContent.includes('Olivia'))?.click());
  check('Session detail opens', await has(owner, $('participants-table')));
  check('Both people in the attendance', await waitFor(owner, () => document.querySelectorAll('[data-testid="participant-insight-row"]').length === 2, null, 20000));
  let incident = false;
  for (let i = 0; i < 8 && !incident; i++) {
    incident = await waitFor(owner, () => [...document.querySelectorAll('[data-testid="incident-card"]')].some((c) => c.dataset.cause === 'client_network'), null, 8000);
    if (!incident) await owner.page.reload();
  }
  check('The drop is explained as a network problem', incident);
  await shot(owner, 'session-detail');
  {
    const problems = await axeProblems(owner.page);
    check('Session detail: no serious accessibility problems', !problems, problems);
  }

  // ------------------------------------------------------------ personal room (one per person, in their workspace)
  await owner.page.goto(`${BASE}/app/meetings`);
  check(
    'Personal room card shows a code',
    await waitFor(owner, () => /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(document.querySelector('[data-testid="personal-room-code"]')?.textContent ?? '')),
  );
  const roomCode = (await text(owner, $('personal-room-code'))).trim();
  await owner.page.click($('personal-room-copy'));
  check('Copy puts the room link on the clipboard', await waitFor(owner, (c) => navigator.clipboard.readText().then((x) => x.endsWith(`/${c}`)), roomCode, 5000));
  check('A personal room has no delete', !(await owner.page.$(`${$('personal-room-card')} ${$('cancel-meeting')}`)));
  await owner.page.click($('personal-room-edit'));
  check('Room settings open with the full options', await has(owner, `${$('meeting-setup')} ${$('meeting-options')}`));
  check(
    'No "company only" choice for a personal room',
    await waitFor(owner, () => ![...document.querySelectorAll('[data-testid="option-whoCanJoin"] option')].some((o) => o.value === 'company')),
  );
  await shot(owner, 'personal-room-edit');
  await owner.page.keyboard.press('Escape');
  await owner.page.goto(`${BASE}/${roomCode}?debug=true`);
  await owner.page.waitForSelector($('join-button'));
  await sleep(500);
  await owner.page.click($('join-button'));
  check('Owner starts the personal room as host', await waitFor(owner, () => window.meeting?.state === 'joined' && window.meeting.local?.role === 'host', null, 30000));
  {
    const knock = await browser('room-guest');
    await knock.page.goto(`${BASE}/${roomCode}?debug=true`);
    await type(knock, $('display-name'), 'Kim Knock');
    await knock.page.click($('join-button'));
    check('A guest knocks (waiting room on by default)', await waitFor(knock, () => window.meeting?.state === 'waiting', null, 20000));
    await waitFor(owner, () => window.meeting.waitingRoom.length > 0);
    await owner.page.evaluate(() => window.meeting.admit(window.meeting.waitingRoom[0].id));
    check('The owner admits the guest', await waitFor(knock, () => window.meeting?.state === 'joined', null, 20000));
    await knock.browser.close();
    users.splice(users.indexOf(knock), 1);
  }
  await owner.page.evaluate(() => window.meeting.leave());
  await owner.page.goto(`${BASE}/app/meetings`);
  await owner.page.waitForSelector($('personal-room-regenerate'));
  await owner.page.click($('personal-room-regenerate'));
  await owner.page.waitForSelector($('confirm-regenerate'));
  await owner.page.click($('confirm-regenerate'));
  check('Regenerate gives a new code', await waitFor(owner, (old) => (document.querySelector('[data-testid="personal-room-code"]')?.textContent ?? old) !== old, roomCode));
  const newRoomCode = (await text(owner, $('personal-room-code'))).trim();
  {
    const g = await browser('old-link');
    await g.page.goto(`${BASE}/${roomCode}`);
    check('The old room link says "No such meeting"', await waitFor(g, () => document.querySelector('[data-testid="unavailable-title"]')?.dataset.reason === 'not-found'));
    await shot(g, 'room-old-link');
    await g.page.goto(`${BASE}/${newRoomCode}`);
    check('The new room link opens the pre-join', await has(g, $('join-button')));
    await g.browser.close();
    users.splice(users.indexOf(g), 1);
  }

  // ------------------------------------------------------------ a meeting for later, from the home page
  await owner.page.goto(BASE);
  await owner.page.waitForSelector(`button${$('new-meeting')}`);
  await owner.page.click($('new-meeting'));
  await owner.page.waitForSelector($('new-later'));
  await owner.page.click($('new-later'));
  check('"Create a meeting for later" shows the full options', await has(owner, `${$('meeting-setup')} ${$('meeting-options')}`));
  await type(owner, $('setup-title'), 'Design review');
  await type(owner, $('meeting-passcode'), 'later7');
  await owner.page.click($('option-chat'));
  await shot(owner, 'later-dialog');
  await owner.page.click($('setup-submit'));
  check('The link is shown', await has(owner, $('later-link')));
  const laterLink = await owner.page.$eval($('later-link'), (e) => e.value);
  {
    const g = await browser('later-guest');
    await g.page.goto(`${laterLink.replace(/^https?:\/\/[^/]+/, BASE)}?debug=true`);
    check('The guest is asked for the passcode', await has(g, $('meeting-passcode-input')));
    await type(g, $('display-name'), 'Lee Later');
    await type(g, $('meeting-passcode-input'), 'later7');
    await g.page.click($('join-button'));
    check('The guest joins with the passcode', await waitFor(g, () => window.meeting?.state === 'joined', null, 30000));
    check('Chat is off in the room', await waitFor(g, () => window.meeting.info?.features?.chat === false));
    await g.page.evaluate(() => window.meeting.leave());
    await g.browser.close();
    users.splice(users.indexOf(g), 1);
  }

  // ------------------------------------------------------------ one room per person, outside the company
  const ownerAuth = await call('POST', '/auth/login', { body: { email: OWNER.email, password: OWNER.password } });
  const orgId = ownerAuth.me.activeOrgId;
  check('The company carries the name the Super admin chose', (await call('GET', `/orgs/${orgId}`, { token: ownerAuth.accessToken })).name === COMPANY);
  const claimed = (await call('GET', '/platform/orgs?limit=100', asStaff)).items.find((o) => o.id === orgId);
  {
    const log = (await call('GET', `/orgs/${orgId}/audit-log?limit=100`, { token: ownerAuth.accessToken })).items.map((e) => e.action);
    check('The audit log has the staff create and the Super admin claim', log.includes('org.created_by_staff') && log.includes('org.owner_claimed'), log.slice(-5).join(','));
  }
  check('Platform shows the Super admin, and staff can no longer re-invite', claimed?.ownerName === OWNER.name && claimed.claimable === false, JSON.stringify(claimed));
  check(
    'Staff resending after the claim get 409 (14001)',
    (await status(call('POST', `/platform/companies/${orgId}/owner-invitation`, { body: { email: OUTSIDER.email }, ...asStaff }))) === '409 conflict 14001',
  );
  {
    const probe = await call('POST', `/orgs/${orgId}/invitations`, { body: { email: `probe-${RUN}@example.test` }, token: ownerAuth.accessToken });
    check(
      'A member invitation with a company name is refused (400 invalid-request 10103)',
      (await status(
        call('POST', '/auth/register', {
          body: { displayName: 'Probe', email: `probe-${RUN}@example.test`, password: 'probe-pass-123', inviteToken: tokenOf(probe.link), companyName: 'Hijack Inc' },
        }),
      )) === '400 invalid-request 10103',
    );
    check('A member invitation lasts 48 hours', Math.abs(Date.parse(probe.expiresAt) - Date.parse(probe.createdAt) - 48 * 3_600_000) < 5000);
  }
  const memberAuth = await call('POST', '/auth/login', { body: { email: MEMBER.email, password: MEMBER.password } });
  check(
    'The invited member has a personal workspace',
    memberAuth.me.memberships.some((m) => m.orgType === 'personal' && m.isOwner),
  );
  const memberRoom = await call('GET', '/me/personal-room', { token: memberAuth.accessToken });
  const personalOrg = memberAuth.me.memberships.find((m) => m.orgType === 'personal').orgId;
  check('The member room lives in their personal workspace', memberRoom.orgId === personalOrg && memberRoom.orgId !== orgId);
  const switched = await call('POST', '/session/org', { body: { orgId: personalOrg }, token: memberAuth.accessToken });
  check('The same room in "My workspace"', (await call('GET', '/me/personal-room', { token: switched.accessToken })).code === memberRoom.code);
  const all = await call('GET', '/meetings?scope=all&all=true&limit=100', { token: ownerAuth.accessToken });
  check("The company doesn't list the member's room", !all.items.some((m) => m.code === memberRoom.code || m.type === 'personal_room'));
  const auditPage = await call('GET', `/orgs/${orgId}/audit-log?limit=100`, { token: ownerAuth.accessToken });
  check("The company audit log doesn't see personal rooms", !auditPage.items.some((e) => e.targetId === memberRoom.id || e.targetId === roomCode));
  const companySessions = await call('GET', '/insights/sessions?limit=100', { token: ownerAuth.accessToken });
  check("Company Insights don't include personal-room sessions", !companySessions.items.some((s) => s.code === roomCode || s.code === newRoomCode || s.code === memberRoom.code));
  const ownerMeetingErr = await call('GET', `/meetings/${memberRoom.id}`, { token: ownerAuth.accessToken }).catch((e) => e.status);
  check("A company admin can't open a member's room (404)", ownerMeetingErr === 404);

  // Deactivated in the company: the personal room still works.
  const members = await call('GET', `/orgs/${orgId}/members`, { token: ownerAuth.accessToken });
  const memberRow = members.items.find((m) => m.email === MEMBER.email);
  await call('PATCH', `/orgs/${orgId}/members/${memberRow.id}`, { body: { status: 'deactivated' }, token: ownerAuth.accessToken });
  check('Deactivated, the member still has their room', (await call('GET', '/me/personal-room', { token: switched.accessToken })).code === memberRoom.code);
  {
    const g = await browser('deactivated-room-guest');
    await g.page.goto(`${BASE}/${memberRoom.code}`);
    check("A guest opens the deactivated member's room link", await has(g, $('join-button')));
    await g.browser.close();
    users.splice(users.indexOf(g), 1);
  }

  // A company guest can't create meetings there, but can in their own workspace.
  // A company guest is a custom role with no permissions (what migration 0003 makes of an old guest).
  const guestRole = await call('POST', `/orgs/${orgId}/roles`, { body: { name: 'Guest', permissions: [] }, token: ownerAuth.accessToken });
  const guestInvite = await call('POST', `/orgs/${orgId}/invitations`, { body: { email: GUEST.email, roleId: guestRole.id }, token: ownerAuth.accessToken });
  const guestAuth = await call('POST', '/auth/register', {
    body: { displayName: GUEST.name, email: GUEST.email, password: GUEST.password, inviteToken: guestInvite.link.split('/').pop() },
  });
  await call('POST', '/session/org', { body: { orgId }, token: guestAuth.accessToken });
  {
    const g = await browser('company-guest');
    await g.page.goto(`${BASE}/login?redirect=%2F`);
    await type(g, $('login-email'), GUEST.email);
    await type(g, $('login-password'), GUEST.password);
    await g.page.click($('login-submit'));
    await g.page.waitForSelector(`button${$('new-meeting')}`);
    await g.page.click($('new-meeting'));
    check(
      'A company guest is offered meetings "in your workspace"',
      await waitFor(g, () => /workspace/i.test(document.querySelector('[data-testid="new-instant"]')?.textContent ?? '')),
    );
    await g.page.click($('new-instant'));
    check('The company guest starts an instant meeting', await has(g, $('join-button')));
    const guestCode = path(g).slice(1);
    const preview = await call('GET', `/meetings/by-code/${guestCode}`);
    check('It is made in their personal workspace', /workspace/.test(preview.orgName) && preview.orgName !== COMPANY, preview.orgName);
    await g.page.goto(`${BASE}/app/meetings`);
    check('The company guest sees the Meetings tab', await has(g, $('nav-meetings')));
    check('The company guest is shown as "Guest"', await waitFor(g, () => document.querySelector('[data-testid="my-role"]')?.textContent === 'Guest'));
    check('Their meeting list loads', await has(g, `${$('meeting-list')}, ${$('empty-state')}`));
    const guestNav = await g.page.$$eval('[data-testid^="nav-"]', (els) => els.map((e) => e.getAttribute('data-testid')));
    check('The company guest has no People tab', !guestNav.includes('nav-people'), guestNav.join(','));
    await g.browser.close();
    users.splice(users.indexOf(g), 1);
  }

  // ------------------------------------------------------------ the Super admin seat and roles
  const asOwner = { token: ownerAuth.accessToken };
  await call('PATCH', `/orgs/${orgId}/members/${memberRow.id}`, { body: { status: 'active' }, ...asOwner });
  await owner.page.goto(`${BASE}/app/people`);
  const ownerRow = `[data-testid="member-row"][data-email="${OWNER.email}"]`;
  check('People shows the Super admin badge on the owner', await has(owner, `${ownerRow} ${$('owner-badge')}`));
  check('The owner row has no role menu', !(await owner.page.$(`${ownerRow} ${$('member-actions')}`)));

  await owner.page.goto(`${BASE}/app/roles`);
  check('Roles page opens', await has(owner, $('roles-page')));
  check('Admin is locked', await has(owner, `[data-role-key="admin"] ${$('role-locked')}`));
  check('Admin has no edit or delete', !(await owner.page.$(`[data-role-key="admin"] ${$('role-edit')}`)) && !(await owner.page.$(`[data-role-key="admin"] ${$('role-delete')}`)));
  check(
    'Employee is there and editable, not deletable',
    !!(await owner.page.$(`[data-role-key="employee"] ${$('role-edit')}`)) && !(await owner.page.$(`[data-role-key="employee"] ${$('role-delete')}`)),
  );
  await owner.page.click($('role-new'));
  await type(owner, $('role-name'), 'Team lead');
  await owner.page.click($('role-perm-meetings.create'));
  await owner.page.click($('role-perm-insights.view_all'));
  await shot(owner, 'role-dialog');
  await owner.page.click($('role-save'));
  check('"Team lead" is created', await has(owner, '[data-role-name="Team lead"]'));
  const roles = await call('GET', `/orgs/${orgId}/roles`, asOwner);
  const lead = roles.find((r) => r.name === 'Team lead');
  const employeeRole = roles.find((r) => r.key === 'employee');
  check('"Team lead" has exactly the two permissions', lead?.permissions.slice().sort().join(',') === 'insights.view_all,meetings.create', lead?.permissions.join(','));
  for (const [theme, file] of [
    ['light', 'roles'],
    ['dark', 'roles-dark'],
  ]) {
    await setPreference(owner, 'theme', theme);
    await owner.page.reload();
    await owner.page.waitForSelector('[data-role-name="Team lead"]');
    await settled(owner);
    await shot(owner, file);
    const problems = await axeProblems(owner.page);
    check(`Roles (${theme}): no serious accessibility problems`, !problems, problems);
  }
  await setPreference(owner, 'theme', 'light');

  // The owner makes the member an Admin from People.
  await owner.page.goto(`${BASE}/app/people`);
  const memberSel = `[data-testid="member-row"][data-email="${MEMBER.email}"]`;
  await owner.page.waitForSelector(`${memberSel} ${$('member-actions')}`);
  await owner.page.click(`${memberSel} ${$('member-actions')}`);
  await owner.page.waitForSelector($('member-role-option-admin'));
  await owner.page.click($('member-role-option-admin'));
  check('The member is now an Admin', await waitFor(owner, (s) => document.querySelector(`${s} [data-testid="member-role"]`)?.textContent === 'Admin', memberSel));
  // Signing in through the API with the company chosen makes it the member's active company.
  let memberAdmin = await call('POST', '/auth/login', { body: { email: MEMBER.email, password: MEMBER.password } });
  if (memberAdmin.me.activeOrgId !== orgId) memberAdmin = await call('POST', '/session/org', { body: { orgId }, token: memberAdmin.accessToken });
  {
    const m = await browser('member-admin');
    await m.page.goto(`${BASE}/login?redirect=%2Fapp%2Fmeetings`);
    await type(m, $('login-email'), MEMBER.email);
    await type(m, $('login-password'), MEMBER.password);
    await m.page.click($('login-submit'));
    await m.page.waitForSelector($('meetings-page'));
    const nav = await m.page.$$eval('[data-testid^="nav-"]', (els) => els.map((e) => e.getAttribute('data-testid')));
    check(
      'The new Admin sees Roles, Company and Audit',
      ['nav-roles', 'nav-company', 'nav-audit'].every((n) => nav.includes(n)),
      nav.join(','),
    );
    await m.browser.close();
    users.splice(users.indexOf(m), 1);
  }
  const ownerMember = (await call('GET', `/orgs/${orgId}/members?q=${encodeURIComponent('Olivia')}`, asOwner)).items.find((m) => m.isOwner);
  check(
    "An Admin can't change the Super admin's role (403)",
    (await status(call('PATCH', `/orgs/${orgId}/members/${ownerMember.id}`, { body: { roleId: employeeRole.id }, token: memberAdmin.accessToken }))) === '403 forbidden 11104',
  );
  check(
    'Only the Super admin can transfer the seat (403)',
    (await status(call('POST', `/orgs/${orgId}/owner/transfer`, { body: { memberId: memberRow.id, password: MEMBER.password }, token: memberAdmin.accessToken }))) ===
      '403 forbidden 11106',
  );

  // Someone holding "Team lead" (no roles.manage) can't make roles; the role can't go while held.
  const leadInvite = await call('POST', `/orgs/${orgId}/invitations`, { body: { email: LEAD.email, roleId: lead.id }, ...asOwner });
  const leadAuth = await call('POST', '/auth/register', {
    body: { displayName: LEAD.name, email: LEAD.email, password: LEAD.password, inviteToken: leadInvite.link.split('/').pop() },
  });
  const leadToken = leadAuth.me.activeOrgId === orgId ? leadAuth.accessToken : (await call('POST', '/session/org', { body: { orgId }, token: leadAuth.accessToken })).accessToken;
  check('The Team lead joined with that role', leadAuth.me.memberships.find((m) => m.orgId === orgId)?.roleRef?.id === lead.id);
  check(
    'A Team lead gets 403 creating a role',
    (await status(call('POST', `/orgs/${orgId}/roles`, { body: { name: 'Sneaky', permissions: [] }, token: leadToken }))) === '403 forbidden 11003',
  );
  check('Deleting a role people hold is refused (role-in-use)', (await status(call('DELETE', `/orgs/${orgId}/roles/${lead.id}`, asOwner))) === '409 role-in-use 11209');
  await owner.page.goto(`${BASE}/app/roles`);
  await owner.page.waitForSelector(`[data-role-name="Team lead"] ${$('role-delete')}`);
  await owner.page.click(`[data-role-name="Team lead"] ${$('role-delete')}`);
  check('Deleting asks where its people go', await has(owner, $('role-reassign')));
  check('Employee is the suggested role', (await owner.page.$eval($('role-reassign'), (e) => e.value)) === employeeRole.id);
  await owner.page.click($('role-delete-confirm'));
  check('"Team lead" is gone', await waitFor(owner, () => !document.querySelector('[data-role-name="Team lead"]')));
  const leadNow = (await call('GET', `/orgs/${orgId}/members?q=${encodeURIComponent('Lena')}`, asOwner)).items.find((m) => m.email === LEAD.email);
  check('Its holder is now an Employee', leadNow?.roleRef?.key === 'employee', leadNow?.roleRef?.name);

  // ------------------------------------------------------------ DMeet staff permissions
  check(
    'A company Admin creating a company gets 403',
    (await status(call('POST', '/platform/companies', { body: { name: 'Sneaky Co', ownerEmail: OUTSIDER.email }, token: memberAdmin.accessToken }))) === '403 forbidden 11003',
  );
  check(
    'Staff re-inviting the Super admin of a company with people get 409 (14001)',
    (await status(call('POST', `/platform/companies/${orgId}/owner-invitation`, { body: { email: OUTSIDER.email }, ...asStaff }))) === '409 conflict 14001',
  );
  {
    const personal = memberAdmin.me.memberships.find((m) => m.orgType === 'personal').orgId;
    check(
      'Staff re-inviting in a personal workspace get 404',
      (await status(call('POST', `/platform/companies/${personal}/owner-invitation`, { body: { email: OUTSIDER.email }, ...asStaff }))) === '404 not-found 11006',
    );
  }
  // grant-admin and --revoke on a throwaway account (made with the CLI, as it has no invitation).
  {
    await ensureAccount({ email: NEWBIE.email, name: NEWBIE.name, password: NEWBIE.password });
    const root = fileURLToPath(new URL('../..', import.meta.url));
    execSync(`npm run grant-admin -w @dmeet/api -- ${NEWBIE.email}`, { cwd: root, stdio: 'ignore' });
    const granted = await call('POST', '/auth/login', { body: { email: NEWBIE.email, password: NEWBIE.password } });
    execSync(`npm run grant-admin -w @dmeet/api -- ${NEWBIE.email} --revoke`, { cwd: root, stdio: 'ignore' });
    const revoked = await call('POST', '/auth/login', { body: { email: NEWBIE.email, password: NEWBIE.password } });
    check('grant-admin gives and --revoke takes platform access', granted.me.permissions.includes('platform.manage') && !revoked.me.permissions.includes('platform.view'));
  }

  // ------------------------------------------------------------ invitees
  const outsiderAuth = await ensureAccount({ email: OUTSIDER.email, name: OUTSIDER.name, password: OUTSIDER.password });
  await owner.page.goto(`${BASE}/app/meetings`);
  await owner.page.waitForSelector($('schedule-meeting'));
  await owner.page.click($('schedule-meeting'));
  await type(owner, $('meeting-title'), 'Invite review');
  await type(owner, $('meeting-passcode'), 'inv789');
  await type(owner, $('meeting-invitees'), `${MEMBER.email},`);
  await type(owner, $('meeting-invitees'), `${OUTSIDER.email},`);
  check('Both invitees are chips', await waitFor(owner, () => document.querySelectorAll('[data-testid="invitee-chip"]').length === 2));
  await owner.page.select($('option-lobbyBypass'), 'invited');
  await shot(owner, 'invitees');
  await owner.page.click($('meeting-save'));
  check(
    'The invited meeting appears',
    await waitFor(owner, () => [...document.querySelectorAll('[data-testid="meeting-card"]')].some((c) => c.textContent.includes('Invite review'))),
  );
  const invited = (await call('GET', '/meetings?scope=upcoming&limit=100', asOwner)).items.find((m) => m.title === 'Invite review');
  check('Two invitees, one linked', invited?.invitees?.length === 2 && invited.invitees.filter((i) => i.userId).length === 1, JSON.stringify(invited?.invitees));
  const memberPersonal = memberAdmin.me.memberships.find((m) => m.orgType === 'personal').orgId;
  const memberInPersonal = await call('POST', '/session/org', { body: { orgId: memberPersonal }, token: memberAdmin.accessToken });
  const mine = await call('GET', '/meetings?scope=upcoming&limit=100', { token: memberInPersonal.accessToken });
  const seen = mine.items.find((m) => m.code === invited.code);
  check('With their own workspace active, the member sees the invited meeting', seen?.myRelation === 'invited' && seen.orgName === COMPANY, seen?.myRelation);
  {
    const m = await browser('invited-member');
    await m.page.goto(`${BASE}/login?redirect=%2Fapp%2Fmeetings`);
    await type(m, $('login-email'), MEMBER.email);
    await type(m, $('login-password'), MEMBER.password);
    await m.page.click($('login-submit'));
    check(
      'The meeting carries the "Invited" badge',
      await waitFor(
        m,
        (c) => [...document.querySelectorAll('[data-testid="meeting-card"]')].some((x) => x.textContent.includes(c) && x.querySelector('[data-relation="invited"]')),
        'Invite review',
      ),
    );
    await shot(m, 'invited');
    await m.page.goto(`${BASE}/${invited.code}?debug=true`);
    await m.page.waitForSelector($('join-button'));
    check('The invitee is not asked for the passcode', !(await m.page.$($('meeting-passcode-input'))));
    await sleep(500);
    await m.page.click($('join-button'));
    check('The invitee skips the waiting room', await waitFor(m, () => window.meeting?.state === 'joined', null, 30000));
    await m.page.evaluate(() => window.meeting.leave());
    await m.browser.close();
    users.splice(users.indexOf(m), 1);
  }
  const outsiderMine = await call('GET', '/meetings?scope=upcoming&limit=100', { token: outsiderAuth.accessToken });
  check("An outside invitee's account doesn't list it", !outsiderMine.items.some((m) => m.code === invited.code));
  {
    const o = await browser('outsider');
    await o.page.goto(`${BASE}/login?redirect=${encodeURIComponent(`/${invited.code}`)}`);
    await type(o, $('login-email'), OUTSIDER.email);
    await type(o, $('login-password'), OUTSIDER.password);
    await o.page.click($('login-submit'));
    check('An outsider is still asked for the passcode', await has(o, $('meeting-passcode-input')));
    await o.browser.close();
    users.splice(users.indexOf(o), 1);
  }

  // ------------------------------------------------------------ handing over the Super admin seat
  check(
    'A wrong password is refused (password-wrong)',
    (await status(call('POST', `/orgs/${orgId}/owner/transfer`, { body: { memberId: memberRow.id, password: 'not-my-password' }, ...asOwner }))) === '403 password-wrong 10104',
  );
  await owner.page.goto(`${BASE}/app/company`);
  await owner.page.waitForSelector($('transfer-owner'));
  await owner.page.click($('transfer-owner'));
  await owner.page.waitForSelector(`${$('transfer-to')} option[value="${memberRow.id}"]`);
  await owner.page.select($('transfer-to'), memberRow.id);
  await type(owner, $('transfer-password'), OWNER.password);
  await shot(owner, 'transfer');
  await owner.page.click($('transfer-confirm'));
  check('The owner card is gone after the transfer', await waitFor(owner, () => !document.querySelector('[data-testid="owner-card"]')));
  await owner.page.goto(`${BASE}/app/people`);
  check('The badge moved to the member', await has(owner, `${memberSel} ${$('owner-badge')}`));
  check('The old owner is now an Admin', await waitFor(owner, () => document.querySelector('[data-testid="my-role"]')?.textContent === 'Admin'));
  const transferAudit = await call('GET', `/orgs/${orgId}/audit-log?limit=100`, asOwner);
  check(
    'The audit log has org.owner_transferred',
    transferAudit.items.some((e) => e.action === 'org.owner_transferred'),
  );

  // ------------------------------------------------------------ audit log and platform admin
  await owner.page.goto(`${BASE}/app/audit`);
  check('Audit log has entries', await waitFor(owner, () => document.querySelector('[data-testid="audit-table"]')?.textContent.includes('invitation'), null, 10000));
  await staff.page.goto(`${BASE}/app/platform`);
  check(
    'Staff see the company with its Super admin',
    await waitFor(
      staff,
      (c) => document.querySelector(`[data-testid="platform-org-row"][data-org="${c}"] [data-testid="platform-owner-status"]`)?.dataset.status === 'owner',
      COMPANY,
      15000,
    ),
  );

  await owner.page.goto(`${BASE}/app/meetings`);
  await owner.page.waitForSelector($('meeting-card'));
  await settled(owner);
  await shot(owner, 'meetings');
  {
    const problems = await axeProblems(owner.page);
    check('Meetings: no serious accessibility problems', !problems, problems);
  }

  // ------------------------------------------------------------ Arabic
  await setPreference(owner, 'language', 'ar');
  await owner.page.reload();
  check('Portal in Arabic is right-to-left', await waitFor(owner, () => document.documentElement.dir === 'rtl' && document.body.textContent.includes('الاجتماعات')));
  await settled(owner);
  await shot(owner, 'meetings-ar');
  await owner.page.goto(`${BASE}/app/roles`);
  check(
    'Roles in Arabic',
    await waitFor(owner, () => document.documentElement.dir === 'rtl' && !!document.querySelector('[data-role-key="admin"]') && document.body.textContent.includes('موظف')),
  );
  await settled(owner);
  await shot(owner, 'roles-ar', false);
  {
    const problems = await axeProblems(owner.page);
    check('Roles (Arabic): no serious accessibility problems', !problems, problems);
  }

  // ------------------------------------------------------------ passwords and email
  {
    const before = users.length;
    // These pages show refused answers on purpose, which the browser logs as errors.
    const forget = async () => {
      for (const u of users.splice(before)) await u.browser.close().catch(() => {});
    };
    await emailChecks({ webUrl: BASE, run: RUN, staffAccount: STAFF, browser, forget, check, has, waitFor, text, type, shot, settled, setPreference });
  }

  for (const u of users) check(`${u.name}: no console errors`, u.errors.length === 0, u.errors.slice(0, 3).join(' | '));
} catch (err) {
  check('test ran to the end', false, err.stack);
} finally {
  for (const u of users) await u.browser.close().catch(() => {});
}
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
