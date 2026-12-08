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
if (!ok) process.exit(1);
console.log('locales: all keys match en.json');
