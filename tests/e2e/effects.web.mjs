// Background effects in the React web app, run at the end of web.test.mjs in a meeting of their own.
// Mira uses effects (?effects=allow-software: headless Chrome may have only a software GPU); Omar
// receives her video and checks the picker in dark Arabic. Effects run in a worker on the device, so
// nothing here needs the DMeet server beyond an ordinary meeting.
import fs from 'node:fs';
import path from 'node:path';
import { createMeeting } from './lib/api.mjs';
import { axeProblems } from './a11y.mjs';

/** Sharpness of the outer band of the preview (the background): the variance of a Laplacian. */
const borderSharpness = (page, selector) =>
  page.evaluate((sel) => {
    const video = document.querySelector(sel);
    if (!video || video.videoWidth <= 2) return -1;
    const w = 320;
    const h = 180;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const g = (x, y) => {
      const i = (y * w + x) * 4;
      return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    };
    const values = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const border = x < w * 0.2 || x > w * 0.8 || y < h * 0.2 || y > h * 0.8;
        if (border) values.push(4 * g(x, y) - g(x - 1, y) - g(x + 1, y) - g(x, y - 1) - g(x, y + 1));
      }
    }
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    return values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  }, selector);

/** Several samples (the test camera's picture moves): the median. */
async function sharpness(page, selector, sleep) {
  const samples = [];
  for (let i = 0; i < 5; i++) {
    samples.push(await borderSharpness(page, selector));
    await sleep(150);
  }
  samples.sort((x, y) => x - y);
  return samples[2];
}

