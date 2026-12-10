// Quick media check: two users join; prints each one's local camera width and the remote video widths received.
// Needs the DMeet API too: the meeting is made there (no host yet and join-before-host on, so both go straight in).
import puppeteer from 'puppeteer-core';
import { createMeeting } from './lib/api.mjs';
const M = (await createMeeting({ title: 'Pair check' })).code;
async function user(name) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  await page.goto(`http://localhost:3000/?m=${M}&debug=true`);
  await page.type('#display-name', name);
  await page.click('#join-btn');
  await page.waitForFunction(() => window.meeting?.state === 'joined');
  return { browser, page };
}
const a = await user('A');
const b = await user('B');
await new Promise((r) => setTimeout(r, 6000));
const probe = (u) =>
  u.page.evaluate(() => ({
    local: document.querySelector('.tile.local video')?.videoWidth ?? -1,
    remote: [...document.querySelectorAll('.tile:not(.local) video')].map((v) => v.videoWidth),
    remoteTrack: window.meeting.participants.map((p) => !!p.videoTrack),
  }));
console.log('A', JSON.stringify(await probe(a)), '| B', JSON.stringify(await probe(b)));
await a.browser.close();
await b.browser.close();
