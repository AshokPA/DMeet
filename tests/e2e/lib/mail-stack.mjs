// A DMeet API and worker of the test's own, sending to a mail catcher on this machine. They use their own
// Valkey database and ports, so the developer's running worker (and any real mailbox it has) is never
// involved. The web app comes from the running dev server, through a small proxy.
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { Redis } from 'ioredis';
import postgres from 'postgres';
import { startMailCatcher } from './mail-catcher.mjs';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const VALKEY = process.env.TEST_VALKEY_URL ?? 'redis://localhost:6379/5';
const API_PORT = 4101;
const WEB_PORT = 5199;
const WEB = `http://localhost:${WEB_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Every request looks like it comes from another address, so the per-address limits don't stop the test. */
let requests = 0;
const address = () => `10.${(++requests >> 16) & 255}.${(requests >> 8) & 255}.${requests & 255}`;

/** Node itself, not npm: on Windows, stopping npm leaves its node process running. */
function service(name, env, log) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: `${ROOT}/services/${name}`,
    env: { ...process.env, VALKEY_URL: VALKEY, METRICS_PORT: '0', LOG_LEVEL: 'debug', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => log.push(String(d)));
  const gone = new Promise((resolve) => child.on('exit', resolve));
  return {
    async stop() {
      child.kill();
      await gone;
    },
  };
}

/** /api goes to the test's API, everything else (and Vite's socket) to the dev server. */
async function startProxy(webPort) {
  const target = (url) => (url.startsWith('/api/') ? API_PORT : webPort);
  const server = http.createServer((req, res) => {
    const up = http.request(
      {
        host: 'localhost',
        port: target(req.url),
        path: req.url,
        method: req.method,
        headers: { ...req.headers, ...(req.url.startsWith('/api/') ? { 'x-forwarded-for': address() } : {}) },
      },
      (answer) => {
        res.writeHead(answer.statusCode, answer.headers);
        answer.pipe(res);
      },
    );
    up.on('error', () => res.destroy());
    req.pipe(up);
  });
  server.on('upgrade', (req, socket, head) => {
    const up = net.connect(webPort, 'localhost', () => {
      const lines = Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`);
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(WEB_PORT, resolve));
  return server;
}

export async function startMailStack({ webUrl }) {
  const redis = new Redis(VALKEY);
  // Left over from a test that was stopped. Database 5 is only for this test.
  if (redis.options.db === 0) throw new Error('TEST_VALKEY_URL must not be database 0');
  await redis.flushdb();
  const catcher = await startMailCatcher();
  const log = [];
  const common = { PUBLIC_WEB_URL: WEB, API_PORT: String(API_PORT), API_HOST: '127.0.0.1' };
  const mail = {
    SMTP_HOST: 'localhost',
    SMTP_PORT: String(catcher.port),
    SMTP_USER: '',
    SMTP_PASSWORD: '',
    MAIL_FROM: 'dmeet@example.test',
    MAIL_FROM_NAME: 'DMeet',
    MAIL_REPLY_TO: '',
  };
  const api = service('api', common, log);
  let worker = service('worker', { ...common, ...mail, WORKER_NAME: 'e2e-mail' }, log);
  const proxy = await startProxy(Number(new URL(webUrl).port));

  const stack = {
    web: WEB,
    catcher,
    redis,
    /** Everything both services logged. */
    log: () => log.join(''),
    /** One API request to the test's API: `{ status, json }`, never throwing for an error answer. */
    async request(method, path, { body, token, from = address() } = {}) {
      const res = await fetch(`http://127.0.0.1:${API_PORT}/api/v1${path}`, {
        method,
        headers: { 'x-forwarded-for': from, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, json: await res.json().catch(() => null) };
    },
    /** Forgets how often someone asked for a reset or typed a wrong password. */
    async clearLimits() {
      const keys = await redis.keys('dmeet:password-*');
      if (keys.length) await redis.del(...keys);
    },
    async deactivate(email) {
      const sql = postgres(process.env.DATABASE_URL ?? 'postgres://dmeet:dmeet@localhost:5432/dmeet', { max: 1 });
      const rows = await sql`update users set status = 'deactivated' where email = ${email} returning id`;
      await sql.end();
      return rows.length === 1;
    },
    /** Stops the worker and forgets its status, as when it has been down for 3 minutes. */
    async stopWorker() {
      await worker?.stop();
      worker = null;
      await redis.del('dmeet:mail:status');
    },
    async close() {
      proxy.closeAllConnections();
      proxy.close();
      await Promise.all([api.stop(), worker?.stop()]);
      await catcher.close();
      await redis.flushdb().catch(() => {});
      redis.disconnect();
    },
  };
  for (const end = Date.now() + 40_000; ; await sleep(300)) {
    const ready = await stack.request('GET', '/auth/options').catch(() => null);
    if (ready?.json?.email) return stack;
    if (Date.now() > end) {
      await stack.close();
      throw new Error(`the test's API and worker did not start:\n${stack.log().slice(-2000)}`);
    }
  }
}
