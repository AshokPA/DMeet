import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeetError } from '../src/errors.js';
import { deviceOfErrorId, toMediaError, type MediaDevice } from '../src/media/media-errors.js';

/** The legacy code 0.1.0's mediaError() gave for each browser error name: ids must not change it. */
function legacyCode(name: string): string {
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'media-permission-denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'media-device-not-found';
  return 'media-error';
}

type Row = { name: string; message?: string; constraint?: string; camera: number; microphone: number };
const ROWS: Row[] = [
  { name: 'NotAllowedError', message: 'Permission denied', camera: 30001, microphone: 30101 },
  { name: 'PermissionDeniedError', camera: 30001, microphone: 30101 },
  { name: 'NotAllowedError', message: 'Permission denied by system', camera: 30002, microphone: 30102 },
  { name: 'NotAllowedError', message: 'Permission dismissed', camera: 30003, microphone: 30103 },
  { name: 'SecurityError', camera: 30004, microphone: 30104 },
  { name: 'NotReadableError', message: 'Could not start video source', camera: 30005, microphone: 30105 },
  { name: 'TrackStartError', camera: 30005, microphone: 30105 },
  { name: 'NotFoundError', camera: 30006, microphone: 30106 },
  { name: 'DevicesNotFoundError', camera: 30006, microphone: 30106 },
  { name: 'OverconstrainedError', constraint: 'deviceId', camera: 30007, microphone: 30107 },
  { name: 'OverconstrainedError', constraint: 'width', camera: 30008, microphone: 30108 },
  { name: 'AbortError', camera: 30009, microphone: 30109 },
  { name: 'TypeError', camera: 30010, microphone: 30110 },
  { name: '', camera: 30010, microphone: 30110 },
];

const SCREEN: { name: string; message?: string; id: number; code: string }[] = [
  { name: 'NotAllowedError', message: 'Permission denied', id: 30201, code: 'media-permission-denied' },
  { name: 'NotAllowedError', message: 'Permission denied by system', id: 30202, code: 'media-permission-denied' },
  { name: 'SecurityError', id: 30203, code: 'media-permission-denied' },
  { name: 'NotReadableError', id: 30205, code: 'media-error' },
  { name: 'AbortError', id: 30206, code: 'media-error' },
  { name: 'InvalidStateError', id: 30206, code: 'media-error' },
];

describe('toMediaError', () => {
  for (const row of ROWS) {
    for (const device of ['camera', 'microphone'] as const) {
      it(`${row.name || '(no name)'}${row.message ? ` "${row.message}"` : ''}${row.constraint ? ` on ${row.constraint}` : ''} → ${row[device]} (${device})`, () => {
        const cause = { name: row.name, message: row.message ?? '', constraint: row.constraint };
        const err = toMediaError(cause, device);
        assert.ok(err instanceof DMeetError);
        assert.equal(err.errorId, row[device]);
        assert.equal(err.code, legacyCode(row.name));
        assert.equal(err.cause, cause);
        assert.equal(deviceOfErrorId(err.errorId), device);
      });
    }
  }

  for (const row of SCREEN) {
    it(`screen: ${row.name}${row.message ? ` "${row.message}"` : ''} → ${row.id}`, () => {
      const err = toMediaError({ name: row.name, message: row.message ?? '' }, 'screen');
      assert.equal(err.errorId, row.id);
      assert.equal(err.code, row.code);
      assert.equal(deviceOfErrorId(err.errorId), 'screen' satisfies MediaDevice);
    });
  }

  it('never puts the browser text into the message', () => {
    const err = toMediaError({ name: 'NotReadableError', message: 'Device in use by C:\\secret\\driver.sys' }, 'camera');
    assert.doesNotMatch(err.message, /secret|driver/);
  });

  it('returns a DMeetError as it is, and copes with non-objects', () => {
    const original = toMediaError({ name: 'NotFoundError' }, 'camera');
    assert.equal(toMediaError(original, 'microphone'), original);
    assert.equal(toMediaError(null, 'microphone').errorId, 30110);
    assert.equal(toMediaError('boom', 'camera').errorId, 30010);
  });

  it('counts background effect failures (304xx) as camera problems', () => {
    for (let id = 30401; id <= 30407; id++) assert.equal(deviceOfErrorId(id), 'camera');
  });

  it('tells no device for ids outside 300xx-302xx and 304xx', () => {
    assert.equal(deviceOfErrorId(30301), null);
    assert.equal(deviceOfErrorId(undefined), null);
  });
});
