// Run with tsx (npm run typecheck -w @dmeet/i18n). Fails if:
// - any locale is missing a key from en.json, or has extra keys;
// - an error id in the registry (packages/core/src/error-ids.ts) has no errors.<id> text in a locale,
//   or a text uses a {{placeholder}} the id doesn't send, or en and ar use different ones;
// - a category in use has no errors.category.<cc> text;
// - an email text (src/emails) is missing in a language, or uses other placeholders than the English one;
// - a legacy error code (contracts, protocol, SDK) has no errors.<code> message or isn't in KNOWN.
import fs from 'node:fs';
import * as registry from '../../core/src/error-ids.ts';

const dir = new URL('../src/locales/', import.meta.url);
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const load = (file) => JSON.parse(fs.readFileSync(new URL(file, dir)));
const locales = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const en = new Set(flat(load('en.json')));
let ok = true;
const fail = (msg) => {
  ok = false;
  console.error(msg);
};

for (const file of locales.filter((f) => f !== 'en.json')) {
  const keys = new Set(flat(load(file)));
  const missing = [...en].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !en.has(k));
  if (missing.length || extra.length) fail(`${file}: missing [${missing.join(', ')}] extra [${extra.join(', ')}]`);
}

// Error ids: every active id has a user text in every locale, with only the placeholders it sends.
const entries = Object.values(registry).filter((v) => v && typeof v === 'object' && typeof v.id === 'number');
const placeholders = (text) => [...String(text).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
for (const file of locales) {
  const errors = load(file).errors ?? {};
  for (const e of entries) {
    const text = errors[String(e.id)];
    if (typeof text !== 'string' || !text.trim()) {
      if (!e.retired || text !== undefined) fail(`${file}: no errors.${e.id} text`);
      continue;
    }
    const unknown = placeholders(text).filter((p) => !(e.params ?? []).includes(p));
    if (unknown.length) fail(`${file}: errors.${e.id} uses {{${unknown.join('}}, {{')}}}, which the id doesn't send`);
  }
  for (const cat of new Set(entries.map((e) => Math.floor(e.id / 1000)))) {
    if (typeof errors.category?.[String(cat)] !== 'string') fail(`${file}: no errors.category.${cat} text`);
  }
}
const enErrors = load('en.json').errors ?? {};
for (const file of locales.filter((f) => f !== 'en.json')) {
  const other = load(file).errors ?? {};
  for (const e of entries) {
    if (typeof other[String(e.id)] !== 'string' || typeof enErrors[String(e.id)] !== 'string') continue;
    if (placeholders(other[String(e.id)]).join() !== placeholders(enErrors[String(e.id)]).join()) fail(`${file}: errors.${e.id} has other placeholders than en.json`);
  }
}

// Email texts: the same keys and placeholders in every language, and a file for each app language.
const emails = new URL('../src/emails/', import.meta.url);
const emailTexts = (file) => {
  const messages = JSON.parse(fs.readFileSync(new URL(file, emails)));
  return new Map(Object.entries(messages).flatMap(([name, texts]) => Object.entries(texts).map(([k, v]) => [`${name}.${k}`, v])));
};
const enEmails = emailTexts('en.json');
for (const file of locales.filter((f) => f !== 'en.json')) {
  const other = emailTexts(file);
  for (const key of new Set([...enEmails.keys(), ...other.keys()])) {
    if (!enEmails.get(key)?.trim() || !other.get(key)?.trim()) fail(`emails/${file}: ${key} is missing here or in en.json`);
    else if (placeholders(enEmails.get(key)).join() !== placeholders(other.get(key)).join()) fail(`emails/${file}: ${key} has other placeholders than en.json`);
  }
}

// Legacy codes (servers older than error ids still send only these).
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const quoted = (text) => [...text.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
const codes = new Set([
  ...quoted(read('../../contracts/src/api.ts').match(/API_ERROR_CODES = \[([\s\S]*?)\]/)?.[1] ?? ''),
  ...quoted(read('../../core/src/protocol.ts').match(/export type ErrorCode =([\s\S]*?);/)?.[1] ?? ''),
  ...quoted(read('../../core/src/errors.ts').match(/export type DMeetErrorCode =([\s\S]*?);/)?.[1] ?? ''),
]);
if (codes.size < 10) fail('error codes: could not read the code lists (did their declarations move?)');
const known = new Set(quoted(read('../src/errors.ts').match(/const KNOWN = \[([\s\S]*?)\]/)?.[1] ?? ''));
const notKnown = [...codes].filter((c) => !known.has(c));
const noMessage = [...codes].filter((c) => !(c in enErrors));
if (notKnown.length || noMessage.length) fail(`error codes: not in KNOWN (src/errors.ts) [${notKnown.join(', ')}]; no errors.<code> message [${noMessage.join(', ')}]`);
if (entries.length < 100) fail('error ids: could not read the registry (packages/core/src/error-ids.ts)');

if (!ok) process.exit(1);
console.log(`locales: all keys match en.json; all ${entries.length} error ids and ${codes.size} legacy codes have a message`);
