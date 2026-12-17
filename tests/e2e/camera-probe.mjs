// Camera probe, no DMeet server involved: three headless browsers use the test camera at once and print the
// video width. Anything but 1280 means the test camera is broken, not DMeet. Usage: npm run probe -w dmeet-e2e
import { launchChrome } from './lib/chrome.mjs';
const variant = process.argv[2] || 'sdk';
async function probe(i) {
  const browser = await launchChrome();
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/?probe');
  const r = await page.evaluate(async (variant) => {
    const video = variant === 'sdk' ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } : true;
    const s = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    const v = document.createElement('video');
    v.muted = true;
    v.autoplay = true;
    v.srcObject = new MediaStream(s.getVideoTracks());
    document.documentElement.append(v);
    await new Promise((r) => setTimeout(r, 3000));
    return `vw=${v.videoWidth} rs=${v.readyState} settings=${JSON.stringify(s.getVideoTracks()[0].getSettings().width)}`;
  }, variant);
  await browser.close();
  return `browser${i}: ${r}`;
}
const rs = await Promise.all([1, 2, 3].map(probe));
console.log(variant, rs.join(' | '));
