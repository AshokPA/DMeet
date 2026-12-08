import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { galleryLayout } from '../src/lib/gallery-layout';
import { videoQualityFor } from '../src/lib/video-quality';
import { generateMeetingCode, isValidMeetingCode, meetingLink, parseMeetingCode } from '../src/lib/meeting-code';

describe('meeting codes', () => {
  it('generates valid, friendly codes', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateMeetingCode();
      assert.match(code, /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
      assert.ok(isValidMeetingCode(code));
    }
  });

  it('rejects codes the server would refuse', () => {
    assert.equal(isValidMeetingCode(''), false);
    assert.equal(isValidMeetingCode('a b'), false);
    assert.equal(isValidMeetingCode('x'.repeat(65)), false);
    assert.equal(isValidMeetingCode('../etc'), false);
  });

  it('reads a code from a bare code or a full link', () => {
    assert.equal(parseMeetingCode('  abc-defg-hij '), 'abc-defg-hij');
    assert.equal(parseMeetingCode('https://meet.example.com/abc-defg-hij?debug=true'), 'abc-defg-hij');
    assert.equal(parseMeetingCode('https://meet.example.com/abc-defg-hij/'), 'abc-defg-hij');
    assert.equal(parseMeetingCode(''), '');
  });

  it('builds links with or without a trailing slash', () => {
    assert.equal(meetingLink('abc', 'https://meet.example.com/'), 'https://meet.example.com/abc');
    assert.equal(meetingLink('a b', 'https://meet.example.com'), 'https://meet.example.com/a%20b');
  });
});

describe('galleryLayout', () => {
  it('handles nothing to show', () => {
    assert.deepEqual(galleryLayout(0, 800, 600, 8, 16 / 9), { columns: 1, tileWidth: 0 });
    assert.deepEqual(galleryLayout(3, 0, 600, 8, 16 / 9), { columns: 1, tileWidth: 0 });
  });

  it('uses one column for one person, limited by height', () => {
    const { columns, tileWidth } = galleryLayout(1, 1600, 450, 8, 16 / 9);
    assert.equal(columns, 1);
    assert.equal(tileWidth, 800);
  });

  it('picks the columns that make tiles largest, and they fit', () => {
    const [count, width, height, gap, aspect] = [4, 1200, 700, 8, 16 / 9];
    const { columns, tileWidth } = galleryLayout(count, width, height, gap, aspect);
    assert.equal(columns, 2);
    const rows = Math.ceil(count / columns);
    assert.ok(columns * tileWidth + gap * (columns - 1) <= width);
    assert.ok(rows * (tileWidth / aspect) + gap * (rows - 1) <= height + 1);
  });
});

describe('video quality for a tile', () => {
  it('picks the smallest camera size that still fills the tile', () => {
    assert.equal(videoQualityFor(200), 'low');
    assert.equal(videoQualityFor(300, 2), 'medium'); // a sharp (2x) screen needs more pixels
    assert.equal(videoQualityFor(640), 'medium');
    assert.equal(videoQualityFor(1100), 'high');
  });
});
