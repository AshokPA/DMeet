// Passwords and email, part of the portal test: invitations by email, changing a password, forgetting it
// (in both languages) and the races around them. Runs with its own API, worker and mail catcher
// (lib/mail-stack.mjs), so no real mailbox is ever used.
import { axeProblems } from './a11y.mjs';
import { ensureAccount } from './lib/api.mjs';
import { startMailStack } from './lib/mail-stack.mjs';
import { oldPasswordSurvivesChange } from './lib/sign-in-race.mjs';

const $ = (id) => `[data-testid="${id}"]`;

export async function emailChecks({ webUrl, run, staffAccount, browser, forget, check, has, waitFor, text, type, shot, settled, setPreference }) {
  const stack = await startMailStack({ webUrl });
  const { web, catcher, redis, request } = stack;
  const OWNER = { name: 'Petra Post', email: `petra.post-${run}@mail-${run}.test`, password: 'seven-lamps-by-the-sea' };
  const MEMBER = { name: 'Rami Reader', email: `rami.reader-${run}@mail-${run}.test`, password: 'a-door-of-green-glass' };
  const company = `Mail ${run}`;
  const login = (email, password) => request('POST', '/auth/login', { body: { email, password } });
  const reset = (token, newPassword) => request('POST', '/auth/password/reset', { body: { token, newPassword } });
  const tokenIn = (mail) => /#token=(\S+)/.exec(mail.link)?.[1] ?? '';
  const errorOf = ({ status, json }) => `${status} ${json?.error?.errorId ?? ''}`.trim();
  const resets = (email) => catcher.to(email).filter((m) => m.link.includes('/reset-password#'));
  const nextReset = async (email) => {
    const before = catcher.to(email).length;
    const { status } = await request('POST', '/auth/password/forgot', { body: { email } });
    if (status !== 202) throw new Error(`forgot answered ${status}`);
    return catcher.waitFor(email, before + 1);
  };
  /** Screenshots in both themes and languages and on a phone, and axe in each. `open` shows the screen again. */
  const look = async (u, name, open) => {
    for (const [theme, language, width] of [
      ['light', 'en', 1366],
      ['dark', 'en', 1366],
      ['light', 'ar', 1366],
      ['dark', 'ar', 390],
      ['light', 'en', 390],
    ]) {
      await u.page.setViewport({ width, height: width === 390 ? 844 : 860 });
      await setPreference(u, 'theme', theme);
      await setPreference(u, 'language', language);
      await open();
      await waitFor(u, (d) => document.documentElement.dir === d, language === 'ar' ? 'rtl' : 'ltr');
      await settled(u);
      await shot(u, `${name}-${theme}-${language}-${width}`, false);
      const wide = await u.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      const problems = await axeProblems(u.page);
      check(`${name} (${theme}, ${language}, ${width} px): fits, no serious accessibility problems`, !wide && !problems, `${wide ? 'too wide ' : ''}${problems}`);
    }
    await u.page.setViewport({ width: 1366, height: 860 });
    await setPreference(u, 'theme', 'light');
    await setPreference(u, 'language', 'en');
  };
  const signInPage = async (u, email, password) => {
    await u.page.goto(`${web}/login`);
    await type(u, $('login-email'), email);
    await type(u, $('login-password'), password);
    await u.page.click($('login-submit'));
  };

  try {
    // ---------------------------------------------------------- invitations by email
    await ensureAccount({ ...staffAccount, staff: true });
    const staffToken = (await login(staffAccount.email, staffAccount.password)).json.accessToken;
    const created = await request('POST', '/platform/companies', { body: { name: company, ownerEmail: OWNER.email }, token: staffToken });
    const ownerMail = await catcher.waitFor(OWNER.email);
    check(
      'A new company emails its Super admin',
      created.json.emailed === true && ownerMail.subject === `Set up ${company} on DMeet` && ownerMail.link === created.json.link,
      ownerMail.subject,
    );

    const owner = await browser('mail owner');
    await owner.page.goto(ownerMail.link);
    await owner.page.waitForSelector($('invite-register'));
    await owner.page.click($('invite-register'));
    await type(owner, $('register-name'), OWNER.name);
    await type(owner, $('register-password'), OWNER.password);
    await owner.page.click($('register-submit'));
    check('The Super admin signs up from the email', await has(owner, $('meetings-page')));

    await owner.page.goto(`${web}/app/people`);
    await owner.page.waitForSelector($('invite-button'));
    await owner.page.click($('invite-button'));
    await type(owner, $('invite-email'), MEMBER.email);
    await owner.page.click($('invite-submit'));
    check('The invite dialog says the invitation is emailed', await waitFor(owner, () => /emailing the invitation/.test(document.body.textContent)));
    await settled(owner);
    await shot(owner, 'invite-emailed', false);
    const inviteMail = await catcher.waitFor(MEMBER.email);
    check('The invitation email names who invites and the company', inviteMail.subject === `${OWNER.name} invited you to ${company} on DMeet`, inviteMail.subject);
    const member = await browser('mail member');
    await member.page.goto(inviteMail.link);
    await member.page.waitForSelector($('invite-register'));
    await member.page.click($('invite-register'));
    await type(member, $('register-name'), MEMBER.name);
    await type(member, $('register-password'), MEMBER.password);
    await member.page.click($('register-submit'));
    check('The member joins from the email', await has(member, $('meetings-page')));

    // ---------------------------------------------------------- change password
    const second = await browser('second device');
    await signInPage(second, MEMBER.email, MEMBER.password);
    await second.page.waitForSelector($('meetings-page'));
    await look(member, 'password-card', async () => {
      await member.page.goto(`${web}/app/profile`);
      await member.page.waitForSelector($('password-card'));
      await member.page.$eval($('password-card'), (e) => e.scrollIntoView({ block: 'center' }));
    });
    await member.page.goto(`${web}/app/profile`);
    const fill = async (current, next, again = next) => {
      await type(member, $('current-password'), current);
      await type(member, $('new-password'), next);
      await type(member, $('new-password-again'), again);
      await member.page.click($('change-password'));
    };
    const cardSays = (pattern) => waitFor(member, (p) => new RegExp(p).test(document.querySelector('[data-testid="password-card"]')?.textContent ?? ''), pattern);
    await fill(MEMBER.password, 'two-kites-over-hills', 'two-kites-over-hill');
    check('Two different new passwords are refused in the form', await cardSays("don't match"));
    await fill(MEMBER.password, 'password123456');
    check('A common password is refused', await cardSays('too easy to guess'));
    await fill('not-my-password', 'two-kites-over-hills');
    check('A wrong current password is refused', await cardSays('not right'));
    const changed = 'two-kites-over-hills';
    const before = catcher.to(MEMBER.email).length;
    await fill(MEMBER.password, changed);
    check('Changing the password says so', await waitFor(member, () => /Password changed/.test(document.body.textContent)));
    await second.page.reload();
    check('The other device is signed out', await waitFor(second, () => location.pathname === '/login'));
    await member.page.reload();
    check('This device stays signed in', await has(member, $('password-card')));
    const changedMail = await catcher.waitFor(MEMBER.email, before + 1);
    check('An email says the password changed', changedMail.subject === 'Your DMeet password was changed' && changedMail.link === `${web}/forgot-password`, changedMail.subject);
    check('The old password no longer works', errorOf(await login(MEMBER.email, MEMBER.password)) === '401 10005');
    check('The new password works', (await login(MEMBER.email, changed)).status === 200);
    await second.browser.close();

    // ---------------------------------------------------------- forgot password
    const visitor = await browser('forgetful');
    const ask = async (email) => {
      await visitor.page.goto(`${web}/login`);
      await type(visitor, $('login-email'), email);
      await visitor.page.click($('forgot-link'));
      await visitor.page.waitForSelector($('forgot-email'));
      const carried = (await visitor.page.$eval($('forgot-email'), (e) => e.value)) === email && !visitor.page.url().includes('@');
      await visitor.page.click($('forgot-submit'));
      await visitor.page.waitForSelector($('forgot-sent'));
      const focused = await visitor.page.evaluate(() => document.activeElement?.querySelector('h2')?.textContent);
      return { carried, focused, screen: (await text(visitor, 'main')).replace(email, 'EMAIL') };
    };
    const mailsBefore = catcher.to(MEMBER.email).length;
    const known = await ask(MEMBER.email);
    const unknown = await ask(`nobody-${run}@mail-${run}.test`);
    check('The sign-in page carries the typed email over, not in the address', known.carried);
    check('Asking shows the same screen for a known and an unknown email', known.screen === unknown.screen && /Check your inbox/.test(known.screen));
    check('Focus moves to the new heading', known.focused === 'Check your inbox', String(known.focused));
    const resetMail = await catcher.waitFor(MEMBER.email, mailsBefore + 1);
    check('The known email gets a link', resetMail.subject === 'Reset your DMeet password' && tokenIn(resetMail).length === 43, resetMail.subject);

    await visitor.page.goto(resetMail.link);
    await visitor.page.waitForSelector($('reset-submit'));
    const afterReset = 'a-quiet-lake-in-march';
    await type(visitor, $('new-password'), afterReset);
    await type(visitor, $('new-password-again'), afterReset);
    await visitor.page.click($('reset-submit'));
    check('The new password is set', await has(visitor, $('reset-done')));
    await settled(visitor);
    await shot(visitor, 'reset-done', false);
    await visitor.page.click($('reset-sign-in'));
    await type(visitor, $('login-email'), MEMBER.email);
    await type(visitor, $('login-password'), afterReset);
    await visitor.page.click($('login-submit'));
    check('Signing in with it works', await has(visitor, $('meetings-page')));
    await member.page.reload();
    check('A reset signs out every device', await waitFor(member, () => location.pathname === '/login'));
    const again = await browser('old link');
    await again.page.goto(resetMail.link);
    await type(again, $('new-password'), 'another-fine-password');
    await type(again, $('new-password-again'), 'another-fine-password');
    await again.page.click($('reset-submit'));
    check('The same link then shows it cannot be used', await has(again, $('reset-invalid')));
    check('No email goes to an address without an account', catcher.to(`nobody-${run}@mail-${run}.test`).length === 0);

    // ---------------------------------------------------------- the same in Arabic
    await again.page.goto(`${web}/login`);
    await setPreference(again, 'language', 'ar');
    const count = catcher.to(MEMBER.email).length;
    await again.page.goto(`${web}/forgot-password`);
    await type(again, $('forgot-email'), MEMBER.email);
    await again.page.click($('forgot-submit'));
    await again.page.waitForSelector($('forgot-sent'));
    await settled(again);
    await shot(again, 'forgot-sent-ar', false);
    const arabic = await catcher.waitFor(MEMBER.email, count + 1);
    check('The Arabic page sends an Arabic email', arabic.subject === 'إعادة تعيين كلمة مرورك في DMeet' && /<html lang="ar" dir="rtl">/.test(arabic.html), arabic.subject);
    await again.page.goto(arabic.link);
    await type(again, $('new-password'), 'سبعة أقمار فوق البحر');
    await type(again, $('new-password-again'), 'سبعة أقمار فوق البحر');
    await again.page.click($('reset-submit'));
    check('An Arabic password can be set from it', await waitFor(again, () => document.querySelector('[data-testid="reset-done"]') && document.documentElement.dir === 'rtl'));
    check('And signs in', (await login(MEMBER.email, 'سبعة أقمار فوق البحر')).status === 200);
    await setPreference(again, 'language', 'en');

    // ---------------------------------------------------------- real locks and limits
    await stack.clearLimits();
    const first = await nextReset(OWNER.email);
    const newer = await nextReset(OWNER.email);
    check('A newer link replaces the older one', errorOf(await reset(tokenIn(first), 'three-bright-windows')) === '404 10108');
    check('A common password is refused and leaves the link usable', errorOf(await reset(tokenIn(newer), 'password123456')) === '400 10106');
    const both = (await Promise.all([reset(tokenIn(newer), 'three-bright-windows'), reset(tokenIn(newer), 'four-bright-windows!')])).map(errorOf).sort();
    check('Two resets with one link at once: one works, one is refused', both.join() === '204,404 10108', both.join());
    const ownerPassword = (await login(OWNER.email, 'three-bright-windows')).status === 200 ? 'three-bright-windows' : 'four-bright-windows!';

    const asked = resets(OWNER.email).length;
    const answers = [];
    for (let i = 0; i < 3; i++) answers.push((await request('POST', '/auth/password/forgot', { body: { email: OWNER.email } })).status);
    await new Promise((r) => setTimeout(r, 3000));
    check(
      'A fourth request in an hour gets the same answer and no email',
      answers.every((s) => s === 202) && resets(OWNER.email).length === asked + 1,
      `${resets(OWNER.email).length - asked} more`,
    );

    const ownerSession = (await login(OWNER.email, ownerPassword)).json;
    const orgId = ownerSession.me.memberships.find((m) => m.orgType === 'company').orgId;
    const open = resets(OWNER.email).at(-1);
    const changeAnswer = await request('POST', '/me/password', { body: { currentPassword: ownerPassword, newPassword: 'five-slow-grey-trains' }, token: ownerSession.accessToken });
    check('Changing the password cancels an open reset link', changeAnswer.status === 204 && errorOf(await reset(tokenIn(open), 'six-slow-grey-trains')) === '404 10108');
    check('In the audit log', /user\.password_reset/.test(JSON.stringify((await request('GET', `/orgs/${orgId}/audit-log`, { token: ownerSession.accessToken })).json)));

    await stack.clearLimits();
    for (let i = 0; i < 10; i++) await Promise.all(Array.from({ length: 10 }, () => login(OWNER.email, 'wrong-guess')));
    const locked = errorOf(await login(OWNER.email, 'five-slow-grey-trains'));
    await reset(tokenIn(await nextReset(OWNER.email)), 'seven-slow-grey-trains');
    const unlocked = (await login(OWNER.email, 'seven-slow-grey-trains')).status;
    check('After 100 wrong passwords from anywhere sign-in waits, and a reset ends the wait', locked === '429 41003' && unlocked === 200, `${locked}, then ${unlocked}`);

    const deactivated = await stack.deactivate(MEMBER.email);
    const quiet = catcher.to(MEMBER.email).length;
    const gone = await request('POST', '/auth/password/forgot', { body: { email: MEMBER.email } });
    await new Promise((r) => setTimeout(r, 3000));
    check('A deactivated account gets 202 and no email', deactivated && gone.status === 202 && catcher.to(MEMBER.email).length === quiet);

    const RACER = { email: `racer-${run}@example.test`, name: 'Race Test', password: 'a-slow-blue-tractor' };
    await ensureAccount(RACER);
    check(
      'Signing in with the old password during a change leaves no working session',
      (await oldPasswordSurvivesChange({ email: RACER.email, password: RACER.password, newPassword: 'a-fast-blue-tractor' })) === false,
    );

    // ---------------------------------------------------------- nothing left behind
    const kept = [];
    for (const key of await redis.keys('bull:email:*')) if ((await redis.type(key)) === 'hash') kept.push(JSON.stringify(await redis.hgetall(key)));
    check('Sent emails leave no job with a link or an address', !kept.some((j) => j.includes(`mail-${run}.test`) || j.includes('/invite/')), kept.join(' ').slice(0, 200));
    const secrets = [`mail-${run}.test`, ...catcher.mails.map((m) => m.link.split(/#token=|\/invite\//)[1]).filter(Boolean)];
    const leaked = secrets.filter((s) => stack.log().includes(s));
    check('No address, link or token in the API or worker log', stack.log().includes('email finished') && !leaked.length, `${leaked.length} found`);

    // ---------------------------------------------------------- the pages
    await look(visitor, 'login', async () => {
      await visitor.page.goto(`${web}/login`);
      await visitor.page.waitForSelector($('forgot-link'));
    });
    await look(visitor, 'forgot', async () => {
      await visitor.page.goto(`${web}/forgot-password`);
      await visitor.page.waitForSelector($('forgot-email'));
    });
    await look(visitor, 'forgot-sent', async () => {
      await visitor.page.goto(`${web}/forgot-password`);
      await type(visitor, $('forgot-email'), `someone-${run}@example.com`);
      await visitor.page.click($('forgot-submit'));
      await visitor.page.waitForSelector($('forgot-sent'));
    });
    const blank = async () => {
      await visitor.page.goto('about:blank');
      await visitor.page.goto(`${web}/reset-password#token=${'x'.repeat(43)}`);
      await visitor.page.waitForSelector($('reset-submit'));
    };
    await look(visitor, 'reset', blank);
    await look(visitor, 'reset-invalid', async () => {
      await visitor.page.goto('about:blank');
      await visitor.page.goto(`${web}/reset-password`);
      await visitor.page.waitForSelector($('reset-invalid'));
    });
    for (const [name, mail] of [
      ['reset', resetMail],
      ['reset-ar', arabic],
      ['invitation', inviteMail],
      ['password-changed', changedMail],
    ]) {
      await again.page.setViewport({ width: 700, height: 760 });
      await again.page.setContent(mail.html);
      await shot(again, `email-${name}`, false);
    }

    // ---------------------------------------------------------- email stops working
    await stack.stopWorker();
    await look(visitor, 'forgot-unavailable', async () => {
      await visitor.page.goto(`${web}/forgot-password`);
      await visitor.page.waitForSelector($('forgot-unavailable'));
    });
    check('With email down, asking is refused for every email (50007)', errorOf(await request('POST', '/auth/password/forgot', { body: { email: OWNER.email } })) === '503 50007');
    const staff = await browser('mail staff');
    await signInPage(staff, staffAccount.email, staffAccount.password);
    await staff.page.waitForSelector($('meetings-page'));
    await look(staff, 'platform-email', async () => {
      await staff.page.goto(`${web}/app/platform`);
      await staff.page.waitForSelector($('email-banner'));
    });
    const byHand = await request('POST', '/platform/companies', { body: { name: `${company} 2`, ownerEmail: `later-${run}@mail-${run}.test` }, token: staffToken });
    check('Invitations then give a link to copy and say nothing was emailed', byHand.json.emailed === false && !!byHand.json.link);
  } finally {
    await forget();
    await stack.close();
  }
}
