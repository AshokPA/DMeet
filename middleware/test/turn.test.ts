import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';

// Settings are read once at import: set them first.
process.env.TURN_SECRET = 'test-secret-0123456789';
process.env.TURN_URLS = JSON.stringify(['turn:turn.example.test:3478?transport=udp', 'turns:turn.example.test:5349']);
process.env.TURN_TTL_SEC = '3600';
const { iceServersFor } = await import('../src/signaling/turn.js');

describe('TURN credentials', () => {
  it('gives each participant a credential that expires (coturn use-auth-secret)', () => {
    const now = Date.UTC(2026, 0, 1);
    const servers = iceServersFor('p1', now);
    const turn = servers.find((s) => s.username);
    assert.ok(turn, 'a TURN server is listed');
    const expiry = now / 1000 + 3600;
    assert.equal(turn.username, `${expiry}:p1`);
    assert.equal(turn.credential, createHmac('sha1', 'test-secret-0123456789').update(`${expiry}:p1`).digest('base64'));
    assert.deepEqual(turn.urls, ['turn:turn.example.test:3478?transport=udp', 'turns:turn.example.test:5349']);
  });

  it('differs per participant', () => {
    const a = iceServersFor('a', 0).find((s) => s.username);
    const b = iceServersFor('b', 0).find((s) => s.username);
    assert.notEqual(a?.credential, b?.credential);
  });
});
