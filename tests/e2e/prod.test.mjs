// Checks the production build of the web app (apps/web/dist), which the dev-server tests don't:
// it is served with the Content-Security-Policy that deploy/install.sh gives Caddy, and every page
// must render real text (not translation keys) in English and Arabic, with no CSP violations.
// Needs: npm run build -w @dmeet/web first. No other services. Usage: npm run test:prod
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const DIST = fileURLToPath(new URL('../../apps/web/dist', import.meta.url));
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 4321;
// Keep in step with the Caddy header block in deploy/install.sh (wss://<domain> → wss://localhost here).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' wss://localhost",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('No production build: run `npm run build -w @dmeet/web` first.');
  process.exit(1);
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const server = http
  .createServer((req, res) => {
    if (req.url.startsWith('/api/')) return res.writeHead(503).end(); // no API: the app must still render
    let file = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT);

// CI runners (Ubuntu 24.04) don't allow Chrome's sandbox.
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(process.env.CI ? ['--no-sandbox'] : [])],
});
const KEY = /^[a-z]+(\.[a-zA-Z]+)+$/; // what an untranslated key looks like, e.g. home.title
for (const [route, language] of [
  ['/', 'en'],
  ['/', 'ar'],
  ['/login', 'en'],
  ['/abc-defg-hij', 'en'],
  ['/abc-defg-hij', 'ar'],
]) {
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => /Content Security Policy|Refused to|react-i18next::/.test(m.text()) && problems.push(m.text().slice(0, 160)));
  page.on('pageerror', (e) => problems.push(e.message.slice(0, 160)));
  await page.evaluateOnNewDocument((lang) => localStorage.setItem('dmeet.preferences', JSON.stringify({ state: { language: lang, theme: 'dark' }, version: 1 })), language);
  await page.goto(`http://localhost:${PORT}${route}`, { waitUntil: 'networkidle0' }).catch(() => undefined);
  await page.waitForSelector('h1, h2', { timeout: 10000 }).catch(() => undefined);
  const seen = await page.evaluate(() => ({
    heading: document.querySelector('h1, h2')?.textContent?.trim() ?? '',
    dir: document.documentElement.dir,
    dark: document.documentElement.classList.contains('dark'),
  }));
  const label = `${route} (${language})`;
  check(`${label}: heading is real text`, !!seen.heading && !KEY.test(seen.heading), seen.heading);
  if (language === 'ar') check(`${label}: Arabic, right-to-left`, /[\u0600-\u06FF]/.test(seen.heading) && seen.dir === 'rtl', `${seen.dir} ${seen.heading}`);
  check(`${label}: theme applied before the app (theme-init.js)`, seen.dark);
  check(`${label}: no CSP violations or errors`, problems.length === 0, [...new Set(problems)].join(' | '));
  await page.close();
}
await browser.close();
server.close();

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
