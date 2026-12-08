import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodingFor } from '../src/media/publisher.js';

describe('send priorities', () => {
  it('sends voice before video when bandwidth runs short', () => {
    assert.deepEqual(encodingFor('audio'), { priority: 'high', networkPriority: 'high' });
    assert.deepEqual(encodingFor('video'), { priority: 'low', networkPriority: 'low' });
  });
});
