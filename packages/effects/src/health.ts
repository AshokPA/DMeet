/** Per-frame bookkeeping for the worker: stall watchdog, timing stats, the lite tier and the GPU fallback. Pure, no DOM. */

export type Tier = 'full' | 'lite';

/** Lite: segment every 2nd frame and send at most this many frames a second. */
export const LITE_MAX_FPS = 24;
/** Frames flowing in but none out for this long: the effect has stalled. */
export const STALL_MS = 3000;
/** A full-tier frame should take at most this long (p95); over it for DOWNGRADE_HOLD_MS, we drop to lite. */
export const FRAME_BUDGET_MS = 28;
export const DOWNGRADE_HOLD_MS = 3000;

/**
 * Says when input frames keep arriving but no output comes back. No input is not a stall (camera off,
 * a hidden preview), and the first frame (a GPU warm-up of several seconds) is not watched.
 */
export class Watchdog {
  private pendingSince: number | null = null;
  private armed = false;

  constructor(private readonly stallMs = STALL_MS) {}

  input(now: number): void {
    if (this.armed && this.pendingSince === null) this.pendingSince = now;
  }

  output(): void {
    this.armed = true;
    this.pendingSince = null;
  }

  stalled(now: number): boolean {
    return this.pendingSince !== null && now - this.pendingSince > this.stallMs;
  }
}

/** Processing times and output rate over a sliding window. */
export class FrameStats {
  private samples: { at: number; ms: number }[] = [];

  constructor(private readonly windowMs = 2000) {}

  add(ms: number, now: number): void {
    this.samples.push({ at: now, ms });
    const cutoff = now - this.windowMs;
    while (this.samples.length && this.samples[0]!.at < cutoff) this.samples.shift();
  }

  fps(now: number): number {
    const recent = this.samples.filter((s) => s.at >= now - this.windowMs);
    return Math.round((recent.length * 1000) / this.windowMs);
  }

  percentile(q: number): number {
    if (!this.samples.length) return 0;
    const sorted = this.samples.map((s) => s.ms).sort((a, b) => a - b);
    return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]! * 10) / 10;
  }
}

/** True once the p95 has stayed over budget for `holdMs`: time to drop to the lite tier on the CPU. */
export class Downgrade {
  private overSince: number | null = null;

  constructor(
    private readonly budgetMs = FRAME_BUDGET_MS,
    private readonly holdMs = DOWNGRADE_HOLD_MS,
  ) {}

  sample(now: number, p95: number): boolean {
    if (p95 <= this.budgetMs) {
      this.overSince = null;
      return false;
    }
    this.overSince ??= now;
    return now - this.overSince >= this.holdMs;
  }
}

/** Lite segments every 2nd frame and reuses the mask in between. */
export function shouldSegment(frameIndex: number, tier: Tier): boolean {
  return tier === 'full' || frameIndex % 2 === 0;
}

/** Drops frames that come sooner than `maxFps` allows (by their own timestamps, in ms). */
export class FrameGate {
  /** When the next frame is due. Counted from the schedule, not the last kept frame, so 30 fps in gives 24 out, not 15. */
  private next = -Infinity;

  constructor(private readonly maxFps: number) {}

  accept(timestampMs: number): boolean {
    const interval = 1000 / this.maxFps;
    if (timestampMs < this.next - 2) return false;
    // After a gap, don't let a burst of frames through to catch up.
    this.next = Math.max(this.next + interval, timestampMs);
    return true;
  }
}

/** The output size for a camera frame: the same aspect, at most 1280×720 (full) or 960×540 (lite). */
export function outputSize(width: number, height: number, tier: Tier): { width: number; height: number } {
  const maxW = tier === 'full' ? 1280 : 960;
  const maxH = tier === 'full' ? 720 : 540;
  const scale = Math.min(1, maxW / Math.max(1, width), maxH / Math.max(1, height));
  return { width: Math.max(2, Math.round((width * scale) / 2) * 2), height: Math.max(2, Math.round((height * scale) / 2) * 2) };
}
