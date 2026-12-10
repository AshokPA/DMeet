// End-to-end test of the DMeet SDK + server + media server through the reference web app.
// Needs the whole stack running (media server, DMeet server on :4000, reference app on :3000, and the
// DMeet API with PostgreSQL and Valkey: the meeting is made there, and Ashok is its host by join ticket).
// Usage: npm run test:e2e   (screenshots go to tests/e2e/shots)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createMeeting, hostTicket } from './lib/api.mjs';

const OUT = process.argv[2] ?? fileURLToPath(new URL('./shots', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MEETING = (await createMeeting({ title: 'SDK e2e' })).code;
const PAGE_URL = `http://localhost:3000/?m=${MEETING}&debug=true`;
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function user(name, url = PAGE_URL) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const u = await launchUser(name, url);
    // Headless Chrome's fake camera sometimes stalls at 2x2 px: probe it first, relaunch if so.
    const good = await u.page.evaluate(async () => {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      const v = document.createElement('video');
      v.muted = true;
      v.autoplay = true;
      v.srcObject = s;
      document.documentElement.append(v);
      await new Promise((r) => setTimeout(r, 1500));
      const ok = v.videoWidth > 2;
      s.getTracks().forEach((t) => t.stop());
      v.remove();
      return ok;
    });
    if (good) {
      await u.page.type('#display-name', name);
      await u.page.click('#join-btn');
      return u;
    }
    console.log('      (fake camera stalled for ' + name + ', relaunching browser)');
    await u.browser.close();
  }
  throw new Error('fake camera keeps stalling');
}

async function launchUser(name, url = PAGE_URL) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--auto-select-desktop-capture-source=Entire screen',
      '--auto-accept-this-tab-capture',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(url);
  return { name, browser, page, errors };
}

const ev = (u, fn, arg) => u.page.evaluate(fn, arg);
async function waitFor(u, fn, arg, timeout = 10000) {
  try {
    await u.page.waitForFunction(fn, { timeout, polling: 200 }, arg);
    return true;
  } catch {
    return false;
  }
}
async function ensureCamera(u) {
  for (let i = 0; i < 3; i++) {
    const ok = await waitFor(u, () => (document.querySelector('.tile.local video')?.videoWidth ?? 0) > 2, null, 3000);
    if (ok) return true;
    console.log('      (fake camera stalled for ' + u.name + ', restarting it via setCameraEnabled)');
    await ev(u, async () => {
      await window.meeting.setCameraEnabled(false);
      await window.meeting.setCameraEnabled(true);
    }).catch((e) => console.log('      (restart failed: ' + String(e.message).slice(0, 80) + ')'));
  }
  return false;
}
const videoPlaying = (u, name) =>
  waitFor(
    u,
    (n) => [...document.querySelectorAll('.tile:not(.local):not(.screen)')].some((t) => t.querySelector('.tile-name').textContent === n && t.querySelector('video').videoWidth > 0),
    name,
    15000,
  );

// 0. A code DMeet never made is refused, and nothing is created
{
  const x = await launchUser('Eve', 'http://localhost:3000/?m=zzz-zzzz-zzz&debug=true');
  await x.page.type('#display-name', 'Eve');
  await x.page.click('#join-btn');
  check('A made-up code is refused (meeting-not-found)', await waitFor(x, () => /no meeting with this code/.test(document.getElementById('join-error')?.textContent ?? '')));
  await x.browser.close();
}

// 1. Join (Ashok is the organizer: his link carries a host ticket)
const a = await user('Ashok', `${PAGE_URL}&t=${await hostTicket(MEETING)}`);
check('Ashok joined', await waitFor(a, () => window.meeting?.state === 'joined'));
const b = await user('Priya');
check('Priya joined', await waitFor(b, () => window.meeting?.state === 'joined'));
check('Cameras capturing', (await ensureCamera(a)) && (await ensureCamera(b)));
check(
  'Ashok (host ticket) is host, Priya is participant',
  (await ev(a, () => window.meeting.local.role)) === 'host' && (await ev(b, () => window.meeting.local.role)) === 'participant',
);
check('Ashok sees Priya video playing', await videoPlaying(a, 'Priya'));
check('Priya sees Ashok video playing', await videoPlaying(b, 'Ashok'));
check('Priya receives Ashok audio track', await waitFor(b, () => !!window.meeting.participants[0]?.audioTrack));
await a.page.screenshot({ path: `${OUT}/sdk-1-two.png` });

// 2. Mute state
await ev(b, () => window.meeting.setMicEnabled(false));
check('Ashok sees Priya muted', await waitFor(a, () => window.meeting.participants[0]?.micMuted === true));
await ev(b, () => window.meeting.setMicEnabled(true));
check('Ashok sees Priya unmuted', await waitFor(a, () => window.meeting.participants[0]?.micMuted === false));

// 3. Chat
await ev(a, () => window.meeting.sendMessage('Hello everyone'));
check('Priya gets chat message', await waitFor(b, () => window.meeting.messages.some((m) => m.text === 'Hello everyone')));

// 4. Hand + reactions
await ev(b, () => {
  window.__reactions = [];
  window.meeting.on('reaction', (r) => window.__reactions.push(r.emoji));
});
await ev(a, () => {
  window.__reactions = [];
  window.meeting.on('reaction', (r) => window.__reactions.push(r.emoji));
});
await ev(b, () => window.meeting.raiseHand());
check('Ashok sees Priya hand raised', await waitFor(a, () => window.meeting.participants[0]?.handRaised === true));
await ev(b, () => window.meeting.sendReaction('🎉'));
check('Ashok gets Priya reaction', await waitFor(a, () => window.__reactions.includes('🎉')));

