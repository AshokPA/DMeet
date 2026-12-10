/**
 * Writes what is derived from the error registry (src/error-ids.ts):
 * - the DMeetErrorId union inside src/error-ids.ts;
 * - the SDK table in README.md (between <!-- error-ids:start --> and <!-- error-ids:end -->);
 * - docs/errors.md, every id with its cause and English text.
 *
 * The cause of each id is the JSDoc above its entry, read with the TypeScript compiler.
 *
 *   npx tsx packages/core/scripts/error-docs.ts           # write
 *   npx tsx packages/core/scripts/error-docs.ts --check   # exit 1 if anything is out of date
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as registry from '../src/error-ids.ts';
import type { ErrorDef } from '../src/error-ids.ts';

const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const FILES = { registry: at('../src/error-ids.ts'), readme: at('../README.md'), docs: at('../../../docs/errors.md'), en: at('../../i18n/src/locales/en.json') };

/** Categories an SDK developer meets; the API's own categories are in docs/errors.md. */
const README_CATEGORIES = [20, 21, 30, 31, 40, 41, 50, 90, 91];

export interface DocEntry extends ErrorDef {
  name: string;
  cause: string;
}

/** Every entry with its name and the JSDoc cause, in file order. */
export function readEntries(): { entries: DocEntry[]; problems: string[] } {
  const text = readFileSync(FILES.registry, 'utf8');
  const source = ts.createSourceFile(FILES.registry, text, ts.ScriptTarget.Latest, true);
  const values = registry as unknown as Record<string, ErrorDef>;
  const entries: DocEntry[] = [];
  const problems: string[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      const name = decl.name.getText(source);
      const value = values[name];
      if (!value || typeof value !== 'object' || typeof value.id !== 'number') continue;
      const cause = ts
        .getJSDocCommentsAndTags(decl)
        .filter(ts.isJSDoc)
        .map((doc) => ts.getTextOfJSDocComment(doc.comment) ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cause) problems.push(`${name} (${value.id}) has no JSDoc stating its cause`);
      entries.push({ ...value, name, cause });
    }
  }
  return { entries, problems };
}

const cell = (s: string) => s.replace(/\|/g, '\\|');
const codeOf = (e: ErrorDef) => (e.apiCode ? `\`${e.code}\` (API: \`${e.apiCode}\`)` : `\`${e.code}\``);

function union(entries: DocEntry[]): string {
  const ids = entries.map((e) => e.id).sort((a, b) => a - b);
  // One id per line, as Prettier writes it, so format:check and --check agree.
  const lines = ids.map((id) => `  | ${id}`);
  return `// error-id-union:start\nexport type DMeetErrorId =\n${lines.join('\n')};\n// error-id-union:end`;
}

function readmeTable(entries: DocEntry[]): string {
  const rows = entries
    .filter((e) => README_CATEGORIES.includes(Math.floor(e.id / 1000)))
    .map((e) => `| ${e.id} | \`${e.name}\` | ${codeOf(e)} | ${cell(e.cause)}${e.retired ? ' *(retired)*' : ''} |`);
  return [
    '<!-- error-ids:start (written by packages/core/scripts/error-docs.ts; do not edit by hand) -->',
    '',
    '| Id | Name | Code | Cause |',
    '|---|---|---|---|',
    ...rows,
    '',
    '<!-- error-ids:end -->',
  ].join('\n');
}

function docsPage(entries: DocEntry[]): string {
  const en = JSON.parse(readFileSync(FILES.en, 'utf8')) as { errors?: Record<string, unknown> };
  const text = (id: number) => (typeof en.errors?.[String(id)] === 'string' ? (en.errors[String(id)] as string) : '');
  const out = [
    '# DMeet error ids',
    '',
    'Written by `packages/core/scripts/error-docs.ts` from `packages/core/src/error-ids.ts`; do not edit by hand.',
    '',
    'Every error DMeet reports has a five-digit id. The first two digits are the category. An id never changes meaning and is never reused. Apps show the translated text for the id (`errors.<id>` in `packages/i18n`) with a small "Error 20107 · Ref 7KQ2M9XD4P" line; the ref is the same string as in the server log line. `code` is the older string code, kept for apps written before ids.',
    '',
    'Reserved for the rest of the suite: 60-69 messaging and chat, 70-79 calendar, 80-89 one-to-one and group calls. Every other range not listed is reserved too.',
    '',
  ];
  for (const [cat, title] of Object.entries(registry.ERROR_CATEGORIES)) {
    const inCat = entries.filter((e) => Math.floor(e.id / 1000) === Number(cat));
    if (!inCat.length) continue;
    out.push(`## ${cat} ${title}`, '', '| Id | Name | Code | HTTP | Cause | What people see (English) |', '|---|---|---|---|---|---|');
    for (const e of inCat) {
      out.push(`| ${e.id} | \`${e.name}\` | ${codeOf(e)} | ${e.status ?? ''} | ${cell(e.cause)}${e.retired ? ' *(retired)*' : ''} | ${cell(text(e.id))} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

function replaceBetween(text: string, start: RegExp, end: string, replacement: string, file: string): string {
  const s = text.search(start);
  const e = text.indexOf(end, Math.max(s, 0));
  if (s < 0 || e < 0) throw new Error(`${file}: markers not found`);
  return text.slice(0, s) + replacement + text.slice(e + end.length);
}

/** The files as they should be: path → content. */
export function generate(): { files: Record<string, string>; problems: string[] } {
  const { entries, problems } = readEntries();
  const registryText = readFileSync(FILES.registry, 'utf8');
  const readme = readFileSync(FILES.readme, 'utf8');
  return {
    problems,
    files: {
      [FILES.registry]: replaceBetween(registryText, /\/\/ error-id-union:start/, '// error-id-union:end', union(entries), 'error-ids.ts'),
      [FILES.readme]: replaceBetween(readme, /<!-- error-ids:start/, '<!-- error-ids:end -->', readmeTable(entries), 'README.md'),
      [FILES.docs]: `${docsPage(entries)}\n`,
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check');
  const { files, problems } = generate();
  for (const p of problems) console.error(p);
  let stale = 0;
  for (const [file, content] of Object.entries(files)) {
    let current = '';
    try {
      current = readFileSync(file, 'utf8');
    } catch {
      // not written yet
    }
    if (current.replace(/\r\n/g, '\n') === content.replace(/\r\n/g, '\n')) continue;
    if (check) {
      console.error(`${file} is out of date: run npx tsx packages/core/scripts/error-docs.ts`);
      stale++;
    } else writeFileSync(file, content);
  }
  if (problems.length || stale) process.exit(1);
  if (!check) console.log('error docs written');
}
