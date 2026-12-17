// End-to-end test of the React web app (apps/web) against the running DMeet server.
// Needs: media server, DMeet server (:4000), DMeet API (:4100) with PostgreSQL and Valkey, worker,
// web app dev server (:5173). Ashok signs in as the development account (tests/e2e/lib/api.mjs) and
// starts the meeting from the home page; everyone else joins as a guest.
// Usage: npm run test:web   (screenshots go to tests/e2e/shots/web-*.png)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { axeProblems } from './a11y.mjs';
import { launchChrome } from './lib/chrome.mjs';
import { DEV_ACCOUNT, devAccount, ensureAccount } from './lib/api.mjs';
import { effectsChecks } from './effects.web.mjs';

const OUT = process.argv[2] ?? fileURLToPath(new URL('./shots', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.WEB_URL ?? 'http://localhost:5173';
let CODE = ''; // made by Ashok from the home page
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function browser(name, { theme = 'light', language = 'en' } = {}) {
  const b = await launchChrome(['--auto-select-desktop-capture-source=Entire screen']);
  // The error reference's copy button is checked by reading the clipboard.
  await b.defaultBrowserContext().overridePermissions(BASE, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  const page = await b.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Only on a fresh browser: a reload keeps what the app saved (the layout choice, for example).
  await page.evaluateOnNewDocument(
    (prefs) => localStorage.getItem('dmeet.preferences') || localStorage.setItem('dmeet.preferences', JSON.stringify({ state: prefs, version: 1 })),
    {
      theme,
      language,
      displayName: '',
      micEnabled: true,
      cameraEnabled: true,
      microphoneId: '',
      cameraId: '',
      speakerId: '',
    },
  );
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
// A real click; if a toast happens to cover the spot, click the element directly.
const click = (u, selector) => u.page.click(selector).catch((err) => (/covered/.test(err.message) ? u.page.$eval(selector, (el) => el.click()) : Promise.reject(err)));

// The host controls start collapsed: open them before using a switch inside.
const expandHostControls = (u) =>
  u.page.evaluate(() => {
    const toggle = document.querySelector('[data-testid="host-controls-toggle"]');
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
  });

// A switch shows what the server last said. Wait for its own page to show the change, not only the others':
// a second click before that would send the same value again.
const flipHostSwitch = async (u, testId) => {
  await expandHostControls(u);
  const selector = `[data-testid="${testId}"]`;
  const before = await u.page.$eval(selector, (el) => el.getAttribute('aria-checked'));
  await click(u, selector);
  await waitFor(u, ([sel, was]) => document.querySelector(sel)?.getAttribute('aria-checked') !== was, [selector, before]);
};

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
await devAccount(); // registers the account on a fresh database, with the waiting room off by default
const a = await browser('Ashok', { theme: 'light' });
await a.page.goto(BASE);
check('Home renders', await waitFor(a, () => document.querySelector('h1')?.textContent.length > 0));
await shot(a, '1-home-light');
let problems = await axeProblems(a.page);
check('Home: no serious accessibility problems', !problems, problems);
check(
  'Signed out, "New meeting" asks to sign in',
  await waitFor(a, () => /\/login\?redirect=%2Fnew/.test(document.querySelector('[data-testid="new-meeting"]')?.getAttribute('href') ?? '')),
);

// ---------------------------------------------------------------- Ashok signs in and starts meetings from the home page
await a.page.goto(`${BASE}/login?redirect=%2F`);
await a.page.waitForSelector('[data-testid="login-email"]');
await a.page.type('[data-testid="login-email"]', DEV_ACCOUNT.email);
await a.page.type('[data-testid="login-password"]', DEV_ACCOUNT.password);
await click(a, '[data-testid="login-submit"]');
await a.page.waitForSelector('button[data-testid="new-meeting"]');
const meetingPath = () => a.page.evaluate(() => (/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(location.pathname) ? location.pathname.slice(1) : ''));
const started = Date.now();
await click(a, '[data-testid="new-meeting"]');
await a.page.waitForSelector('[data-testid="new-instant"]');
await click(a, '[data-testid="new-instant"]');
const oneClick = await waitFor(a, () => !!document.querySelector('[data-testid="join-button"]') && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(location.pathname));
check('"Start an instant meeting" opens the pre-join of a server-made code', oneClick, `${Date.now() - started} ms`);
check('The pre-join shows the meeting', await waitFor(a, () => document.querySelector('[data-testid="meeting-preview"]')?.textContent.includes('Ashok')));

// The Options gear: the full form, open, from the saved defaults. Hosts-only screen sharing for this one.
await a.page.goto(BASE);
await a.page.waitForSelector('button[data-testid="new-meeting"]');
await click(a, '[data-testid="new-meeting"]');
await a.page.waitForSelector('[data-testid="new-instant-options"]');
await click(a, '[data-testid="new-instant-options"]');
check('Options show the full meeting form', await waitFor(a, () => !!document.querySelector('[data-testid="meeting-setup"] [data-testid="meeting-options"]')));
await a.page.select('[data-testid="option-screenShare"]', 'hosts');
await sleep(400);
await shot(a, '4b-instant-options');
problems = await axeProblems(a.page);
check('Instant options: no serious accessibility problems', !problems, problems);
await click(a, '[data-testid="setup-submit"]');
check(
  '"Start now" opens the pre-join',
  await waitFor(a, () => !!document.querySelector('[data-testid="join-button"]') && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(location.pathname)),
);
CODE = await meetingPath();

const d = await browser('Dark', { theme: 'dark', language: 'ar' });
await d.page.goto(BASE);
check('Arabic home is right-to-left', await waitFor(d, () => document.documentElement.dir === 'rtl' && document.documentElement.classList.contains('dark')));
await shot(d, '2-home-dark-ar');
// Arabic isn't in the main bundle: it's fetched before the first render, so no English flashes.
check('Arabic text loaded', await waitFor(d, () => /[؀-ۿ]/.test(document.querySelector('h1')?.textContent ?? '')));
problems = await axeProblems(d.page);
check('Home (dark, Arabic): no serious accessibility problems', !problems, problems);
// A code DMeet never made: "No such meeting", in Arabic.
await d.page.goto(`${BASE}/zzz-zzzz-zzz`);
check(
  'A made-up code shows "No such meeting"',
  await waitFor(
    d,
    () =>
      document.querySelector('[data-testid="unavailable-title"]')?.dataset.reason === 'not-found' &&
      /[؀-ۿ]/.test(document.querySelector('[data-testid="unavailable-title"]').textContent),
  ),
);
await sleep(600);
await shot(d, '3b-not-found-dark-ar');
problems = await axeProblems(d.page);
check('No such meeting (dark, Arabic): no serious accessibility problems', !problems, problems);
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
check('Signed in, the name comes from the account', await waitFor(a, () => document.querySelector('[data-testid="display-name"]')?.readOnly === true));
await click(a, '[data-testid="join-button"]');
check('Ashok joined (room shown)', await waitFor(a, () => !!document.querySelector('[data-testid="meeting-room"]')));
check('Ashok is host (by his join ticket)', await waitFor(a, () => window.meeting.local?.role === 'host'));
await sleep(1200);
problems = await axeProblems(a.page);
check('Meeting room: no serious accessibility problems', !problems, problems);
await shot(a, '5-room-alone');

const b = await browser('Priya', { theme: 'dark' });
check('Priya joined', await join(b));
// The instant options reached the DMeet server: only hosts may share in this meeting.
check('Priya sees hosts-only screen sharing', await waitFor(b, () => window.meeting.info?.features?.screenShare === 'hosts'));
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
check(
  'Host controls start collapsed (Mute all still in the header)',
  await a.page.evaluate(
    () =>
      document.querySelector('[data-testid="host-controls-toggle"]')?.getAttribute('aria-expanded') === 'false' &&
      !document.querySelector('[data-testid="feature-chat"]') &&
      !!document.querySelector('[data-testid="mute-all"]'),
  ),
);
const peopleOverflow = () =>
  a.page.evaluate(() => {
    let c = document.querySelector('[data-testid="participant-row"]').parentElement;
    while (c && !/(auto|scroll)/.test(getComputedStyle(c).overflowY)) c = c.parentElement;
    return c.scrollWidth - c.clientWidth;
  });
check('People panel has no horizontal scroll', (await peopleOverflow()) === 0, `${await peopleOverflow()} px wider`);
await click(a, '[data-testid="host-controls-toggle"]');
check('Clicking "Host controls" opens the switches', await waitFor(a, () => !!document.querySelector('[data-testid="feature-chat"]')));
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

// ---------------------------------------------------------------- layouts, pin and spotlight
const ids = await a.page.evaluate(() => Object.fromEntries(window.meeting.allParticipants.map((p) => [p.displayName, p.id])));
const stageMain = (u) =>
  u.page.evaluate(() => {
    const m = document.querySelector('[data-testid="stage-main"]');
    return m ? { id: m.dataset.participant, reason: m.dataset.reason } : null;
  });
const mainIs = (u, id, reason) =>
  waitFor(
    u,
    ([id, reason]) => {
      const m = document.querySelector('[data-testid="stage-main"]');
      return !!m && m.dataset.participant === id && m.dataset.reason === reason;
    },
    [id, reason],
  );
const chooseLayout = async (u, value) => {
  await click(u, '[data-testid="control-layout"]');
  await u.page.waitForSelector(`[data-testid="layout-${value}"]`);
  await click(u, `[data-testid="layout-${value}"]`);
};
const tileAction = async (u, tileSelector, action) => {
  await u.page.waitForSelector(`${tileSelector} [data-testid="tile-menu"]`);
  await click(u, `${tileSelector} [data-testid="tile-menu"]`);
  await u.page.waitForSelector(`[data-testid="${action}"]`);
  await click(u, `[data-testid="${action}"]`);
};
const tileOf = (id) => `[data-testid="tile-remote"][data-participant="${id}"]`;

check(
  'Everyone starts in gallery view',
  await waitFor(b, () => !document.querySelector('[data-testid="stage-main"]') && document.querySelectorAll('[data-testid="tile-remote"]').length === 2),
);
await chooseLayout(b, 'speaker');
check(
  'Speaker view: someone else on the big tile, you in the filmstrip',
  await waitFor(
    b,
    (me) => {
      const m = document.querySelector('[data-testid="stage-main"]');
      return !!m && m.dataset.reason === 'speaker' && m.dataset.participant !== me && !!document.querySelector('[data-testid="stage-strip"] [data-testid="tile-local"]');
    },
    ids.Priya,
  ),
  JSON.stringify(await stageMain(b)),
);
await tileAction(b, tileOf(ids.Ravi), 'tile-pin');
check(
  'Priya pins Ravi: he is on her big tile, with the Pinned badge',
  (await mainIs(b, ids.Ravi, 'pin')) && !!(await b.page.$('[data-testid="stage-main"] [data-testid="badge-pinned"]')),
);
check('A pin is local: Ashok still has the gallery', !(await stageMain(a)));
await tileAction(b, '[data-testid="stage-main"]', 'tile-unpin');
check('Unpin goes back to speaker view', await waitFor(b, () => document.querySelector('[data-testid="stage-main"]')?.dataset.reason === 'speaker'));
await chooseLayout(b, 'gallery');
check('Priya back in gallery view', await waitFor(b, () => !document.querySelector('[data-testid="stage-main"]')));

if (!(await a.page.$('[data-testid="participant-row"]'))) await click(a, '[data-testid="control-people"]');
await a.page.waitForSelector(`[data-testid="participant-row"][data-participant="${ids.Ravi}"] [data-testid="row-menu"]`);
await click(a, `[data-testid="participant-row"][data-participant="${ids.Ravi}"] [data-testid="row-menu"]`);
await a.page.waitForSelector('[data-testid="tile-spotlight"]');
await click(a, '[data-testid="tile-spotlight"]');
check('Ravi is told he is spotlighted', await waitFor(c, () => document.body.innerText.includes("You're spotlighted for everyone")));
check(
  'Priya (gallery) gets Ravi spotlighted on her big tile, with the badge',
  (await mainIs(b, ids.Ravi, 'spotlight')) && !!(await b.page.$('[data-testid="stage-main"] [data-testid="badge-spotlighted"]')),
  JSON.stringify(await stageMain(b)),
);
check('Ravi does not see himself on the big tile', await waitFor(c, (id) => document.querySelector('[data-testid="stage-main"]')?.dataset.participant !== id, ids.Ravi));
const denied = await b.page.evaluate(async (id) => {
  const codes = [];
  for (const attempt of [() => window.meeting.spotlightParticipant(id), () => window.meeting.request('set-spotlight', { participantId: id, on: true })]) {
    codes.push(
      await attempt().then(
        () => 'ok',
        (e) => `${e.code} ${e.errorId}`,
      ),
    );
  }
  return codes;
}, ids.Ashok);
check(
  'A participant cannot spotlight (the SDK and the server both say forbidden 21002)',
  denied.length === 2 && denied.every((code) => code === 'forbidden 21002'),
  JSON.stringify(denied),
);

// Ravi's network changes: his spotlight stays.
const raviSockets = await c.page.evaluate(() => window.__sockets.length);
await c.page.evaluate(() => window.__sockets.at(-1).close());
check('Ravi reconnects', await waitFor(c, (n) => window.meeting.state === 'joined' && window.__sockets.length > n, raviSockets, 20000));
check('Priya still sees Ravi spotlighted after his network change', await mainIs(b, ids.Ravi, 'spotlight'));

// Priya chooses speaker view and reloads: a late joiner sees the spotlight, and her choice is remembered.
await chooseLayout(b, 'speaker');
await a.page.evaluate(() => window.meeting.setWaitingRoomEnabled(false));
await b.page.goto(`${BASE}/${CODE}?debug=true`);
await b.page.waitForSelector('[data-testid="display-name"]');
// The name she used is remembered.
if ((await b.page.$eval('[data-testid="display-name"]', (el) => el.value)) !== b.name) await b.page.type('[data-testid="display-name"]', b.name);
await click(b, '[data-testid="join-button"]');
const rejoined = await waitFor(b, () => !!document.querySelector('[data-testid="meeting-room"]'));
check('Priya rejoins after a reload', rejoined, rejoined ? '' : await b.page.evaluate(() => `${window.meeting?.state} | ${document.body.innerText.slice(0, 300)}`));
check('Late joiner Priya sees Ravi spotlighted', await mainIs(b, ids.Ravi, 'spotlight'));
check('Her layout choice was remembered (speaker)', await b.page.evaluate(() => JSON.parse(localStorage.getItem('dmeet.preferences') ?? '{}').state?.layout === 'speaker'));

await tileAction(a, '[data-testid="stage-main"]', 'tile-remove-spotlight');
check('Host removes the spotlight: Ashok is back in gallery view', await waitFor(a, () => !document.querySelector('[data-testid="stage-main"]')));
check('Priya is back in her speaker view', await waitFor(b, () => document.querySelector('[data-testid="stage-main"]')?.dataset.reason === 'speaker'));

if (layers.simulcast) {
  // Only the big tile gets the large layer; filmstrip tiles get the small one.
  const sizes = () =>
    b.page.evaluate(() => ({
      main: document.querySelector('[data-testid="stage-main"] video')?.videoWidth ?? 0,
      strip: [...document.querySelectorAll('[data-testid="stage-strip"] [data-testid="tile-remote"] video')].map((v) => v.videoWidth).filter((w) => w > 2),
    }));
  let s = await sizes();
  for (let i = 0; i < 30 && !(s.main > 640 && s.strip.length && s.strip.every((w) => w <= 320)); i++) {
    await sleep(500);
    s = await sizes();
  }
  check('Speaker view: big tile above 640 px, filmstrip at 320 px or less', s.main > 640 && s.strip.length > 0 && s.strip.every((w) => w <= 320), JSON.stringify(s));
}

// Screenshots: desktop (English, light) and a phone (Arabic, dark), speaker view with the tile menu open.
await chooseLayout(a, 'speaker');
await a.page.waitForSelector('[data-testid="stage-main"]');
await sleep(800);
await shot(a, '10b-speaker-view');
// From the keyboard, as someone without a mouse would: focus the tile's menu button, Enter opens it.
await a.page.focus('[data-testid="stage-main"] [data-testid="tile-menu"]');
await a.page.keyboard.press('Enter');
await a.page.waitForSelector('[data-testid="tile-pin"]');
await shot(a, '10c-tile-menu');
problems = await axeProblems(a.page);
check('Speaker view with the tile menu: no serious accessibility problems', !problems, problems);
await a.page.keyboard.press('Escape');
const escaped = await waitFor(a, () => !document.querySelector('[data-testid="tile-pin"]') && document.activeElement?.dataset.testid === 'tile-menu');
check(
  'Escape closes the menu and focus goes back to its button',
  escaped,
  escaped ? '' : await a.page.evaluate(() => `open: ${!!document.querySelector('[data-testid="tile-pin"]')}, focus: ${document.activeElement?.outerHTML.slice(0, 160)}`),
);

const lina = await browser('Lina', { theme: 'dark', language: 'ar' });
await lina.page.setViewport({ width: 390, height: 844 });
check('Lina joins on a phone (Arabic, dark)', await join(lina));
await click(lina, '[data-testid="control-more"]');
await lina.page.waitForSelector('[data-testid="layout-speaker"]');
await click(lina, '[data-testid="layout-speaker"]');
check(
  'Phone speaker view: big tile with the filmstrip below',
  await waitFor(lina, () => !!document.querySelector('[data-testid="stage-main"]') && !!document.querySelector('[data-testid="stage-strip"]')),
);
await sleep(1200);
await shot(lina, '10d-phone-speaker-ar-dark');
await click(lina, '[data-testid="stage-main"] [data-testid="tile-menu"]');
await lina.page.waitForSelector('[data-testid="tile-pin"]');
await shot(lina, '10e-phone-tile-menu-ar-dark');
problems = await axeProblems(lina.page);
check('Phone speaker view (Arabic, dark): no serious accessibility problems', !problems, problems);
await lina.page.keyboard.press('Escape');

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
  // Sharing again reuses the first share's m-line; it used to fail with media-error.
  const again = await a.page.evaluate(() =>
    window.meeting.startScreenShare().then(
      () => 'ok',
      (e) => e.message,
    ),
  );
  check('Sharing the screen a second time works', again === 'ok', again);
  if (again === 'ok') {
    check(
      'Priya sees the second share',
      await waitFor(b, () => !!document.querySelector('[data-testid="tile-screen"] video') && document.querySelector('[data-testid="tile-screen"] video').videoWidth > 0),
    );
    await a.page.evaluate(() => window.meeting.stopScreenShare());
    check('The second share ends for Priya', await waitFor(b, () => !document.querySelector('[data-testid="tile-screen"]')));
  }
} else check('Screen share', false, share);

// Only hosts may share in this meeting (set in the instant options).
check(
  'Priya’s Present button is turned off, saying only hosts can share',
  await waitFor(b, () => {
    const btn = document.querySelector('[data-testid="control-screen"]');
    return !!btn && btn.disabled && /hosts/i.test(btn.getAttribute('aria-label') ?? '');
  }),
);
check(
  'The SDK refuses Priya before the screen picker opens',
  (await b.page.evaluate(() =>
    window.meeting.startScreenShare().then(
      () => 'shared',
      (e) => `${e.code} ${e.errorId}`,
    ),
  )) === 'forbidden 21301',
);
// An app that skips that check: the DMeet server refuses too, and Priya's connection is left as it was.
const serverRefusal = await b.page.evaluate(() => {
  Object.defineProperty(window.meeting, 'canShareScreen', { get: () => true, configurable: true });
  return window.meeting.startScreenShare().then(
    () => 'shared',
    (e) => `${e.code} ${e.errorId} ${e.ref ?? ''}`,
  );
});
await b.page.evaluate(() => delete window.meeting.canShareScreen);
check('The DMeet server refuses Priya sharing her screen (21301, with a ref)', /^forbidden 21301 [0-9A-HJKMNP-TV-Z]{10}$/.test(serverRefusal), serverRefusal);
check(
  'Priya still has her call controls after the refusal',
  await waitFor(b, () => !!document.querySelector('[data-testid="control-mic"]') && !!document.querySelector('[data-testid="control-screen"]')),
);
const priyaSockets = await b.page.evaluate(() => {
  window.__sockets.at(-1).close();
  return window.__sockets.length;
});
check(
  'Priya reconnects after a network change following the refusal',
  await waitFor(b, (n) => window.meeting.state === 'joined' && window.__sockets.length > n, priyaSockets, 20000),
);
check(
  'Priya’s ICE restart is accepted (no refused screen offered again)',
  await waitFor(
    b,
    () => {
      const open = window.__pcs.filter((pc) => pc.connectionState !== 'closed');
      return open.length >= 2 && open.every((pc) => pc.signalingState === 'stable' && pc.connectionState === 'connected');
    },
    null,
    15000,
  ),
);
check('Ashok still sees Priya video after the refusal and her network change', await remoteVideo(a, 'Priya'));

// ---------------------------------------------------------------- end for all
await a.page.evaluate(() => window.meeting.endForAll());
check('Priya sees "meeting has ended"', await waitFor(b, () => !!document.querySelector('[data-testid="ended-title"]')));
await shot(b, '12-ended-dark');
// The instant link ended with the meeting (once the worker has stored the end).
let endedPage = false;
for (let i = 0; i < 8 && !endedPage; i++) {
  await b.page.goto(`${BASE}/${CODE}`);
  endedPage = await waitFor(b, () => document.querySelector('[data-testid="unavailable-title"]')?.dataset.reason === 'ended', null, 2500);
}
check('Reopening the link says "This meeting has ended"', endedPage);

// ---------------------------------------------------------------- host controls (meeting with chat off)
// Chat off from the options: participants see a notice instead of the composer, hosts can still write.
// Priya signs in here, so Ashok can keep her out after removing her (guests can't be kept out).
const PRIYA = { email: 'e2e-priya@dmeet.test', name: 'Priya', password: 'e2e-priya-password-1' };
await ensureAccount(PRIYA);
await b.page.goto(`${BASE}/login?redirect=%2F`);
await b.page.waitForSelector('[data-testid="login-email"]');
await b.page.type('[data-testid="login-email"]', PRIYA.email);
await b.page.type('[data-testid="login-password"]', PRIYA.password);
await click(b, '[data-testid="login-submit"]');
check('Priya signs in', await waitFor(b, () => !location.pathname.startsWith('/login')));

await a.page.goto(BASE);
await a.page.waitForSelector('button[data-testid="new-meeting"]');
await click(a, '[data-testid="new-meeting"]');
await a.page.waitForSelector('[data-testid="new-instant-options"]');
await click(a, '[data-testid="new-instant-options"]');
await a.page.waitForSelector('[data-testid="option-chat"]');
if ((await a.page.$eval('[data-testid="option-chat"]', (el) => el.getAttribute('aria-checked'))) !== 'false') await click(a, '[data-testid="option-chat"]');
await a.page.select('[data-testid="option-screenShare"]', 'everyone');
await click(a, '[data-testid="setup-submit"]');
await waitFor(a, () => !!document.querySelector('[data-testid="join-button"]') && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(location.pathname));
CODE = await meetingPath();
await a.page.goto(`${BASE}/${CODE}?debug=true`);
await a.page.waitForSelector('[data-testid="join-button"]');
await click(a, '[data-testid="join-button"]');
check('Ashok joined the meeting with chat off', await waitFor(a, () => !!document.querySelector('[data-testid="meeting-room"]')));
/** Joins whoever is on the pre-join; a remembered or signed-in name is kept. */
async function rejoin(u) {
  await u.page.goto(`${BASE}/${CODE}?debug=true`);
  await u.page.waitForSelector('[data-testid="display-name"]');
  if (!(await u.page.$eval('[data-testid="display-name"]', (el) => el.value))) await u.page.type('[data-testid="display-name"]', u.name);
  await click(u, '[data-testid="join-button"]');
  return waitFor(u, () => !!document.querySelector('[data-testid="meeting-room"]'));
}
check('Priya (signed in) joins', await rejoin(b));
check('Ravi joins', await rejoin(c));
await lina.page.setViewport({ width: 1366, height: 768 });
check('Lina joins on a wide screen (Arabic, dark)', await rejoin(lina));
const idOf = (name) => a.page.evaluate((n) => window.meeting.participants.find((p) => p.displayName === n)?.id, name);
await waitFor(a, () => window.meeting.participants.length >= 3);
const hc = { Priya: await idOf('Priya'), Ravi: await idOf('Ravi'), Lina: await idOf('Lina') };
const row = (id) => `[data-testid="participant-row"][data-participant="${id}"]`;
const openPeople = async () => {
  if (!(await a.page.$('[data-testid="participant-row"]'))) await click(a, '[data-testid="control-people"]');
  await a.page.waitForSelector('[data-testid="mute-all"]');
};
const toastWith = (u, text) => waitFor(u, (x) => [...document.querySelectorAll('[data-sonner-toast]')].some((t) => t.textContent.includes(x)), text);

// Chat off: a notice for participants, the composer for the host.
await click(c, '[data-testid="control-chat"]');
check(
  'Ravi sees the chat-off notice instead of the composer',
  await waitFor(c, () => !!document.querySelector('[data-testid="chat-off-notice"]') && !document.querySelector('[data-testid="chat-input"]')),
);
await click(c, '[data-testid="control-chat"]');
await click(a, '[data-testid="control-chat"]');
await a.page.waitForSelector('[data-testid="chat-input"]');
await a.page.type('[data-testid="chat-input"]', 'Hosts can still write');
await a.page.keyboard.press('Enter');
check(
  'The host can still send with chat off',
  await waitFor(
    a,
    () =>
      document.querySelector('[data-testid="meeting-room"]').textContent.includes('Hosts can still write') &&
      !document.querySelector('[data-sonner-toast] [data-testid="error-ref"]'),
  ),
);
await click(a, '[data-testid="control-chat"]');

// Lower all hands.
await b.page.evaluate(() => window.meeting.raiseHand());
await c.page.evaluate(() => window.meeting.raiseHand());
await openPeople();
check('"Lower all hands" shows the count', await waitFor(a, () => /2/.test(document.querySelector('[data-testid="lower-all-hands"]')?.textContent ?? '')));
await click(a, '[data-testid="lower-all-hands"]');
check(
  'Lower all hands lowers both hands',
  await waitFor(a, () => window.meeting.participants.every((p) => !p.handRaised) && !document.querySelector('[data-testid="lower-all-hands"]')),
);

// Mute all, without letting people unmute (hard mute).
await click(a, '[data-testid="mute-all"]');
await a.page.waitForSelector('[data-testid="mute-all-dialog"]');
await sleep(400);
await shot(a, '13a-mute-all-dialog');
problems = await axeProblems(a.page);
check('Mute all dialog: no serious accessibility problems', !problems, problems);
await click(a, '[data-testid="mute-all-allow-unmute"]');
await click(a, '[data-testid="mute-all-confirm"]');
for (const u of [b, c, lina]) {
  check(
    `${u.name} is muted and locked`,
    await waitFor(u, () => !window.meeting.isMicEnabled && !window.meeting.canUnmute && !!document.querySelector('[data-testid="mic-locked"]')),
  );
}
check('Ashok (host) can still unmute', await a.page.evaluate(() => window.meeting.canUnmute));

// Ravi tries anyway: the server refuses, and the toast carries "Error 21103 · Ref …" to copy.
const REF = /^[0-9A-HJKMNP-TV-Z]{10}$/;
async function refusedUnmute(u) {
  await click(u, '[data-testid="control-mic"]');
  const shown = await waitFor(u, () => {
    const el = document.querySelector('[data-sonner-toast] [data-testid="error-ref"]');
    return el?.getAttribute('data-error-id') === '21103' && /^[0-9A-HJKMNP-TV-Z]{10}$/.test(el.getAttribute('data-ref') ?? '');
  });
  return shown ? u.page.$eval('[data-sonner-toast] [data-testid="error-ref"]', (el) => el.getAttribute('data-ref')) : null;
}
const unmuteRef = await refusedUnmute(c);
await sleep(500); // the toast has finished sliding in
await shot(c, '13-error-ref-light');
check('A refused unmute shows a toast with Error 21103 and a ref', !!unmuteRef && REF.test(unmuteRef), String(unmuteRef));
check('Ravi’s mic stays off after the refusal', await c.page.evaluate(() => !window.meeting.isMicEnabled));
await c.page.$eval('[data-sonner-toast] [data-testid="error-ref-copy"]', (el) => el.click());
check(
  'Copy puts "Error 21103 · Ref …" on the clipboard',
  await waitFor(c, (ref) => navigator.clipboard.readText().then((x) => x.startsWith(`Error 21103 · Ref ${ref} · `)), unmuteRef, 5000),
);
check('The copy button says it copied', await waitFor(c, () => /\S/.test(document.querySelector('[data-sonner-toast] [data-testid="error-ref"] [aria-live]')?.textContent ?? '')));
problems = await axeProblems(c.page);
check('Error toast (light): no serious accessibility problems', !problems, problems);
// Dark and Arabic: the id and ref keep their order inside the right-to-left line.
const linaRef = await refusedUnmute(lina);
await sleep(500);
await shot(lina, '13-error-ref-dark-ar');
check('Arabic: the refused unmute toast shows Error 21103 and a ref', !!linaRef && linaRef !== unmuteRef, String(linaRef));
check(
  'Arabic: the reference line is translated, the id stays in Latin digits',
  await lina.page.evaluate(() => {
    const el = document.querySelector('[data-sonner-toast] [data-testid="error-ref"]');
    return /[؀-ۿ]/.test(el?.textContent ?? '') && /21103/.test(el?.textContent ?? '');
  }),
);
problems = await axeProblems(lina.page);
check('Error toast (dark, Arabic): no serious accessibility problems', !problems, problems);

// A dropped connection doesn't lift the hard mute.
const raviSockets2 = await c.page.evaluate(() => {
  window.__sockets.at(-1).close();
  return window.__sockets.length;
});
check('Ravi reconnects after a network change', await waitFor(c, (n) => window.meeting.state === 'joined' && window.__sockets.length > n, raviSockets2, 20000));
check('Ravi is still locked after reconnecting', await c.page.evaluate(() => !window.meeting.canUnmute && !window.meeting.isMicEnabled));

// Ask to unmute: Priya's toast action unmutes her once.
await a.page.waitForSelector(`${row(hc.Priya)} button[aria-label="Ask to unmute"]`);
await click(a, `${row(hc.Priya)} button[aria-label="Ask to unmute"]`);
check('Priya is allowed to unmute after the ask', await waitFor(b, () => window.meeting.canUnmute));
const unmuteAction = await waitFor(b, () => [...document.querySelectorAll('[data-sonner-toast] button')].some((x) => x.textContent.trim() === 'Unmute'));
if (unmuteAction) await b.page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast] button')].find((x) => x.textContent.trim() === 'Unmute').click());
check('The toast’s Unmute turns Priya’s mic on', unmuteAction && (await waitFor(b, () => window.meeting.isMicEnabled)));
check('Ravi still can’t unmute', await c.page.evaluate(() => !window.meeting.canUnmute));

// Let people unmute again.
await flipHostSwitch(a, 'feature-selfUnmute');
check('Ravi can unmute again', await waitFor(c, () => window.meeting.canUnmute && !document.querySelector('[data-testid="mic-locked"]')));
check('Ravi is told he can unmute again', await toastWith(c, 'You can unmute yourself again'));

// Chat on, reactions off.
await flipHostSwitch(a, 'feature-chat');
check('Chat turns on for Ravi', await waitFor(c, () => window.meeting.canChat));
await click(c, '[data-testid="control-chat"]');
check('Ravi gets the composer back', await waitFor(c, () => !!document.querySelector('[data-testid="chat-input"]')));
await click(c, '[data-testid="control-chat"]');
await flipHostSwitch(a, 'feature-reactions');
check('Reactions off: Ravi’s reaction button is turned off', await waitFor(c, () => document.querySelector('[data-testid="control-react"]')?.disabled === true));
check(
  'The SDK refuses a reaction with reactions off',
  (await c.page.evaluate(() =>
    window.meeting.sendReaction('👍').then(
      () => 'sent',
      (e) => `${e.code} ${e.errorId}`,
    ),
  )) === 'forbidden 21102',
);
await flipHostSwitch(a, 'feature-reactions');
check('Reactions back on', await waitFor(c, () => document.querySelector('[data-testid="control-react"]')?.disabled === false));

// ---- host controls 3: turn off chat for one person, ask to turn on camera
/** Opens someone's row menu in Ashok's People panel and picks an item. */
const rowMenuItem = async (id, testId) => {
  await openPeople();
  await click(a, `${row(id)} [data-testid="row-menu"]`);
  await a.page.waitForSelector(`[data-testid="${testId}"]`);
  await click(a, `[data-testid="${testId}"]`);
};
/** The test ids in someone's row menu (the menu is closed again afterwards). */
const rowMenuIds = async (u, id) => {
  await click(u, `${row(id)} [data-testid="row-menu"]`);
  await u.page.waitForSelector('[role="menu"]');
  const ids = await u.page.$$eval('[role="menu"] [data-testid]', (els) => els.map((el) => el.dataset.testid));
  await u.page.keyboard.press('Escape');
  return ids;
};
const chatNoticeReason = (u) =>
  waitFor(u, () => document.querySelector('[data-testid="chat-off-notice"]')?.dataset.reason === 'blocked' && !document.querySelector('[data-testid="chat-input"]'));
const sendRefusal = (u) =>
  u.page.evaluate(() =>
    window.meeting.sendMessage('x').then(
      () => 'sent',
      (e) => `${e.code} ${e.errorId}`,
    ),
  );

await rowMenuItem(hc.Ravi, 'row-block-chat');
await click(c, '[data-testid="control-chat"]');
check('Chat block: Ravi sees "a host turned off chat for you" instead of the composer', await chatNoticeReason(c));
check('Ravi is told a host turned off his chat', await toastWith(c, 'turned off chat for you'));
check('The SDK refuses Ravi’s message (21104)', (await sendRefusal(c)) === 'forbidden 21104');
const blockedRefusal = await c.page.evaluate(() => {
  Object.defineProperty(window.meeting, 'canChat', { get: () => true, configurable: true });
  return window.meeting.sendMessage('psst', { toId: window.meeting.participants.find((p) => p.displayName === 'Ashok').id }).then(
    () => 'sent',
    (e) => `${e.code} ${e.errorId} ${e.ref ?? ''}`,
  );
});
await c.page.evaluate(() => delete window.meeting.canChat);
check('The DMeet server refuses Ravi’s private message too (21104, with a ref)', /^forbidden 21104 [0-9A-HJKMNP-TV-Z]{10}$/.test(blockedRefusal), blockedRefusal);
await click(b, '[data-testid="control-chat"]');
check('Priya still has the composer', await waitFor(b, () => !!document.querySelector('[data-testid="chat-input"]')));
await b.page.type('[data-testid="chat-input"]', 'Ravi can still read this');
await b.page.keyboard.press('Enter');
check('Ravi still receives Priya’s message', await waitFor(c, () => document.querySelector('[data-testid="meeting-room"]').textContent.includes('Ravi can still read this')));
check('Ashok sees the chat-off mark on Ravi’s row', await waitFor(a, (sel) => !!document.querySelector(sel), `${row(hc.Ravi)} [data-testid="row-chat-blocked"]`));
await click(b, '[data-testid="control-people"]');
await b.page.waitForSelector(row(hc.Ravi));
check('Priya (a participant) doesn’t see the mark', !(await b.page.$(`${row(hc.Ravi)} [data-testid="row-chat-blocked"]`)));
await click(b, '[data-testid="control-people"]');
await sleep(500);
await shot(c, '13d-chat-blocked');
problems = await axeProblems(c.page);
check('Chat turned off for one person (light): no serious accessibility problems', !problems, problems);
await rowMenuItem(hc.Lina, 'row-block-chat');
await click(lina, '[data-testid="control-chat"]');
check('Arabic: Lina sees her chat-off notice', await chatNoticeReason(lina));
await sleep(500);
await shot(lina, '13e-chat-blocked-dark-ar');
problems = await axeProblems(lina.page);
check('Chat turned off for one person (dark, Arabic): no serious accessibility problems', !problems, problems);
await rowMenuItem(hc.Lina, 'row-allow-chat');
check('Lina gets the composer back', await waitFor(lina, () => !!document.querySelector('[data-testid="chat-input"]')));
await click(lina, '[data-testid="control-chat"]');

// The block holds across a rejoin (signed in) and a network change (guest).
await rowMenuItem(hc.Priya, 'row-block-chat');
check('Priya’s chat is turned off', await waitFor(b, () => window.meeting.local?.chatBlocked === true));
await b.page.evaluate(() => window.meeting.leave());
check('Priya (signed in) leaves and rejoins', await rejoin(b));
await click(b, '[data-testid="control-chat"]');
check('Priya’s chat is still off after rejoining', await chatNoticeReason(b));
await click(b, '[data-testid="control-chat"]');
const raviSockets3 = await c.page.evaluate(() => {
  window.__sockets.at(-1).close();
  return window.__sockets.length;
});
check('Ravi reconnects after a network change', await waitFor(c, (n) => window.meeting.state === 'joined' && window.__sockets.length > n, raviSockets3, 20000));
check('Ravi’s chat is still off after reconnecting', await c.page.evaluate(() => window.meeting.local?.chatBlocked === true && !window.meeting.canChat));

// Let Ravi chat again.
await rowMenuItem(hc.Ravi, 'row-allow-chat');
check('Ravi gets the composer back', await waitFor(c, () => !!document.querySelector('[data-testid="chat-input"]')));
check('Ravi is told he can chat again', await toastWith(c, 'You can chat again'));
await click(c, '[data-testid="control-chat"]');

// Making Priya co-host lifts her block; co-hosts can't be blocked, and can't turn off the host's camera.
await a.page.evaluate((id) => window.meeting.setRole(id, 'cohost'), hc.Priya);
check('A promotion lifts Priya’s chat block', await waitFor(b, () => window.meeting.canChat && window.meeting.local?.chatBlocked === false));
await openPeople();
check('No "Turn off their chat" for a co-host', !(await rowMenuIds(a, hc.Priya)).includes('row-block-chat'));
const ashokId = await b.page.evaluate(() => window.meeting.participants.find((p) => p.displayName === 'Ashok')?.id);
await click(b, '[data-testid="control-people"]');
await b.page.waitForSelector(row(ashokId));
check('Co-host Priya isn’t offered to turn off the host’s camera', !(await rowMenuIds(b, ashokId)).includes('row-stop-video'));
await click(b, '[data-testid="control-people"]');
check(
  'The DMeet server refuses a co-host turning off the host’s camera (21303)',
  (await b.page.evaluate(
    (id) =>
      window.meeting.stopParticipantVideo(id).then(
        () => 'stopped',
        (e) => `${e.code} ${e.errorId}`,
      ),
    ashokId,
  )) === 'forbidden 21303',
);
await a.page.evaluate((id) => window.meeting.setRole(id, 'participant'), hc.Priya);
check('Priya is a participant again, and can chat', await waitFor(b, () => !window.meeting.canModerate && window.meeting.canChat));

// Ask to turn on camera: one prompt, the camera stays off until Ravi chooses.
await c.page.evaluate(() => {
  window.__videoAsks = 0;
  window.meeting.on('videoRequested', () => window.__videoAsks++);
  return window.meeting.setCameraEnabled(false);
});
check('Ashok sees Ravi’s camera off', await waitFor(a, (id) => window.meeting.getParticipant(id)?.cameraOff === true, hc.Ravi));
await rowMenuItem(hc.Ravi, 'row-ask-video');
check('Ravi is asked to turn on his camera', await toastWith(c, 'asking you to turn on your camera'));
check('Ashok is told he asked', await toastWith(a, 'Asked Ravi to turn on their camera'));
await sleep(1000);
check('Ravi’s camera stays off until he chooses', await c.page.evaluate(() => !window.meeting.isCameraEnabled));
await rowMenuItem(hc.Ravi, 'row-ask-video');
await sleep(1000);
check('A second ask right away shows no second prompt', (await c.page.evaluate(() => window.__videoAsks)) === 1);
const cameraAction = await waitFor(c, () => [...document.querySelectorAll('[data-sonner-toast] button')].some((x) => x.textContent.trim() === 'Turn on camera'));
if (cameraAction) await c.page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast] button')].find((x) => x.textContent.trim() === 'Turn on camera').click());
check('The toast’s "Turn on camera" turns Ravi’s camera on', cameraAction && (await waitFor(c, () => window.meeting.isCameraEnabled)));
check('Ashok sees Ravi’s video again', await remoteVideo(a, 'Ravi'));
await waitFor(a, (id) => window.meeting.getParticipant(id)?.cameraOff === false, hc.Ravi);
const raviMenu = await rowMenuIds(a, hc.Ravi);
check('Ravi’s menu now offers "Turn off camera", not "Ask to turn on camera"', raviMenu.includes('row-stop-video') && !raviMenu.includes('row-ask-video'), raviMenu.join(','));

// A participant can't change what people can do.
check(
  'The DMeet server refuses set-features from a participant',
  /^forbidden 21002/.test(
    await c.page.evaluate(() =>
      window.meeting.setFeatures({ chat: false }).then(
        () => 'changed',
        (e) => `${e.code} ${e.errorId}`,
      ),
    ),
  ),
);

// Stop someone's screen share, then limit sharing to hosts.
const raviShare = await c.page.evaluate(() =>
  window.meeting.startScreenShare().then(
    () => 'ok',
    (e) => e.message,
  ),
);
check('Ravi shares his screen', raviShare === 'ok', raviShare);
if (raviShare === 'ok') {
  await waitFor(a, () => !!document.querySelector('[data-testid="tile-screen"]'));
  await click(a, `${row(hc.Ravi)} [data-testid="row-menu"]`);
  await a.page.waitForSelector('[data-testid="row-stop-share"]');
  await click(a, '[data-testid="row-stop-share"]');
  check('Stop share: the share ends for everyone', await waitFor(b, () => !document.querySelector('[data-testid="tile-screen"]'), null, 5000));
  check('Ravi is told a host stopped his share', (await waitFor(c, () => !window.meeting.isScreenSharing)) && (await toastWith(c, 'stopped your screen share')));
  const reshare = await c.page.evaluate(() =>
    window.meeting.startScreenShare().then(
      () => 'ok',
      (e) => e.message,
    ),
  );
  check('Ravi can share again after a host stopped it', reshare === 'ok', reshare);
  check('Priya sees Ravi’s new share', await waitFor(b, () => !!document.querySelector('[data-testid="tile-screen"]')));
  await openPeople();
  await flipHostSwitch(a, 'feature-screenShare');
  check('Only hosts may share now: Ravi’s share stops', await waitFor(c, () => !window.meeting.isScreenSharing && !window.meeting.canShareScreen));
  check('Ravi is told only hosts can share now', await toastWith(c, 'Only hosts can share now'));
}

// Remove Priya and keep her out; then let her back in.
await openPeople();
await click(a, `${row(hc.Priya)} [data-testid="row-menu"]`);
await a.page.waitForSelector('[role="menuitem"]');
await a.page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.includes('Remove from meeting')).click());
await a.page.waitForSelector('[data-testid="remove-dialog"]');
check('Remove: "Don’t let them rejoin" is on by default', (await a.page.$eval('[data-testid="remove-block"]', (el) => el.getAttribute('aria-checked'))) === 'true');
await sleep(400);
await shot(a, '13b-remove-dialog');
await click(a, '[data-testid="remove-confirm"]');
check('Priya is told she can’t rejoin', await waitFor(b, () => !!document.querySelector('[data-testid="ended-title"]') && /can.t rejoin/.test(document.body.textContent)));
check(
  'Ashok sees Priya under Removed',
  await waitFor(a, (id) => !!document.querySelector(`[data-testid="blocked-list"] [data-testid="blocked-row"][data-participant="${id}"]`), hc.Priya),
);
await sleep(400);
await shot(a, '13c-people-blocked');
problems = await axeProblems(a.page);
check('People panel with host controls: no serious accessibility problems', !problems, problems);
await b.page.goto(`${BASE}/${CODE}?debug=true`);
await b.page.waitForSelector('[data-testid="join-button"]');
await click(b, '[data-testid="join-button"]');
check('Priya can’t rejoin (20007)', await waitFor(b, () => /can.t rejoin/.test(document.body.textContent) && !document.querySelector('[data-testid="meeting-room"]')));
await click(a, `[data-testid="blocked-row"][data-participant="${hc.Priya}"] [data-testid="blocked-allow"]`);
check('Let back in: Priya leaves the Removed list', await waitFor(a, () => !document.querySelector('[data-testid="blocked-row"]')));
check('Priya rejoins after being let back in', await rejoin(b));

// A guest can't be kept out: Ashok is offered to lock the meeting.
await openPeople();
await waitFor(a, (id) => !!document.querySelector(`[data-testid="participant-row"][data-participant="${id}"] [data-testid="row-menu"]`), hc.Ravi);
await click(a, `${row(hc.Ravi)} [data-testid="row-menu"]`);
await a.page.waitForSelector('[role="menuitem"]');
await a.page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.includes('Remove from meeting')).click());
await a.page.waitForSelector('[data-testid="remove-confirm"]');
await click(a, '[data-testid="remove-confirm"]');
check('Ravi (a guest) is removed', await waitFor(c, () => !!document.querySelector('[data-testid="ended-title"]')));
check('Ashok is offered to lock the meeting', await toastWith(a, 'lock the meeting to keep them out'));
await a.page.evaluate(() => window.meeting.endForAll());

// ---------------------------------------------------------------- background effects (a meeting of their own)
await effectsChecks({ BASE, OUT, browser, check, waitFor, shot, click, sleep, remoteVideoRaw });

for (const u of [a, b, c, lina]) {
  const errs = u.errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|Download the React DevTools/.test(e));
  check(`${u.name}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
for (const u of [a, b, c, lina]) await u.browser.close();
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