// 5. Mute all (host)
await ev(b, () => {
  window.__muted = false;
  window.meeting.on('mutedByHost', () => (window.__muted = true));
});
await ev(a, () => window.meeting.muteAll());
check('Priya told she was muted by host', await waitFor(b, () => window.__muted && !window.meeting.isMicEnabled));
check('Ashok sees Priya muted after mute-all', await waitFor(a, () => window.meeting.participants[0]?.micMuted === true));
await ev(b, () => window.meeting.setMicEnabled(true));
check('Priya can unmute herself after host mute', await waitFor(a, () => window.meeting.participants[0]?.micMuted === false));

// 6. Waiting room
await ev(a, () => window.meeting.setWaitingRoomEnabled(true));
const c = await user('Ravi');
check('Ravi is in the waiting room', await waitFor(c, () => window.meeting?.state === 'waiting'));
check('Ashok sees Ravi waiting', await waitFor(a, () => window.meeting.waitingRoom.some((w) => w.displayName === 'Ravi')));
const raviId = await ev(a, () => window.meeting.waitingRoom[0].id);
await ev(a, (id) => window.meeting.admit(id), raviId);
check('Ravi admitted and joined', await waitFor(c, () => window.meeting.state === 'joined'));
await ensureCamera(c);
check('Ravi sees Ashok video', await videoPlaying(c, 'Ashok'));
check('Ravi sees Priya video', await videoPlaying(c, 'Priya'));
check('Priya sees Ravi video', await videoPlaying(b, 'Ravi'));

// 7. Roles
const priyaId = await ev(b, () => window.meeting.local.id);
await ev(a, (id) => window.meeting.setRole(id, 'cohost'), priyaId);
check('Priya is now co-host', await waitFor(b, () => window.meeting.local.role === 'cohost' && window.meeting.canModerate));
check(
  'Priya (participant) cannot end meeting',
  await ev(b, () =>
    window.meeting.endForAll().then(
      () => false,
      (e) => e.code === 'forbidden',
    ),
  ),
);

// 8. Screen share
const shareResult = await ev(a, () =>
  window.meeting.startScreenShare().then(
    () => 'ok',
    (e) => e.code + ': ' + e.message,
  ),
);
if (shareResult === 'ok') {
  check('Priya receives Ashok screen', await waitFor(b, () => window.meeting.participants.some((p) => p.displayName === 'Ashok' && p.screenTrack && p.screenSharing), null, 15000));
  check('Ravi receives Ashok screen', await waitFor(c, () => window.meeting.participants.some((p) => p.displayName === 'Ashok' && p.screenTrack), null, 15000));
  await sleep(1500);
  await b.page.screenshot({ path: `${OUT}/sdk-2-screen.png` });
  await ev(a, () => window.meeting.stopScreenShare());
  check('Screen share stops for Priya', await waitFor(b, () => window.meeting.participants.every((p) => !p.screenSharing && !p.screenTrack), null, 15000));
} else {
  check('Screen share in headless Chrome', false, shareResult);
}

// Host view with people panel
await a.page.click('#people-btn');
await sleep(500);
await a.page.screenshot({ path: `${OUT}/sdk-3-people.png` });
await a.page.click('#chat-btn');
await sleep(300);
await a.page.screenshot({ path: `${OUT}/sdk-4-chat.png` });

// 9. Remove participant
await ev(c, () => {
  window.__ended = null;
  window.meeting.on('ended', (e) => (window.__ended = e.reason));
});
await ev(a, (id) => window.meeting.removeParticipant(id), await ev(c, () => window.meeting.local.id));
check('Ravi removed', await waitFor(c, () => window.__ended === 'removed'));
check('Priya sees Ravi leave', await waitFor(b, () => !window.meeting.participants.some((p) => p.displayName === 'Ravi')));

// 10. Reconnect after the server restarts (touching a source file restarts tsx watch)
await ev(a, () => {
  window.__states = [];
  window.meeting.on('stateChanged', (s) => window.__states.push(s.state));
});
const configPath = fileURLToPath(new URL('../../middleware/src/config.ts', import.meta.url));
fs.utimesSync(configPath, new Date(), new Date());
check('Ashok went to reconnecting', await waitFor(a, () => window.__states.includes('reconnecting'), null, 15000));
check('Ashok rejoined', await waitFor(a, () => window.meeting.state === 'joined' && window.__states.includes('reconnecting'), null, 30000));
check('Priya rejoined', await waitFor(b, () => window.meeting.state === 'joined', null, 30000));
await ensureCamera(a);
await ensureCamera(b);
check('After reconnect Ashok sees Priya video', await videoPlaying(a, 'Priya'));

// 11. End for all
await ev(b, () => {
  window.__ended = null;
  window.meeting.on('ended', (e) => (window.__ended = e.reason));
});
const aHost = await ev(a, () => window.meeting.local.role);
const host = aHost === 'host' ? a : b;
const other = host === a ? b : a;
await ev(other, () => {
  window.__ended = null;
  window.meeting.on('ended', (e) => (window.__ended = e.reason));
});
await ev(host, () => window.meeting.endForAll());
check('Other participant sees meeting ended by host', await waitFor(other, () => window.__ended === 'ended-by-host'));
await other.page.screenshot({ path: `${OUT}/sdk-5-ended.png` });

for (const u of [a, b, c]) {
  const errs = u.errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED/.test(e));
  check(`${u.name}: no page errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
for (const u of [a, b, c]) await u.browser.close();
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
