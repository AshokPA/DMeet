import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeetError } from '@dmeet/core';
import { Downgrade, FrameGate, FrameStats, outputSize, shouldSegment, Watchdog } from '../src/health';
import { checkImageFile, fitWithin, readImageFile } from '../src/image';
import { needsNewImage, toWorkerEffect } from '../src/processor';
import { chooseTier, isMobileBrowser, isSoftwareRenderer } from '../src/support';
import { blurPlan, coverFit } from '../src/worker/compositor';
import { smoothMask } from '../src/worker/segmenter';

describe('capability checks', () => {
  it('spots software WebGL renderers', () => {
    for (const r of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ])
      assert.equal(isSoftwareRenderer(r), true, r);
    for (const r of ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Apple M2', 'Mali-G78'])
      assert.equal(isSoftwareRenderer(r), false, r);
  });

  it('picks lite on 4 cores or fewer, unless asked', () => {
    assert.equal(chooseTier(4), 'lite');
    assert.equal(chooseTier(2), 'lite');
    assert.equal(chooseTier(8), 'full');
    assert.equal(chooseTier(undefined), 'full');
    assert.equal(chooseTier(2, 'full'), 'full');
    assert.equal(chooseTier(16, 'lite'), 'lite');
  });

  it('tells phones from desktops', () => {
    const desktop = { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', coarsePointer: false, screenMin: 1080 };
    assert.equal(isMobileBrowser(desktop), false);
    assert.equal(isMobileBrowser({ ...desktop, uaMobile: true }), true);
    assert.equal(isMobileBrowser({ ...desktop, userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile Safari' }), true);
    assert.equal(isMobileBrowser({ ...desktop, coarsePointer: true, screenMin: 390 }), true, 'a touch-only phone-sized screen');
    assert.equal(isMobileBrowser({ ...desktop, coarsePointer: true, screenMin: 1024 }), false, 'a touch laptop');
  });
});

describe('frame health', () => {
  it('reports a stall only when frames come in and none go out for 3 s', () => {
    const w = new Watchdog(3000);
    w.input(0);
    assert.equal(w.stalled(10_000), false, 'the first frame (GPU warm-up) is not watched');
    w.output();
    assert.equal(w.stalled(20_000), false, 'no input is not a stall (camera off)');
    w.input(20_000);
    w.input(21_000);
    assert.equal(w.stalled(22_900), false);
    assert.equal(w.stalled(23_100), true);
    w.output();
    assert.equal(w.stalled(30_000), false);
  });

  it('keeps fps and percentiles over a sliding window', () => {
    const s = new FrameStats(1000);
    for (let i = 0; i < 30; i++) s.add(i === 29 ? 50 : 10, i * 33);
    assert.equal(s.fps(29 * 33), 30);
    assert.equal(s.percentile(0.5), 10);
    assert.equal(s.percentile(0.99), 50);
    s.add(10, 5000);
    assert.equal(s.fps(5000), 1, 'old samples drop out');
  });

  it('drops to lite only after 3 s over budget', () => {
    const d = new Downgrade(28, 3000);
    assert.equal(d.sample(0, 35), false);
    assert.equal(d.sample(2000, 40), false);
    assert.equal(d.sample(2500, 20), false, 'back under budget resets');
    assert.equal(d.sample(3000, 35), false);
    assert.equal(d.sample(6000, 35), true);
  });

  it('lite segments every 2nd frame and caps the rate at 24 fps', () => {
    assert.deepEqual(
      [0, 1, 2, 3].map((i) => shouldSegment(i, 'lite')),
      [true, false, true, false],
    );
    assert.deepEqual(
      [0, 1, 2].map((i) => shouldSegment(i, 'full')),
      [true, true, true],
    );
    const gate = new FrameGate(24);
    const kept = Array.from({ length: 30 }, (_, i) => gate.accept(i * (1000 / 30))).filter(Boolean).length;
    assert.ok(kept >= 23 && kept <= 25, `kept ${kept} of 30`);
  });

  it('sizes the output by tier, keeping the aspect', () => {
    assert.deepEqual(outputSize(1920, 1080, 'full'), { width: 1280, height: 720 });
    assert.deepEqual(outputSize(1280, 720, 'lite'), { width: 960, height: 540 });
    assert.deepEqual(outputSize(640, 480, 'full'), { width: 640, height: 480 });
  });
});

describe('effect changes', () => {
  const blur = (strength: number) => ({ type: 'background-blur' as const, strength });
  const image = (source: string) => ({ type: 'background-image' as const, source });

  it('a blur strength change or the same picture needs no new image (no restart)', () => {
    assert.equal(needsNewImage(blur(1), blur(0.5)), false);
    assert.equal(needsNewImage(image('a.jpg'), image('a.jpg')), false);
    assert.equal(needsNewImage(image('a.jpg'), blur(1)), false);
    assert.equal(needsNewImage(blur(1), image('a.jpg')), true);
    assert.equal(needsNewImage(image('a.jpg'), image('b.jpg')), true);
  });

  it('maps effects for the worker', () => {
    assert.deepEqual(toWorkerEffect({ type: 'background-blur' }), { kind: 'blur', strength: 1 });
    assert.deepEqual(toWorkerEffect(blur(0.5)), { kind: 'blur', strength: 0.5 });
    assert.deepEqual(toWorkerEffect(image('a.jpg')), { kind: 'image' });
  });

  it('blurs harder with strength, and cover-fits pictures', () => {
    assert.ok(blurPlan(1).step > blurPlan(0.5).step);
    assert.equal(blurPlan(1).passes, 2);
    assert.equal(blurPlan(0.5).passes, 1);
    const wide = coverFit(1280, 720, 1920, 1080);
    assert.deepEqual(wide, { scale: [1, 1], offset: [0, 0] });
    const square = coverFit(1280, 720, 1000, 1000);
    assert.equal(square.scale[0], 1);
    assert.ok(Math.abs(square.scale[1] - 0.5625) < 1e-9, 'crops top and bottom');
    assert.ok(Math.abs(square.offset[1] - 0.21875) < 1e-9);
  });

  it('smooths the mask over frames', () => {
    const smoothed = new Float32Array(2);
    const out = new Uint8Array(2);
    smoothMask(new Float32Array([1, 0]), smoothed, out, true);
    assert.deepEqual([...out], [255, 0]);
    smoothMask(new Float32Array([0, 1]), smoothed, out, false);
    assert.ok(out[0]! > 0 && out[0]! < 255 && out[1]! > 0 && out[1]! < 255, 'moves part of the way');
  });
});

describe('background images', () => {
  const errorId = (e: unknown) => (e instanceof DMeetError ? e.errorId : null);

  it('accepts JPEG, PNG and WebP up to the limit', () => {
    assert.equal(checkImageFile({ type: 'image/jpeg', size: 1000 }), null);
    assert.equal(checkImageFile({ type: 'image/webp', size: 15 * 1024 * 1024 }), null);
    assert.equal(errorId(checkImageFile({ type: 'image/gif', size: 1000 })), 30404);
    assert.equal(errorId(checkImageFile({ type: 'image/svg+xml', size: 1000 })), 30404);
    assert.equal(errorId(checkImageFile({ type: 'image/png', size: 0 })), 30404);
    const big = checkImageFile({ type: 'image/png', size: 15 * 1024 * 1024 + 1 });
    assert.equal(errorId(big), 30405);
    assert.equal(big?.params?.maxMb, 15);
    assert.equal(errorId(checkImageFile({ type: 'image/png', size: 3_000_000 }, 2 * 1024 * 1024)), 30405);
  });

  it('downscales to at most 1920×1080, keeping the aspect', () => {
    assert.deepEqual(fitWithin(4000, 3000), { width: 1440, height: 1080 });
    assert.deepEqual(fitWithin(3840, 1080), { width: 1920, height: 540 });
    assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  });

  it('readImageFile rejects before decoding, and a corrupt image with 30404', async () => {
    await assert.rejects(readImageFile(new Blob(['x'], { type: 'image/gif' })), (e) => errorId(e) === 30404);
    const g = globalThis as { createImageBitmap?: unknown };
    const original = g.createImageBitmap;
    let decoded = 0;
    g.createImageBitmap = async () => {
      decoded++;
      throw new Error('corrupt');
    };
    try {
      await assert.rejects(readImageFile(new Blob([new Uint8Array(20 * 1024 * 1024)], { type: 'image/png' })), (e) => errorId(e) === 30405);
      assert.equal(decoded, 0, 'too large: never decoded');
      await assert.rejects(readImageFile(new Blob(['not a png'], { type: 'image/png' })), (e) => errorId(e) === 30404);
      assert.equal(decoded, 1);
    } finally {
      g.createImageBitmap = original;
    }
  });
});
