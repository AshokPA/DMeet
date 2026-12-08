// Fails if any locale is missing a key from en.json, or has extra keys.
import fs from 'node:fs';
const dir = new URL('../src/locales/', import.meta.url);
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const en = new Set(flat(JSON.parse(fs.readFileSync(new URL('en.json', dir)))));
let ok = true;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'en.json')) {
  const keys = new Set(flat(JSON.parse(fs.readFileSync(new URL(file, dir)))));
  const missing = [...en].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !en.has(k));
  if (missing.length || extra.length) {
    ok = false;
    console.error(`${file}: missing [${missing.join(', ')}] extra [${extra.join(', ')}]`);
  }
}
// Every error code the API, the DMeet server or the SDK can produce has a message (errors.<code>) and
// is listed in KNOWN in src/errors.ts. Otherwise people would see "Something went wrong".
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const quoted = (text) => [...text.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
const codes = new Set([
  ...quoted(read('../../contracts/src/api.ts').match(/API_ERROR_CODES = \[([\s\S]*?)\]/)?.[1] ?? ''),
  ...quoted(read('../../core/src/protocol.ts').match(/export type ErrorCode =([\s\S]*?);/)?.[1] ?? ''),
  ...quoted(read('../../core/src/errors.ts').match(/export type DMeetErrorCode =([\s\S]*?);/)?.[1] ?? ''),
]);
if (codes.size < 10) {
  ok = false;
  console.error('error codes: could not read the code lists (did their declarations move?)');
}
const known = new Set(quoted(read('../src/errors.ts').match(/const KNOWN = \[([\s\S]*?)\]/)?.[1] ?? ''));
const enErrors = JSON.parse(fs.readFileSync(new URL('en.json', dir))).errors ?? {};
const notKnown = [...codes].filter((c) => !known.has(c));
const noMessage = [...codes].filter((c) => !(c in enErrors));
if (notKnown.length || noMessage.length) {
  ok = false;
  console.error(`error codes: not in KNOWN (src/errors.ts) [${notKnown.join(', ')}]; no errors.<code> message [${noMessage.join(', ')}]`);
}

if (!ok) process.exit(1);
console.log(`locales: all keys match en.json; all ${codes.size} error codes have a message`);
