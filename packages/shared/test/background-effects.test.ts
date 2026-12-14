import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backgroundKey, BACKGROUND_PRESETS, checkBackgroundUpload, parseBackgroundChoice, toVideoEffect, type BackgroundImages } from '../src/lib/background-effects';
import { usePreferences } from '../src/stores/preferences';
import { useRoomUi } from '../src/stores/room-ui';
import { setPersistStorage } from '../src/stores/storage';

const MB = 1024 * 1024;

describe('background uploads', () => {
  it('takes JPEG, PNG and WebP up to 15 MB, and at most 10 kept', () => {
    assert.equal(checkBackgroundUpload({ type: 'image/jpeg', size: 2 * MB, stored: 0 }), null);
    assert.equal(checkBackgroundUpload({ type: 'image/webp', size: 15 * MB, stored: 9 }), null);
    assert.equal(checkBackgroundUpload({ type: 'image/gif', size: MB, stored: 0 }), 'effects.uploadType');
    assert.equal(checkBackgroundUpload({ type: '', size: MB, stored: 0 }), 'effects.uploadType');
    assert.equal(checkBackgroundUpload({ type: 'image/png', size: 15 * MB + 1, stored: 0 }), 'effects.uploadTooLarge');
    assert.equal(checkBackgroundUpload({ type: 'image/png', size: MB, stored: 10 }), 'effects.uploadLimit');
  });
});

describe('background choice to SDK effect', () => {
  const images: BackgroundImages = { preset: (id) => `/assets/${id}.webp`, upload: (id) => (id === 'kept' ? 'blob:kept' : null) };

  it('maps the blur levels and pictures', () => {
    assert.deepEqual(toVideoEffect({ kind: 'none' }, images), { effect: { type: 'none' }, unavailable: false });
    assert.deepEqual(toVideoEffect({ kind: 'blur', level: 'soft' }, images).effect, { type: 'background-blur', strength: 0.5 });
    assert.deepEqual(toVideoEffect({ kind: 'blur', level: 'full' }, images).effect, { type: 'background-blur', strength: 1 });
    assert.deepEqual(toVideoEffect({ kind: 'preset', id: 'lagoon' }, images).effect, { type: 'background-image', source: '/assets/lagoon.webp' });
    assert.deepEqual(toVideoEffect({ kind: 'upload', id: 'kept' }, images).effect, { type: 'background-image', source: 'blob:kept' });
  });

  it('a picture that is gone gives no effect, flagged unavailable', () => {
    assert.deepEqual(toVideoEffect({ kind: 'upload', id: 'cleared' }, images), { effect: { type: 'none' }, unavailable: true });
    assert.deepEqual(toVideoEffect({ kind: 'preset', id: 'coral' }, { ...images, preset: () => null }), { effect: { type: 'none' }, unavailable: true });
  });

  it('has six presets and stable keys', () => {
    assert.equal(BACKGROUND_PRESETS.length, 6);
    assert.deepEqual(
      [{ kind: 'none' } as const, { kind: 'blur', level: 'soft' } as const, { kind: 'preset', id: 'dusk' } as const, { kind: 'upload', id: 'x1' } as const].map(backgroundKey),
      ['none', 'blur-soft', 'preset-dusk', 'upload-x1'],
    );
  });

  it('reads saved choices defensively', () => {
    assert.deepEqual(parseBackgroundChoice({ kind: 'blur', level: 'full' }), { kind: 'blur', level: 'full' });
    assert.deepEqual(parseBackgroundChoice({ kind: 'blur', level: 'max' }), { kind: 'none' });
    assert.deepEqual(parseBackgroundChoice({ kind: 'preset', id: 'nope' }), { kind: 'none' });
    assert.deepEqual(parseBackgroundChoice({ kind: 'upload', id: 'x'.repeat(65) }), { kind: 'none' });
    assert.deepEqual(parseBackgroundChoice(undefined), { kind: 'none' });
  });
});

describe('background preference', () => {
  it('defaults to none, also for data saved before backgrounds existed, and is kept', async () => {
    const saved = new Map([['dmeet.preferences', JSON.stringify({ state: { theme: 'dark', language: 'en', layout: 'speaker' }, version: 1 })]]);
    setPersistStorage({ getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v), removeItem: (k) => void saved.delete(k) });
    await usePreferences.persist.rehydrate();
    assert.equal(usePreferences.getState().layout, 'speaker', 'the saved data was read');
    assert.deepEqual(usePreferences.getState().videoEffect, { kind: 'none' });
    usePreferences.getState().setVideoEffect({ kind: 'blur', level: 'soft' });
    assert.match(saved.get('dmeet.preferences') ?? '', /"videoEffect":\{"kind":"blur","level":"soft"\}/);
  });

  it('turns an unreadable saved background into none', async () => {
    const saved = new Map([['dmeet.preferences', JSON.stringify({ state: { videoEffect: { kind: 'upload', id: 42 } }, version: 1 })]]);
    setPersistStorage({ getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v), removeItem: (k) => void saved.delete(k) });
    await usePreferences.persist.rehydrate();
    assert.deepEqual(usePreferences.getState().videoEffect, { kind: 'none' });
  });

  it('has a backgrounds panel', () => {
    useRoomUi.getState().reset();
    useRoomUi.getState().togglePanel('backgrounds');
    assert.equal(useRoomUi.getState().panel, 'backgrounds');
    useRoomUi.getState().togglePanel('backgrounds');
    assert.equal(useRoomUi.getState().panel, null);
  });
});
