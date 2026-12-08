// End-to-end test of the React web app (apps/web) against the running DMeet server.
// Needs: media server, DMeet server (:4000), web app dev server (:5173).
// Usage: npm run test:web   (screenshots go to tests/e2e/shots/web-*.png)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { axeProblems } from './a11y.mjs';

const OUT = process.argv[2] ?? fileURLToPath(new URL('./shots', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.WEB_URL ?? 'http://localhost:5173';
const CODE = 'web-' + Date.now().toString(36);
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function browser(name, { theme = 'light', language = 'en' } = {}) {
  const b = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--auto-select-desktop-capture-source=Entire screen',
    ],
  });
  const page = await b.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.evaluateOnNewDocument((prefs) => localStorage.setItem('dmeet.preferences', JSON.stringify({ state: prefs, version: 1 })), {
    theme,
    language,
    displayName: '',
    micEnabled: true,
    cameraEnabled: true,
    microphoneId: '',
    cameraId: '',
    speakerId: '',
  });
  // Record peer connections and the SDP the media server sends, for the media-branding check.
  await page.evaluateOnNewDocument(() => {
    const Native = window.RTCPeerConnection;
    window.__pcs = [];
    window.__remoteSdps = [];
    // Sockets too, so a test can drop one the way a network change does.
    const NativeSocket = window.WebSocket;
    window.__sockets = [];
    window.WebSocket = class extends NativeSocket {
      constructor(...args) {
        super(...args);
        window.__sockets.push(this);
      }
    };
    window.RTCPeerConnection = class extends Native {
      constructor(...args) {
        super(...args);
        window.__pcs.push(this);
      }
      setRemoteDescription(desc, ...rest) {
        if (desc?.sdp) window.__remoteSdps.push(desc.sdp);
        return super.setRemoteDescription(desc, ...rest);
      }
    };
  });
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
const shot = (u, file) => u.page.screenshot({ path: `${OUT}/web-${file}.png` });
const click = (u, selector) => u.page.click(selector);

async function join(u, { expectWaiting = false } = {}) {
  await u.page.goto(`${BASE}/${CODE}?debug=true`);
  await u.page.waitForSelector('[data-testid="display-name"]');
  await u.page.type('[data-testid="display-name"]', u.name);
  await click(u, '[data-testid="join-button"]');
  return expectWaiting ? waitFor(u, () => window.meeting?.state === 'waiting') : waitFor(u, () => !!document.querySelector('[data-testid="meeting-room"]'));
}

const state = (u) =>
  u.page.evaluate(() => {
    const m = window.meeting;
    return JSON.stringify({
      cam: m.isCameraEnabled,
      track: m.local?.videoTrack?.readyState ?? null,
      localTile: document.querySelector('[data-testid="tile-local"] video')?.videoWidth,
      remotes: m.participants.map((p) => ({ n: p.displayName, v: !!p.videoTrack, off: p.cameraOff })),
      tiles: [...document.querySelectorAll('[data-testid="tile-remote"] video')].map((v) => v.videoWidth),
    });
  });
const users = [];
const remoteVideo = async (u, name) => {
  const ok = await remoteVideoRaw(u, name);
  if (!ok) for (const x of users) console.log(`      [${x.name}] ${await state(x).catch((e) => e.message)}`);
  return ok;
};
const remoteVideoRaw = (u, name) =>
  waitFor(u, (n) => [...document.querySelectorAll('[data-testid="tile-remote"]')].some((t) => t.textContent.includes(n) && t.querySelector('video').videoWidth > 2), name, 20000);

// ---------------------------------------------------------------- home page, both themes and languages
const a = await browser('Ashok', { theme: 'light' });
await a.page.goto(BASE);
check('Home renders', await waitFor(a, () => document.querySelector('h1')?.textContent.length > 0));
await shot(a, '1-home-light');
let problems = await axeProblems(a.page);
check('Home: no serious accessibility problems', !problems, problems);

