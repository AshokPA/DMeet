import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { simulcastEncodings } from '../src/media/publisher.js';
import { lowerQuality, NetworkQualityCap } from '../src/media/quality.js';

describe('simulcast', () => {
  it('sends the camera in three sizes, largest first, all at video priority', () => {
    const layers = simulcastEncodings();
    assert.deepEqual(
      layers.map((l) => [l.rid, l.scaleResolutionDownBy]),
      [
        ['h', 1],
        ['m', 2],
        ['l', 4],
      ],
    );
    assert.ok(layers.every((l) => l.priority === 'low'));
    assert.ok(layers.reduce((sum, l) => sum + l.maxBitrate, 0) <= 1_024_000, 'fits the default PUBLISHER_BITRATE');
  });

  it('takes the smaller of two qualities', () => {
    assert.equal(lowerQuality('high', 'low'), 'low');
    assert.equal(lowerQuality('medium', 'high'), 'medium');
  });

  it('steps down at once on heavy loss and back up only after steady good checks', () => {
    const cap = new NetworkQualityCap();
    assert.equal(cap.quality, 'high');
    assert.equal(cap.update(900, 100), 'medium'); // 10% lost
    assert.equal(cap.update(900, 100), 'low');
    assert.equal(cap.update(900, 100), 'low');
    assert.equal(cap.update(1000, 0), 'low');
    assert.equal(cap.update(1000, 0), 'low');
    assert.equal(cap.update(1000, 0), 'medium'); // third good check
    assert.equal(cap.update(960, 40), 'medium'); // 4%: neither
    assert.equal(cap.update(10, 5), 'medium'); // too few packets to judge
  });
});
