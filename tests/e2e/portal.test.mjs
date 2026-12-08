// End-to-end test of the portal (apps/web /app) against the running stack:
// sign-up with a company, role-based pages, invitation, scheduled and instant meetings,
// joining with a ticket, an abrupt drop, and Meeting Insights for that session.
// Needs: media server, DMeet server (:4000), DMeet API (:4100), worker, web dev server (:5173).
// Usage: npm run test:portal   (screenshots go to tests/e2e/shots/portal-*.png)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { axeProblems } from './a11y.mjs';

const OUT = process.argv[2] ?? fileURLToPath(new URL('./shots', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.WEB_URL ?? 'http://localhost:5173';
const RUN = Date.now().toString(36);
const OWNER = { name: 'Olivia Owner', email: `owner-${RUN}@example.test`, password: 'owner-pass-123' };
const MEMBER = { name: 'Max Member', email: `member-${RUN}@example.test`, password: 'member-pass-123' };
const COMPANY = `Acme ${RUN}`;
const results = [];
const users = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (id) => `[data-testid="${id}"]`;

async function browser(name) {
  const b = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });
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
const shot = (u, file) => u.page.screenshot({ path: `${OUT}/portal-${file}.png`, fullPage: true });
const path = (u) => new URL(u.page.url()).pathname;

try {
  // ------------------------------------------------------------ owner signs up with a company
  const owner = await browser('owner');
  await owner.page.goto(`${BASE}/register`);
  await type(owner, $('register-name'), OWNER.name);
  await type(owner, $('register-email'), OWNER.email);
  await type(owner, $('register-password'), OWNER.password);
  await type(owner, $('register-company'), COMPANY);
  await owner.page.click($('register-submit'));
  check('Owner lands on Meetings after sign-up', await has(owner, $('meetings-page')), path(owner));
  check('Owner role shown', (await text(owner, $('my-role'))) === 'Owner');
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
  await owner.page.click($('toggle-options'));
  check('Meeting options form opens', await has(owner, $('meeting-options')));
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
  await guest.page.click($('join-button'));
  check('Wrong passcode is refused', await waitFor(guest, () => /passcode is not right/.test(document.querySelector('[data-testid="access-error"]')?.textContent ?? '')));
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
  await member.page.goto(inviteLink.replace(/^https?:\/\/[^/]+/, BASE));
  await member.page.waitForSelector($('invite-register'));
  await member.page.click($('invite-register'));
  await type(member, $('register-name'), MEMBER.name);
  check('Invited email is prefilled', await waitFor(member, (e) => document.querySelector('[data-testid="register-email"]')?.value === e, MEMBER.email));
  await type(member, $('register-password'), MEMBER.password);
  await member.page.click($('register-submit'));
  check('Member lands in the portal', await has(member, $('meetings-page')));
  check('Member is in the company', (await text(member, $('active-company'))).includes(COMPANY) || (await member.page.$($('company-switcher'))) !== null);
  check('Member role shown', (await text(member, $('my-role'))) === 'Member');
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

  // ------------------------------------------------------------ audit log and platform admin
  await owner.page.goto(`${BASE}/app/audit`);
  check('Audit log has entries', await waitFor(owner, () => document.querySelector('[data-testid="audit-table"]')?.textContent.includes('invitation'), null, 10000));
  execSync(`npm run grant-admin -w @dmeet/api -- ${OWNER.email}`, { cwd: fileURLToPath(new URL('../..', import.meta.url)), stdio: 'ignore' });
  await owner.page.goto(`${BASE}/app/platform`);
  check('Platform admin sees the Platform page', await waitFor(owner, (c) => document.querySelector('[data-testid="platform-page"]')?.textContent.includes(c), COMPANY, 15000));
  await owner.page.goto(`${BASE}/app/meetings`);
  await owner.page.waitForSelector($('meetings-page'));
  await shot(owner, 'meetings');
  {
    const problems = await axeProblems(owner.page);
    check('Meetings: no serious accessibility problems', !problems, problems);
  }

  // ------------------------------------------------------------ Arabic
  await owner.page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('dmeet.preferences'));
    p.state.language = 'ar';
    localStorage.setItem('dmeet.preferences', JSON.stringify(p));
  });
  await owner.page.reload();
  check('Portal in Arabic is right-to-left', await waitFor(owner, () => document.documentElement.dir === 'rtl' && document.body.textContent.includes('الاجتماعات')));
  await shot(owner, 'meetings-ar');

  for (const u of users) check(`${u.name}: no console errors`, u.errors.length === 0, u.errors.slice(0, 3).join(' | '));
} catch (err) {
  check('test ran to the end', false, err.stack);
} finally {
  for (const u of users) await u.browser.close().catch(() => {});
}
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
