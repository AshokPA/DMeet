import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stageLayout, type StageInput } from '../src/lib/stage-layout';

const ids = (n: number) => ['me', ...Array.from({ length: n - 1 }, (_, i) => `p${i + 1}`)];
/** A roomy desktop stage with `n` people (you first), gallery chosen, nothing shared, spotlighted or pinned. */
const input = (n: number, extra: Partial<StageInput> = {}): StageInput => ({
  choice: 'gallery',
  localId: 'me',
  order: ids(n),
  sharing: [],
  spotlight: [],
  pins: [],
  speakerId: null,
  area: { width: 1200, height: 700, gap: 12, aspect: 16 / 9 },
  stripMax: 25,
  ...extra,
});
const tileIds = (tiles: { participantId: string; source: string }[]) => tiles.map((t) => (t.source === 'screen' ? `${t.participantId}:screen` : t.participantId));

describe('stageLayout', () => {
  it('shows the gallery when you are alone, whatever the choice', () => {
    for (const choice of ['gallery', 'speaker', 'auto'] as const) {
      const l = stageLayout(input(1, { choice }));
      assert.equal(l.kind, 'gallery', choice);
      assert.equal(l.alone, true);
      assert.deepEqual(tileIds(l.tiles), ['me']);
    }
  });

  it('gallery is the gallery: you first, then join order', () => {
    const l = stageLayout(input(3));
    assert.equal(l.kind, 'gallery');
    assert.deepEqual(tileIds(l.tiles), ['me', 'p1', 'p2']);
    assert.ok(l.columns > 0 && l.tileWidth > 0);
  });

  it('auto keeps the gallery while tiles are big enough, and turns into speaker view below 180 px', () => {
    assert.equal(stageLayout(input(4, { choice: 'auto' })).kind, 'gallery');
    const phone = { width: 366, height: 640, gap: 12, aspect: 3 / 4 };
    const l = stageLayout(input(6, { choice: 'auto', area: phone, speakerId: 'p2' }));
    assert.equal(l.kind, 'stage');
    assert.deepEqual(l.main, { participantId: 'p2', source: 'camera', reason: 'speaker' });
  });

  it('speaker view in a 2-person call: the other person is big, you are in the strip', () => {
    const l = stageLayout(input(2, { choice: 'speaker' }));
    assert.deepEqual(l.main, { participantId: 'p1', source: 'camera', reason: 'speaker' });
    assert.deepEqual(tileIds(l.tiles), ['me']);
  });

  it('speaker view never puts you on the big tile', () => {
    const l = stageLayout(input(3, { choice: 'speaker', speakerId: 'me' }));
    assert.equal(l.main?.participantId, 'p1');
  });

  it('precedence: pin, then a shared screen, then spotlight, then the speaker', () => {
    const all = { choice: 'speaker' as const, speakerId: 'p3', spotlight: ['p2'], sharing: ['p4'], pins: [{ participantId: 'p1', source: 'camera' as const }] };
    assert.equal(stageLayout(input(5, all)).main?.reason, 'pin');
    assert.deepEqual(stageLayout(input(5, { ...all, pins: [] })).main, { participantId: 'p4', source: 'screen', reason: 'screen' });
    assert.deepEqual(stageLayout(input(5, { ...all, pins: [], sharing: [] })).main, { participantId: 'p2', source: 'camera', reason: 'spotlight' });
    assert.deepEqual(stageLayout(input(5, { ...all, pins: [], sharing: [], spotlight: [] })).main, { participantId: 'p3', source: 'camera', reason: 'speaker' });
  });

  it('a pinned screen whose sharing stopped no longer counts', () => {
    const l = stageLayout(input(3, { pins: [{ participantId: 'p1', source: 'screen' }], spotlight: ['p2'] }));
    assert.equal(l.main?.reason, 'spotlight');
  });

  it('a pin, share or spotlight takes over the gallery too', () => {
    assert.equal(stageLayout(input(3, { spotlight: ['p1'] })).kind, 'stage');
    assert.equal(stageLayout(input(3, { pins: [{ participantId: 'p2', source: 'camera' }] })).kind, 'stage');
    assert.equal(stageLayout(input(3, { sharing: ['p2'] })).kind, 'stage');
  });

  it('your own spotlight is skipped on your screen', () => {
    assert.equal(stageLayout(input(3, { spotlight: ['me'] })).kind, 'gallery');
    assert.equal(stageLayout(input(3, { spotlight: ['me'], choice: 'speaker', speakerId: 'p2' })).main?.reason, 'speaker');
  });

  it('skips a spotlighted or pinned person who is away', () => {
    const l = stageLayout(input(3, { spotlight: ['gone'], pins: [{ participantId: 'gone', source: 'camera' }] }));
    assert.equal(l.kind, 'gallery');
  });

  it('among several sharers, the spotlighted one is on the big tile; the spotlighted camera leads the strip during a share', () => {
    const l = stageLayout(input(4, { sharing: ['p1', 'p2'], spotlight: ['p2'] }));
    assert.deepEqual(l.main, { participantId: 'p2', source: 'screen', reason: 'screen' });
    const share = stageLayout(input(4, { sharing: ['p1'], spotlight: ['p3'] }));
    assert.deepEqual(tileIds(share.tiles), ['me', 'p3', 'p1', 'p2']);
  });

  it('strip order: you, spotlighted and pinned, other screens, then join order', () => {
    const l = stageLayout(input(5, { sharing: ['p1', 'p3'], spotlight: ['p4'], pins: [{ participantId: 'p1', source: 'screen' }] }));
    assert.deepEqual(l.main, { participantId: 'p1', source: 'screen', reason: 'pin' });
    assert.deepEqual(tileIds(l.tiles), ['me', 'p4', 'p3:screen', 'p1', 'p2', 'p3']);
  });

  it('caps the strip with a "+N" cell and brings a hidden speaker into the last visible slot', () => {
    const l = stageLayout(input(20, { choice: 'speaker', stripMax: 9, speakerId: 'p15', spotlight: [] }));
    assert.equal(l.main?.participantId, 'p15');
    assert.equal(l.tiles.length, 8);
    assert.equal(l.more, 11); // 19 in the strip (everyone but the speaker), 8 shown

    const pinned = stageLayout(input(20, { stripMax: 9, speakerId: 'p15', pins: [{ participantId: 'p1', source: 'camera' }] }));
    assert.equal(pinned.tiles.length, 8);
    assert.equal(pinned.tiles.at(-1)?.participantId, 'p15', 'the speaker is swapped in');
    assert.equal(pinned.tiles[0]?.participantId, 'me');
    assert.equal(pinned.more, 11);
  });

  it('caps the gallery at 49 cells and keeps the speaker visible', () => {
    const l = stageLayout(input(60, { speakerId: 'p55' }));
    assert.equal(l.kind, 'gallery');
    assert.equal(l.tiles.length, 48);
    assert.equal(l.more, 12);
    assert.equal(l.tiles.at(-1)?.participantId, 'p55');
    assert.equal(l.tiles[0]?.participantId, 'me');
  });
});