const d = await browser('Dark', { theme: 'dark', language: 'ar' });
await d.page.goto(BASE);
check('Arabic home is right-to-left', await waitFor(d, () => document.documentElement.dir === 'rtl' && document.documentElement.classList.contains('dark')));
await shot(d, '2-home-dark-ar');
// Arabic isn't in the main bundle: it's fetched before the first render, so no English flashes.
check('Arabic text loaded', await waitFor(d, () => /[؀-ۿ]/.test(document.querySelector('h1')?.textContent ?? '')));
problems = await axeProblems(d.page);
check('Home (dark, Arabic): no serious accessibility problems', !problems, problems);
await d.page.goto(`${BASE}/${CODE}`);
await d.page.waitForSelector('[data-testid="preview"]');
await sleep(1500);
await shot(d, '3-prejoin-dark-ar');
problems = await axeProblems(d.page);
check('Pre-join (dark, Arabic): no serious accessibility problems', !problems, problems);
await d.browser.close();

// ---------------------------------------------------------------- pre-join and join
await a.page.goto(`${BASE}/${CODE}?debug=true`);
await a.page.waitForSelector('[data-testid="preview"]');
check('Pre-join camera preview plays', await waitFor(a, () => document.querySelector('[data-testid="preview"] video')?.videoWidth > 2, null, 10000));
await shot(a, '4-prejoin-light');
await a.page.type('[data-testid="display-name"]', a.name);
await click(a, '[data-testid="join-button"]');
check('Ashok joined (room shown)', await waitFor(a, () => !!document.querySelector('[data-testid="meeting-room"]')));
check('Ashok is host', await waitFor(a, () => window.meeting.local?.role === 'host'));
await sleep(1200);
problems = await axeProblems(a.page);
check('Meeting room: no serious accessibility problems', !problems, problems);
await shot(a, '5-room-alone');

const b = await browser('Priya', { theme: 'dark' });
check('Priya joined', await join(b));
check('Ashok sees Priya video', await remoteVideo(a, 'Priya'));
check('Priya sees Ashok video', await remoteVideo(b, 'Ashok'));
// Voice before video: the browser slows video first when bandwidth runs short.
const priorities = await a.page.evaluate(() =>
  window.__pcs.flatMap((pc) =>
    pc
      .getSenders()
      .filter((s) => s.track)
      .map((s) => ({ kind: s.track.kind, ...s.getParameters().encodings[0] })),
  ),
);
check(
  'Microphone sent at high priority, camera at low',
  priorities.some((p) => p.kind === 'audio' && p.priority === 'high' && p.networkPriority === 'high') &&
    priorities.filter((p) => p.kind === 'video').every((p) => p.priority === 'low'),
  JSON.stringify(priorities.map(({ kind, priority, networkPriority }) => ({ kind, priority, networkPriority }))),
);
// Simulcast follows the DMeet server's SIMULCAST setting: three camera sizes when on, one when off.
const layers = await a.page.evaluate(() => ({
  simulcast: window.meeting.isSimulcast,
  rids: window.__pcs.flatMap((pc) =>
    pc
      .getSenders()
      .filter((s) => s.track?.kind === 'video')
      .map((s) =>
        s
          .getParameters()
          .encodings.map((e) => e.rid ?? '-')
          .join(','),
      ),
  ),
}));
check(
  `Camera sends ${layers.simulcast ? 'three sizes (simulcast on)' : 'one size (simulcast off)'}`,
  layers.rids.length === 1 && layers.rids[0] === (layers.simulcast ? 'h,m,l' : '-'),
  JSON.stringify(layers),
);
if (layers.simulcast) {
  // Priya asks for Ashok's smallest layer: what she receives shrinks to the size of his "l" layer.
  const lowWidth = await a.page.evaluate(async () => {
    let w = 0;
    for (const pc of window.__pcs) (await pc.getStats()).forEach((r) => r.type === 'outbound-rtp' && r.rid === 'l' && (w = r.frameWidth ?? 0));
    return w;
  });
  const received = () =>
    b.page.evaluate(async () => {
      let w = 0;
      for (const pc of window.__pcs) (await pc.getStats()).forEach((r) => r.type === 'inbound-rtp' && r.kind === 'video' && (w = Math.max(w, r.frameWidth ?? 0)));
      return w;
    });
  // Let the tiles settle first: each one asks for the size it is shown at, shortly after it resizes.
  await sleep(1500);
  const before = await received();
  await b.page.evaluate(() => window.meeting.setVideoQuality(window.meeting.participants[0].id, 'low'));
  let after = before;
  for (let i = 0; i < 30 && after !== lowWidth; i++) {
    await sleep(500);
    after = await received();
  }
  check('Priya gets the smallest layer after asking for low quality', lowWidth > 0 && after === lowWidth, `${before} → ${after} (smallest layer ${lowWidth})`);
  await b.page.evaluate(() => window.meeting.setVideoQuality(window.meeting.participants[0].id, 'high'));
}
// Microphones play through their own <audio>, so they work whether or not cameras are on.
check(
  'Ashok hears Priya (audio element playing)',
  await waitFor(a, () => {
    const els = [...document.querySelectorAll('[data-testid="remote-audio"]')];
    return els.length === 1 && els.every((e) => !e.paused && e.srcObject?.getAudioTracks()[0]?.readyState === 'live');
  }),
);