export async function effectsChecks({ BASE, OUT, browser, check: report, waitFor, shot, click, sleep, remoteVideoRaw }) {
  // A failed check prints the effects worker's messages afterwards (ready, started, errors with their cause),
  // so a failure says whether the engine failed, and why, or never got frames.
  let failed = false;
  const check = (name, ok, detail) => {
    if (!ok) failed = true;
    report(name, ok, detail);
  };
  const { code } = await createMeeting({ title: 'Effects meeting' });
  const url = (mode) => `${BASE}/${code}?debug=true&effects=${mode}`;
  const toastWith = (u, text) => waitFor(u, (x) => [...document.querySelectorAll('[data-sonner-toast]')].some((t) => t.textContent.includes(x)), text, 20000);
  const cameraLabel = (u) => u.page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'videoinput')?.label ?? '');
  const sentLabel = (u) => u.page.evaluate(() => window.meeting.local?.videoTrack?.label ?? null);
  const option = (key) => `[data-testid="effect-option"][data-effect="${key}"]`;
  const selected = (u, key) => waitFor(u, (sel) => !!document.querySelector(sel)?.querySelector('[data-testid="effect-selected"]'), option(key), 20000);

  // ------------------------------------------------ pre-join: choose blur, the preview's background blurs
  const m = await browser('Mira');
  await m.page.evaluateOnNewDocument(() => {
    window.__fxLog = [];
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', (e) => {
          const d = e.data;
          if (d && typeof d.type === 'string' && d.type !== 'frame' && d.type !== 'stats')
            window.__fxLog.push(`${(performance.now() / 1000).toFixed(1)}s ${JSON.stringify(d).slice(0, 300)}`);
        });
        this.addEventListener('error', (e) => window.__fxLog.push(`worker error: ${e.message}`));
      }
    };
  });
  // Every toast Mira sees, for failure details (they close after a few seconds).
  await m.page.evaluateOnNewDocument(() => {
    window.__toasts = [];
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1 && n.matches?.('[data-sonner-toast]')) window.__toasts.push(n.textContent);
    }).observe(document, { childList: true, subtree: true });
  });
  const seen = async () =>
    JSON.stringify(await m.page.evaluate(() => ({ cam: window.meeting?.isCameraEnabled, effect: window.meeting?.videoEffect?.type, toasts: window.__toasts.slice(-4) })));
  await m.page.goto(url('allow-software'));
  await m.page.waitForSelector('[data-testid="preview"]');
  check('Effects: pre-join preview plays', await waitFor(m, () => document.querySelector('[data-testid="preview"] video')?.videoWidth > 2, null, 10000));
  await sleep(500);
  const sharp = await sharpness(m.page, '[data-testid="preview"] video', sleep);
  await click(m, '[data-testid="effects-open"]');
  check('Effects: the picker opens on the pre-join', await waitFor(m, () => !!document.querySelector('[data-testid="effects-panel"] [data-testid="effect-option"]')));
  await click(m, option('blur-full'));
  check('Effects: blur is selected', await selected(m, 'blur-full'));
  const playing = await waitFor(m, () => document.querySelector('[data-testid="preview"] video')?.videoWidth > 2, null, 30000);
  await sleep(1500);
  const blurred = playing ? await sharpness(m.page, '[data-testid="preview"] video', sleep) : -1;
  check(
    'Effects: the preview background is blurred (sharpness drops by over half)',
    sharp > 0 && blurred >= 0 && blurred < sharp * 0.5,
    `${sharp.toFixed(1)} → ${blurred.toFixed(1)}`,
  );
  await shot(m, '20-effects-prejoin');
  let problems = await axeProblems(m.page);
  check('Effects picker (pre-join): no serious accessibility problems', !problems, problems);

  // ------------------------------------------------ join: the meeting sends the processed track
  const raw = await cameraLabel(m);
  await m.page.type('[data-testid="display-name"]', m.name);
  await click(m, '[data-testid="join-button"]');
  check('Effects: Mira joined', await waitFor(m, () => !!document.querySelector('[data-testid="meeting-room"]'), null, 30000));
  check('Effects: joined with blur on', await waitFor(m, () => window.meeting.videoEffect?.type === 'background-blur', null, 20000));
  check(
    'Effects: the sent track is the processed one, not the camera',
    await waitFor(m, (l) => !!window.meeting.local?.videoTrack && window.meeting.local.videoTrack.label !== l, raw),
    `camera "${raw}", sent "${await sentLabel(m)}"`,
  );

  const o = await browser('Omar', { theme: 'dark', language: 'ar' });
  // The unsupported state, before Omar joins (a fresh page: the test switch is read when the app loads).
  await o.page.goto(url('unsupported'));
  await o.page.waitForSelector('[data-testid="effects-open"]', { timeout: 15000 }).catch(() => undefined);
  await click(o, '[data-testid="effects-open"]').catch(() => undefined);
  check(
    'Effects: an unsupported device says why (software renderer)',
    await waitFor(o, () => document.querySelector('[data-testid="effects-unsupported"]')?.dataset.reason === 'software-renderer'),
  );
  await shot(o, '21-effects-unsupported-dark-ar');
  await o.page.goto(url('allow-software'));
  await o.page.waitForSelector('[data-testid="display-name"]');
  await o.page.type('[data-testid="display-name"]', o.name);
  await click(o, '[data-testid="join-button"]');
  check('Effects: Omar joined', await waitFor(o, () => !!document.querySelector('[data-testid="meeting-room"]'), null, 30000));
  check('Effects: Omar sees Mira’s processed video', await remoteVideoRaw(o, 'Mira'));

  // ------------------------------------------------ camera off and on: the effect stays
  await click(m, '[data-testid="control-camera"]');
  check('Effects: camera off', await waitFor(m, () => window.meeting.isCameraEnabled === false));
  await click(m, '[data-testid="control-camera"]');
  check(
    'Effects: camera on again, still processed',
    await waitFor(m, (l) => window.meeting.isCameraEnabled && window.meeting.videoEffect?.type === 'background-blur' && window.meeting.local?.videoTrack?.label !== l, raw, 20000),
  );

  // ------------------------------------------------ in-call panel: a picture, then none
  await click(m, '[data-testid="control-backgrounds"]');
  check('Effects: the in-call panel opens', await waitFor(m, () => !!document.querySelector('[data-testid="effects-panel"] [data-testid="effect-option"]')));
  await click(m, option('preset-lagoon'));
  check('Effects: a DMeet picture is on', await waitFor(m, () => window.meeting.videoEffect?.type === 'background-image', null, 20000));
  await sleep(800);
  await shot(m, '22-effects-panel');
  problems = await axeProblems(m.page);
  check('Effects panel (in call): no serious accessibility problems', !problems, problems);
  await click(m, option('none'));
  check(
    'Effects: none sends the camera itself again',
    await waitFor(m, (l) => window.meeting.videoEffect?.type === 'none' && window.meeting.local?.videoTrack?.label === l, raw, 20000),
  );

  // ------------------------------------------------ upload a picture, use it, remove it
  const fixture = path.join(OUT, 'effects-upload.png');
  const png = await m.page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2a7';
    ctx.fillRect(0, 0, 64, 36);
    ctx.fillStyle = '#f84';
    ctx.fillRect(20, 8, 24, 20);
    return c.toDataURL('image/png').split(',')[1];
  });
  fs.writeFileSync(fixture, Buffer.from(png, 'base64'));
  const input = await m.page.$('[data-testid="effects-upload"]');
  await input.uploadFile(fixture);
  check('Effects: the uploaded picture shows in the grid', await waitFor(m, () => !!document.querySelector('[data-testid="effect-option"][data-effect^="upload-"]')));
  const uploadedOn = await waitFor(m, () => window.meeting.videoEffect?.type === 'background-image', null, 20000);
  check('Effects: the uploaded picture is on', uploadedOn, uploadedOn ? '' : await seen());
  await click(m, '[data-testid="effect-remove"]');
  check(
    'Effects: removing it takes it out and turns the background off',
    await waitFor(m, () => !document.querySelector('[data-effect^="upload-"]') && window.meeting.videoEffect?.type === 'none', null, 20000),
  );

  // ------------------------------------------------ dark Arabic and a phone
  await click(o, '[data-testid="control-backgrounds"]');
  check('Effects (dark, Arabic): the panel opens', await waitFor(o, () => !!document.querySelector('[data-testid="effects-panel"] [data-testid="effect-option"]'), null, 20000));
  await sleep(800);
  await shot(o, '23-effects-panel-dark-ar');
  problems = await axeProblems(o.page);
  check('Effects panel (dark, Arabic): no serious accessibility problems', !problems, problems);
  await m.page.setViewport({ width: 390, height: 844 });
  await sleep(800);
  await shot(m, '24-effects-panel-phone');
  const fits = await m.page.evaluate(() => {
    const panel = document.querySelector('[data-testid="effects-panel"]');
    return !!panel && panel.scrollWidth <= panel.clientWidth + 1;
  });
  check('Effects: the panel fits a 390 px phone', fits);
  await m.page.setViewport({ width: 1366, height: 768 });

  // ------------------------------------------------ fail closed: the camera goes off, with error 30407
  await click(m, option('blur-soft'));
  check('Effects: soft blur on', await waitFor(m, () => window.meeting.videoEffect?.type === 'background-blur', null, 20000));
  await sleep(1000);
  const onLabel = await m.page.$eval('[data-testid="control-camera"]', (el) => el.getAttribute('aria-label'));
  await m.page.evaluate(() => window.__dmeetEffectsFail());
  const closed = await waitFor(m, () => window.meeting.isCameraEnabled === false && window.meeting.videoEffect?.type === 'none');
  check('Effects: a failed effect turns the camera off', closed, closed ? '' : await seen());
  check('Effects: the camera button shows off', await waitFor(m, (l) => document.querySelector('[data-testid="control-camera"]')?.getAttribute('aria-label') !== l, onLabel));
  check('Effects: a toast says why (error 30407)', await toastWith(m, '30407'));
  check('Effects: Omar sees Mira’s camera off', await waitFor(o, () => window.meeting.participants.find((p) => p.displayName === 'Mira')?.cameraOff === true));

  await m.page.evaluate(() => window.meeting.leave());
  await o.page.evaluate(() => window.meeting.leave());
  for (const u of [m, o]) {
    const errs = u.errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|Download the React DevTools/.test(e));
    check(`${u.name}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
  }
  if (failed) {
    const log = await m.page.evaluate(() => window.__fxLog ?? []).catch((err) => [`(log unavailable: ${err.message})`]);
    console.log(`      [Mira effects worker] ${log.length ? log.join('\n      [Mira effects worker] ') : 'no messages'}`);
  }
  await m.browser.close();
  await o.browser.close();
}
