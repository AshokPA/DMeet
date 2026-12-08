// Structural checks for check.sh. Usage: node checks.mjs <name>. Prints one line per problem; no output = pass.
// Run from the repo root (check.sh does).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(p, 'utf8');
const json = (p) => JSON.parse(read(p));
const walk = (dir, exts, out = []) => {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
};
const workspaces = () => {
  const dirs = ['middleware', 'tests/e2e'];
  for (const g of ['packages', 'services', 'apps']) for (const d of readdirSync(g)) if (existsSync(join(g, d, 'package.json'))) dirs.push(join(g, d));
  return dirs;
};

const checks = {
  /** F23: every error code the API, the protocol or the SDK can produce has a translated message. */
  'error-codes'() {
    const known = new Set([...read('packages/i18n/src/errors.ts').matchAll(/^\s+'([a-z-]+)',/gm)].map((m) => m[1]));
    const api = read('packages/contracts/src/api.ts').match(/API_ERROR_CODES = \[([\s\S]*?)\]/)?.[1] ?? '';
    const proto = read('packages/core/src/protocol.ts').match(/export type ErrorCode =([\s\S]*?);/)?.[1] ?? '';
    const sdk = read('packages/core/src/errors.ts').match(/export type DMeetErrorCode =([\s\S]*?);/)?.[1] ?? '';
    const codes = new Set([...`${api}${proto}${sdk}`.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]));
    const missing = [...codes].filter((c) => !known.has(c));
    if (missing.length) console.log(`no translated message (shows "Something went wrong"): ${missing.join(', ')}  (review F23)`);
  },
  /** F13: server data is fetched through hooks in @dmeet/shared, not in app pages. */
  'shared-queries'() {
    for (const f of walk('apps/web/src', ['.ts', '.tsx'])) {
      const s = read(f);
      const n = (s.match(/\buse(Query|Mutation|InfiniteQuery)\(/g) ?? []).length;
      // Queries over browser APIs (devices, permissions) are web-only and belong in the app. Only API data must be shared.
      if (n && /\bapi\.[a-zA-Z]+\(/.test(s)) console.log(`${f.replace(/\\/g, '/')}: ${n} query/mutation call(s); move to a hook in @dmeet/shared (review F13)`);
    }
  },
  /** F13: cache keys come from one queryKeys list, never written inline. */
  'query-keys'() {
    for (const f of [...walk('apps/web/src', ['.ts', '.tsx']), ...walk('packages/shared/src', ['.ts', '.tsx'])]) {
      const n = (read(f).match(/queryKey: \[\s*'/g) ?? []).length;
      if (n) console.log(`${f.replace(/\\/g, '/')}: ${n} inline query key(s)`);
    }
  },
  /** F14: the sellable and shared packages have unit tests. */
  'package-tests'() {
    for (const p of ['packages/core', 'packages/react', 'packages/shared', 'middleware']) {
      const tests = walk(p, ['.test.ts', '.test.tsx']).filter((f) => !f.includes('node_modules'));
      if (!tests.length) console.log(`${p}: no unit tests (review ${p === 'middleware' ? 'F8' : 'F14'})`);
    }
  },
  /** F15: the SDK packages ship a licence and a changelog. */
  'sdk-release'() {
    for (const p of ['packages/core', 'packages/react']) {
      for (const f of ['LICENSE', 'CHANGELOG.md']) if (!existsSync(join(p, f)) && !existsSync(join(p, `${f}.md`))) console.log(`${p}: no ${f} (review F15)`);
    }
  },
  /** F21: every workspace tsconfig extends the shared base and keeps the strict flags. */
  tsconfig() {
    if (!existsSync('tsconfig.base.json')) console.log('no root tsconfig.base.json (review F21)');
    for (const w of workspaces()) {
      for (const name of ['tsconfig.json', 'tsconfig.app.json']) {
        const p = join(w, name);
        if (!existsSync(p)) continue;
        const s = read(p);
        if (s.includes('"references"') && !s.includes('"compilerOptions"')) continue; // a solution file
        if (!s.includes('"extends"') && !/noUncheckedIndexedAccess"\s*:\s*true/.test(s))
          console.log(`${p.replace(/\\/g, '/')}: neither extends the base nor sets noUncheckedIndexedAccess`);
      }
    }
  },
  /** F22: services read configuration through a checked schema, not raw Number(process.env…). */
  config() {
    for (const f of [...walk('services', ['.ts']), ...walk('middleware/src', ['.ts'])]) {
      if (f.includes(`${'test'}`)) continue;
      const lines = read(f).split('\n');
      lines.forEach((l, i) => {
        if (/Number\(process\.env/.test(l)) console.log(`${f.replace(/\\/g, '/')}:${i + 1}: unchecked number from the environment (review F22)`);
      });
    }
  },
  /** F24: one Node version everywhere. */
  'node-pin'() {
    const engines = json('package.json').engines?.node;
    if (!engines) console.log('package.json has no "engines.node" (review F24)');
    if (!existsSync('.nvmrc') && !existsSync('.node-version')) console.log('no .nvmrc (review F24)');
  },
  /** F17: the worker has a retention job. */
  retention() {
    const src = walk('services/worker/src', ['.ts']).map(read).join('\n');
    if (!/retention|prune/i.test(src) || !/\.delete\(/.test(src)) console.log('the worker never deletes old events, samples or sessions (review F17)');
  },
  /** F26: services expose metrics. */
  metrics() {
    for (const w of ['services/api', 'services/worker', 'middleware']) {
      const deps = { ...json(join(w, 'package.json')).dependencies };
      if (!deps['prom-client'] && !Object.keys(deps).some((d) => d.startsWith('@opentelemetry/'))) console.log(`${w}: no metrics (review F26)`);
    }
  },
  /** F18: list endpoints that stop at a fixed size without a cursor. */
  'list-caps'() {
    for (const f of walk('services/api/src/routes', ['.ts'])) {
      const s = read(f);
      if (/nextCursor/.test(s)) continue;
      s.split('\n').forEach((l, i) => {
        if (/\.limit\((\d[\d_]*)\)/.test(l)) console.log(`${f.replace(/\\/g, '/')}:${i + 1}: ${l.trim().slice(0, 100)}`);
      });
    }
  },
  /** F20: StreamHub has one source of truth. */
  'streamhub-source'() {
    const build = read('setup/streamhub/build.sh');
    // Fixed when build.sh builds from the repo's streamhub/ folder (../../streamhub from setup/streamhub) instead of cloning upstream.
    if (existsSync('streamhub') && /git (clone|fetch)|UPSTREAM_REF=/.test(build) && !/\.\.\/\.\.\/streamhub|REPO_ROOT\/streamhub/.test(build)) {
      console.log('streamhub/ holds the source, but setup/streamhub/build.sh still downloads its own copy (review F20)');
    }
  },
  /** F25: size of the main web bundle, when a build exists. */
  bundle() {
    const dir = 'apps/web/dist/assets';
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir).filter((n) => /^index-.*\.js$/.test(n))) {
      const kb = Math.round(statSync(join(dir, f)).size / 1024);
      if (kb > 500) console.log(`${f}: ${kb} KB before compression (aim for under 500 KB; review F25)`);
    }
  },
};

const name = process.argv[2];
if (!checks[name]) {
  console.error(`unknown check "${name}". Known: ${Object.keys(checks).join(', ')}`);
  process.exit(2);
}
checks[name]();