// What a browser can see of the media server must carry DMeet's names (StreamHub branding).
const media = await b.page.evaluate(async () => {
  const sdps = window.__remoteSdps;
  const cnames = [...new Set(sdps.flatMap((s) => [...s.matchAll(/cname:(\S+)/g)].map((m) => m[1])))];
  const sessions = [...new Set(sdps.map((s) => (s.match(/^s=(.*)$/m) ?? [])[1]))];
  const certs = [];
  for (const pc of window.__pcs) {
    (await pc.getStats()).forEach((r) => r.type === 'certificate' && certs.push(atob(r.base64Certificate)));
  }
  return { sdps: sdps.length, cnames, sessions, dmeetCert: certs.some((c) => c.includes('DMeet')) };
});
check(
  'Media details carry DMeet names (SDP cname and session, DTLS certificate)',
  media.sdps > 0 && media.cnames.length > 0 && media.cnames.every((c) => c === 'dmeet') && media.sessions.every((s) => s?.startsWith('DMeet')) && media.dmeetCert,
  JSON.stringify(media),
);

// ---------------------------------------------------------------- controls through the UI
await click(b, '[data-testid="control-mic"]');
check('Ashok sees Priya muted (UI mic button)', await waitFor(a, () => window.meeting.participants[0]?.micMuted === true));
await click(b, '[data-testid="control-mic"]');
check('Priya unmuted again', await waitFor(a, () => window.meeting.participants[0]?.micMuted === false));

await click(b, '[data-testid="control-chat"]');
await b.page.waitForSelector('[data-testid="chat-input"]');
await b.page.type('[data-testid="chat-input"]', 'Hello from the React app');
await b.page.keyboard.press('Enter');
check('Ashok gets the chat message', await waitFor(a, () => window.meeting.messages.some((m) => m.text === 'Hello from the React app')));
check('Ashok sees an unread badge on chat', await waitFor(a, () => /1/.test(document.querySelector('[data-testid="control-chat"]')?.textContent ?? '')));

await b.page.evaluate(() => window.meeting.raiseHand());
await b.page.evaluate(() => window.meeting.sendReaction('🎉'));
check('Ashok sees Priya hand raised', await waitFor(a, () => window.meeting.participants[0]?.handRaised === true));
await sleep(400);
await shot(a, '6-room-two-hand-reaction');
await shot(b, '7-room-dark-chat');

