import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import * as registry from '../src/error-ids.js';
import type { ErrorDef } from '../src/error-ids.js';
import type { DMeetErrorCode } from '../src/errors.js';

const entries = Object.entries(registry).filter((e): e is [string, ErrorDef] => !!e[1] && typeof e[1] === 'object' && 'id' in e[1]);
const snapshot = JSON.parse(readFileSync(new URL('./error-ids.snapshot.json', import.meta.url), 'utf8')) as Record<string, string>;

/** Codes the SDK and the DMeet server use (protocol ErrorCode plus the SDK's own). */
const WIRE_AND_SDK_CODES = [
  'invalid-request',
  'not-joined',
  'already-joined',
  'forbidden',
  'not-found',
  'meeting-locked',
  'meeting-ended',
  'meeting-not-found',
  'service-unavailable',
  'denied',
  'media-server-error',
  'ticket-required',
  'ticket-invalid',
  'meeting-full',
  'rate-limited',
  'internal-error',
  'connection-failed',
  'timeout',
  'webrtc-not-supported',
  'media-permission-denied',
  'media-device-not-found',
  'media-error',
  'invalid-state',
] as const satisfies readonly DMeetErrorCode[];
/** Made by the api-client itself, never by the API. */
const API_CLIENT_CODES = ['unauthorized', 'network-error'];

/** Ids kept as one on purpose, so nobody can learn what exists (see their JSDoc). Never split them. */
const MERGED_ON_PURPOSE = {
  10005: 'WRONG_EMAIL_OR_PASSWORD',
  10108: 'PASSWORD_RESET_LINK_INVALID',
  12001: 'MEETING_NOT_FOUND',
  13002: 'SESSION_NOT_FOUND',
  20102: 'JOIN_TICKET_INVALID',
};

const placeholders = (message: string) => [...message.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe('error registry', () => {
  it('has unique five-digit ids, never xx000', () => {
    const ids = entries.map(([, e]) => e.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
      assert.ok(Number.isInteger(id) && id > 10000 && id <= 99999, `${id} is out of range`);
      assert.notEqual(id % 1000, 0, `${id}: xx000 is never an id`);
    }
  });

  it('puts every id in a listed category', () => {
    for (const [name, e] of entries) assert.ok(Math.floor(e.id / 1000) in registry.ERROR_CATEGORIES, `${name} (${e.id}) is in a reserved or unknown category`);
  });

  it('names entries in unique UPPER_SNAKE', () => {
    for (const [name] of entries) assert.match(name, /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/);
  });

  it('declares exactly the placeholders its message uses', () => {
    for (const [name, e] of entries) assert.deepEqual(placeholders(e.message), [...(e.params ?? [])].sort(), name);
  });

  it('keeps a legacy code every client knows', () => {
    for (const [name, e] of entries) {
      const known = (WIRE_AND_SDK_CODES as readonly string[]).includes(e.code) || e.status !== undefined || API_CLIENT_CODES.includes(e.code);
      assert.ok(known, `${name}: code "${e.code}" is not a protocol or SDK code, and the entry has no HTTP status`);
    }
  });

  it('never removes or reuses an id (test/error-ids.snapshot.json is append-only)', () => {
    const byId = new Map(entries.map(([name, e]) => [String(e.id), name]));
    for (const [id, name] of Object.entries(snapshot)) assert.equal(byId.get(id), name, `id ${id} was ${name}`);
    for (const [id, name] of byId) assert.ok(snapshot[id], `${name} (${id}) is new: add it to test/error-ids.snapshot.json`);
  });

  it('keeps the merged-on-purpose ids merged', () => {
    for (const [id, name] of Object.entries(MERGED_ON_PURPOSE)) {
      const entry = (registry as unknown as Record<string, ErrorDef>)[name];
      assert.equal(entry?.id, Number(id), name);
    }
  });

  it('fills placeholders, and leaves unknown ones', () => {
    assert.equal(registry.formatErrorMessage(registry.CUSTOM_ROLE_LIMIT, { max: 50 }), 'A company can have at most 50 custom roles.');
    assert.equal(registry.formatErrorMessage(registry.CUSTOM_ROLE_LIMIT), 'A company can have at most {{max}} custom roles.');
  });

  it('has a JSDoc cause on every entry, and the README table and id union are up to date', () => {
    const script = fileURLToPath(new URL('../scripts/error-docs.ts', import.meta.url));
    const cwd = fileURLToPath(new URL('../../..', import.meta.url));
    try {
      execFileSync(process.execPath, ['--import', 'tsx', script, '--check'], { cwd, stdio: 'pipe' });
    } catch (err) {
      assert.fail(String((err as { stderr?: Buffer }).stderr ?? err));
    }
  });
});
