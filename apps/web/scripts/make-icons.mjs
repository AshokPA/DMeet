// Renders apps/web/public/favicon.svg to favicon.ico (16, 32, 48 PNG entries) and apple-touch-icon.png (180).
// Usage: node apps/web/scripts/make-icons.mjs . (from the repo root; uses tests/e2e's puppeteer-core and Chrome)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const repo = process.argv[2];
const require = createRequire(join(repo, 'tests/e2e/package.json'));
const puppeteer = require('puppeteer-core');
const pub = join(repo, 'apps/web/public');
const svg = readFileSync(join(pub, 'favicon.svg'), 'utf8');

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();

async function png(size, { pad = 0, bg = null } = {}) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  const inner = size - pad * 2;
  await page.setContent(
    `<html><body style="margin:0;width:${size}px;height:${size}px;${bg ? `background:${bg}` : 'background:transparent'};display:flex;align-items:center;justify-content:center">` +
      svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) +
      '</body></html>',
  );
  return page.screenshot({ type: 'png', omitBackground: !bg, clip: { x: 0, y: 0, width: size, height: size } });
}

const sizes = [16, 32, 48];
const images = [];
for (const s of sizes) images.push(await png(s));

// ICO container with PNG-compressed entries.
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
const dir = Buffer.alloc(16 * sizes.length);
let offset = 6 + dir.length;
sizes.forEach((s, i) => {
  const o = i * 16;
  dir.writeUInt8(s, o);
  dir.writeUInt8(s, o + 1);
  dir.writeUInt8(0, o + 2);
  dir.writeUInt8(0, o + 3);
  dir.writeUInt16LE(1, o + 4);
  dir.writeUInt16LE(32, o + 6);
  dir.writeUInt32LE(images[i].length, o + 8);
  dir.writeUInt32LE(offset, o + 12);
  offset += images[i].length;
});
writeFileSync(join(pub, 'favicon.ico'), Buffer.concat([header, dir, ...images]));

// iOS rounds the corners itself and shows transparency as black: full square tile, brand colour behind.
const apple = await png(180, { bg: '#0f7d6c' });
writeFileSync(join(pub, 'apple-touch-icon.png'), apple);
await browser.close();
console.log('written favicon.ico and apple-touch-icon.png');