// ---------------------------------------------------------------- network change (Wi-Fi to mobile data)
// The socket drops; the SDK reconnects and keeps its media connections, restarting ICE on them.
await b.page.evaluate(() => {
  window.__seen = [];
  window.meeting.on('participantUpdated', (p) => p.reconnecting && window.__seen.push('reconnecting'));
  window.meeting.on('participantLeft', () => window.__seen.push('left'));
});
const beforeDrop = await a.page.evaluate(() => {
  const ufrag = (pc) => (pc.localDescription?.sdp.match(/a=ice-ufrag:(\S+)/) ?? [])[1];
  return { pcs: window.__pcs.length, ufrags: window.__pcs.map((pc) => ufrag(pc)) };
});
await a.page.evaluate(() => window.__sockets.at(-1).close());
check('Priya sees Ashok reconnecting, not leaving', await waitFor(b, () => window.__seen.includes('reconnecting') && !window.__seen.includes('left')));
const back = await waitFor(a, () => window.meeting.state === 'joined' && window.__sockets.length > 1, null, 20000);
const afterDrop = await a.page.evaluate(async (before) => {
  const ufrag = (pc) => (pc.localDescription?.sdp.match(/a=ice-ufrag:(\S+)/) ?? [])[1];
  // Both connections renegotiate with new ICE credentials; wait for that.
  for (let i = 0; i < 40; i++) {
    const now = window.__pcs.slice(0, before.pcs).map((pc) => ufrag(pc));
    if (now.every((u, j) => u && u !== before.ufrags[j])) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return { pcs: window.__pcs.length, ufrags: window.__pcs.map((pc) => ufrag(pc)), states: window.__pcs.map((pc) => pc.connectionState) };
}, beforeDrop);
check(
  'Ashok back in place: same connections, ICE restarted on both',
  back && afterDrop.pcs === beforeDrop.pcs && afterDrop.ufrags.every((u, i) => u && u !== beforeDrop.ufrags[i]),
  JSON.stringify({ beforeDrop, afterDrop }),
);
check('Priya sees Ashok back (not reconnecting)', await waitFor(b, () => window.meeting.participants.some((p) => p.displayName === 'Ashok' && !p.reconnecting)));
check('Priya still sees Ashok video after his network change', await remoteVideo(b, 'Ashok'));
check('Ashok still sees Priya video after his network change', await remoteVideo(a, 'Priya'));
check('Priya never saw Ashok leave', await b.page.evaluate(() => !window.__seen.includes('left')));

// ---------------------------------------------------------------- people panel and host actions
await click(a, '[data-testid="control-people"]');
await a.page.waitForSelector('[data-testid="participant-row"]');
await shot(a, '8-people-panel');
const muteBtn = await a.page.$('[data-testid="participant-row"] + [data-testid="participant-row"] button[aria-label="Mute"]');
if (muteBtn) {
  await muteBtn.click();
  check('Host muted Priya from the People panel', await waitFor(b, () => !window.meeting.isMicEnabled));
} else check('Host mute button in People panel', false, 'button not found');

// waiting room
await a.page.evaluate(() => window.meeting.setWaitingRoomEnabled(true));
const c = await browser('Ravi');
check('Ravi waits to be let in', await join(c, { expectWaiting: true }));
await shot(c, '9-waiting');
check('Admit button appears for host', await waitFor(a, () => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Admit')));
await shot(a, '10-admit');
await a.page.evaluate(() => [...document.querySelectorAll('aside button')].find((x) => x.textContent === 'Admit')?.click());
check('Ravi admitted', await waitFor(c, () => !!document.querySelector('[data-testid="meeting-room"]')));
check('Ravi sees Ashok video', await remoteVideo(c, 'Ashok'));

// screen share
const share = await a.page.evaluate(() =>
  window.meeting.startScreenShare().then(
    () => 'ok',
    (e) => e.message,
  ),
);
if (share === 'ok') {
  check(
    'Priya sees the shared screen',
    await waitFor(b, () => !!document.querySelector('[data-testid="tile-screen"] video') && document.querySelector('[data-testid="tile-screen"] video').videoWidth > 0),
  );
  await sleep(1000);
  await shot(b, '11-screen-share');
  await a.page.evaluate(() => window.meeting.stopScreenShare());
  check('Screen share ends for Priya', await waitFor(b, () => !document.querySelector('[data-testid="tile-screen"]')));
} else check('Screen share', false, share);

// ---------------------------------------------------------------- end for all
await a.page.evaluate(() => window.meeting.endForAll());
check('Priya sees "meeting has ended"', await waitFor(b, () => !!document.querySelector('[data-testid="ended-title"]')));
await shot(b, '12-ended-dark');

for (const u of [a, b, c]) {
  const errs = u.errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|Download the React DevTools/.test(e));
  check(`${u.name}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
for (const u of [a, b, c]) await u.browser.close();
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
