// Draws DMeet's six preset backgrounds (original abstract art in the Lagoon and Coral palette) and saves them
// as WebP: 1280×720 (at most 150 KB each) and 320×180 thumbnails, in apps/web/src/assets/backgrounds.
// Usage: node apps/web/scripts/make-backgrounds.mjs . (from the repo root; uses tests/e2e's puppeteer-core and Chrome)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const repo = resolve(process.argv[2] ?? '.');
const require = createRequire(join(repo, 'tests/e2e/package.json'));
const puppeteer = require('puppeteer-core');
const out = join(repo, 'apps/web/src/assets/backgrounds');
mkdirSync(out, { recursive: true });

/** Runs in the page: draws one preset on a 1280×720 canvas. A seeded random keeps every run identical. */
function draw(id) {
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  let seed = [...id].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) >>> 0;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const linear = (x0, y0, x1, y1, stops) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    return g;
  };
  const glow = (x, y, r, color, blur = 60) => {
    c.save();
    c.filter = `blur(${blur}px)`;
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.restore();
  };
  const wave = (y, amp, len, phase, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) c.lineTo(x, y + Math.sin(x / len + phase) * amp + Math.sin(x / (len * 2.7) + phase * 1.7) * amp * 0.5);
    c.lineTo(W, H);
    c.closePath();
    c.fill();
  };
  const vignette = (strength) => {
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${strength})`);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  };

  switch (id) {
    case 'lagoon':
      c.fillStyle = linear(0, 0, 0, H, [
        [0, '#0f8f78'],
        [0.55, '#0b7a66'],
        [1, '#05372f'],
      ]);
      c.fillRect(0, 0, W, H);
      glow(W * 0.82, H * 0.12, 220, 'rgba(139,230,209,0.45)', 90);
      wave(H * 0.58, 26, 140, 0.4, 'rgba(52,201,168,0.22)');
      wave(H * 0.68, 22, 120, 2.1, 'rgba(52,201,168,0.20)');
      wave(H * 0.8, 18, 100, 4.0, 'rgba(4,32,26,0.35)');
      vignette(0.25);
      break;
    case 'coral':
      c.fillStyle = linear(0, 0, W, H, [
        [0, '#ffe8de'],
        [0.45, '#ffb79f'],
        [0.8, '#ff7d56'],
        [1, '#c4502a'],
      ]);
      c.fillRect(0, 0, W, H);
      glow(W * 0.2, H * 0.25, 200, 'rgba(255,250,240,0.7)', 80);
      glow(W * 0.75, H * 0.75, 260, 'rgba(178,61,23,0.35)', 100);
      for (let i = 0; i < 6; i++) glow(rand() * W, rand() * H, 30 + rand() * 60, 'rgba(255,255,255,0.18)', 25);
      break;
    case 'dusk':
      c.fillStyle = linear(0, 0, 0, H, [
        [0, '#0b1622'],
        [0.6, '#16243a'],
        [1, '#22183a'],
      ]);
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 14; i++) {
        const warm = rand() > 0.55;
        glow(rand() * W, rand() * H * 0.9, 18 + rand() * 46, warm ? 'rgba(255,125,86,0.32)' : 'rgba(52,201,168,0.3)', 14 + rand() * 18);
      }
      c.fillStyle = 'rgba(241,246,244,0.55)';
      for (let i = 0; i < 40; i++) c.fillRect(rand() * W, rand() * H * 0.6, 1.5, 1.5);
      vignette(0.35);
      break;
    case 'paper': {
      c.fillStyle = linear(0, 0, W, H, [
        [0, '#f6f5f1'],
        [1, '#e9e4d9'],
      ]);
      c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(160,150,130,0.18)';
      c.lineWidth = 1;
      for (let x = 40; x < W; x += 40) {
        c.beginPath();
        c.moveTo(x + 0.5, 0);
        c.lineTo(x + 0.5, H);
        c.stroke();
      }
      for (let y = 40; y < H; y += 40) {
        c.beginPath();
        c.moveTo(0, y + 0.5);
        c.lineTo(W, y + 0.5);
        c.stroke();
      }
      const block = (x, y, w, h, color) => {
        c.save();
        c.shadowColor = 'rgba(60,50,30,0.18)';
        c.shadowBlur = 30;
        c.shadowOffsetY = 12;
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(x, y, w, h, 18);
        c.fill();
        c.restore();
      };
      block(W * 0.07, H * 0.14, 260, 170, '#dcf2ec');
      block(W * 0.72, H * 0.2, 220, 300, '#ffe8de');
      block(W * 0.12, H * 0.62, 180, 120, 'rgba(11,122,102,0.85)');
      vignette(0.12);
      break;
    }
    case 'canopy':
      c.fillStyle = linear(0, 0, 0, H, [
        [0, '#eef7f3'],
        [0.5, '#dcf2ec'],
        [1, '#bfe6da'],
      ]);
      c.fillRect(0, 0, W, H);
      glow(W * 0.7, H * 0.18, 160, 'rgba(255,232,222,0.9)', 70);
      wave(H * 0.48, 34, 170, 0.8, 'rgba(139,230,209,0.7)');
      wave(H * 0.6, 30, 150, 2.6, 'rgba(52,201,168,0.75)');
      wave(H * 0.73, 26, 130, 4.2, 'rgba(11,122,102,0.85)');
      wave(H * 0.86, 20, 110, 5.5, 'rgba(7,90,76,0.95)');
      break;
    case 'studio': {
      c.fillStyle = '#141d1b';
      c.fillRect(0, 0, W, H);
      const spot = c.createRadialGradient(W * 0.5, -H * 0.1, 40, W * 0.5, H * 0.3, W * 0.65);
      spot.addColorStop(0, 'rgba(241,246,244,0.32)');
      spot.addColorStop(1, 'rgba(241,246,244,0)');
      c.fillStyle = spot;
      c.fillRect(0, 0, W, H);
      c.fillStyle = linear(0, H * 0.72, 0, H, [
        [0, 'rgba(0,0,0,0)'],
        [1, 'rgba(0,0,0,0.45)'],
      ]);
      c.fillRect(0, H * 0.72, W, H * 0.28);
      glow(W * 0.12, H * 0.8, 120, 'rgba(255,125,86,0.16)', 70);
      vignette(0.45);
      break;
    }
  }
  // Faint grain, so the gradients don't band after compression.
  const img = c.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 5;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
  window.__canvas = canvas;
}

/** Encodes the drawn canvas at a size, lowering the quality until it fits the budget. */
function encode(width, height, budget) {
  const src = window.__canvas;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(src, 0, 0, width, height);
  for (let q = 0.86; q >= 0.4; q -= 0.06) {
    const url = canvas.toDataURL('image/webp', q);
    const bytes = Math.floor(((url.length - url.indexOf(',') - 1) * 3) / 4);
    if (bytes <= budget) return url;
  }
  return canvas.toDataURL('image/webp', 0.4);
}

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
for (const id of ['lagoon', 'coral', 'dusk', 'paper', 'canopy', 'studio']) {
  await page.evaluate(draw, id);
  for (const [suffix, w, h, budget] of [
    ['', 1280, 720, 150_000],
    ['-thumb', 320, 180, 20_000],
  ]) {
    const url = await page.evaluate(encode, w, h, budget);
    const bytes = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    writeFileSync(join(out, `${id}${suffix}.webp`), bytes);
    console.log(`${id}${suffix}.webp ${bytes.length} bytes`);
  }
}
await browser.close();
