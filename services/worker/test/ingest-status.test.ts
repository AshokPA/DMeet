import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionEndReason } from '@dmeet/contracts';
import { instantEndStatus } from '../src/ingest.js';

describe('instant meeting link after a session ends', () => {
  it('ends when the host ends it or everyone has left', () => {
    assert.equal(instantEndStatus('host_ended'), 'ended');
    assert.equal(instantEndStatus('all_left'), 'ended');
  });

  it('stays usable after a server restart, a lost media server or an error', () => {
    const reasons: SessionEndReason[] = ['server_restart', 'media_server_lost', 'error'];
    for (const r of reasons) assert.equal(instantEndStatus(r), 'scheduled', r);
    assert.equal(instantEndStatus(null), 'scheduled');
  });
});
