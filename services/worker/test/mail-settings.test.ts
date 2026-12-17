import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadMailSettings } from '../src/mail/settings.js';

const live = { production: true, devMachine: false, publicWebUrl: 'https://meet.example.com' };
const dev = { production: false, devMachine: true, publicWebUrl: 'http://localhost:5173' };
const mailbox = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'dmeet@example.com', SMTP_PASSWORD: 'fake' };

describe('mail settings', () => {
  it('are off while the user and password are empty, as the installer writes them', () => {
    assert.deepEqual(
      loadMailSettings({ SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: '', SMTP_PASSWORD: '', MAIL_FROM_NAME: 'DMeet', MAIL_DAILY_LIMIT: '400' }, live),
      { state: 'off' },
    );
    assert.deepEqual(loadMailSettings({}, dev), { state: 'log' });
  });

  it('need only a host, a user and a password', () => {
    const setup = loadMailSettings(mailbox, live);
    assert.equal(setup.state, 'on');
    if (setup.state !== 'on') return;
    assert.equal(setup.settings.from, 'dmeet@example.com');
    assert.equal(setup.settings.port, 465);
    assert.equal(setup.settings.dailyLimit, 400);
  });

  it('take an app password pasted with its spaces', () => {
    const setup = loadMailSettings({ ...mailbox, SMTP_PASSWORD: 'aaaa bbbb cccc dddd' }, live);
    assert.equal(setup.state === 'on' && setup.settings.password, 'aaaabbbbccccdddd');
  });

  it('name the bad setting, never its value', () => {
    const wrong = (env: NodeJS.ProcessEnv, at = live) => loadMailSettings({ ...mailbox, ...env }, at);
    assert.deepEqual(wrong({ SMTP_PASSWORD: '' }), { state: 'misconfigured', setting: 'SMTP_PASSWORD' });
    assert.deepEqual(wrong({ SMTP_PORT: 'x' }), { state: 'misconfigured', setting: 'SMTP_PORT' });
    assert.deepEqual(wrong({ SMTP_HOST: '' }), { state: 'misconfigured', setting: 'SMTP_HOST' });
    assert.deepEqual(wrong({ MAIL_FROM: 'a@b.com\r\nBcc: c@d.com' }), { state: 'misconfigured', setting: 'MAIL_FROM' });
    assert.deepEqual(wrong({}, { ...live, publicWebUrl: 'http://meet.example.com' }), { state: 'misconfigured', setting: 'PUBLIC_WEB_URL' });
  });
});
