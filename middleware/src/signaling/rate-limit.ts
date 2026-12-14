/**
 * A token bucket: `perSec` requests a second on average, with short bursts up to `burst`.
 * One per connection (and a tighter one for chat), so one client can't flood a meeting.
 */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly perSec: number,
    private readonly burst: number,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = burst;
    this.last = now();
  }

  /** Takes one token. False when the bucket is empty: refuse the request. */
  take(): boolean {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.perSec);
    this.last = t;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Methods that aren't counted: ICE candidates arrive in quick bursts while a call connects. */
export const UNLIMITED_METHODS = new Set(['trickle']);
/** Methods every other participant sees: limited more tightly (per second, burst). */
export const BROADCAST_LIMIT = {
  methods: new Set([
    'send-chat',
    'send-reaction',
    'set-hand',
    'set-spotlight',
    'clear-spotlight',
    'mute-all',
    'remove-participant',
    'stop-screen-share',
    'set-features',
    'lower-all-hands',
    'set-chat-blocked',
  ]),
  perSec: 3,
  burst: 10,
};
/** Refusals within ABUSE_WINDOW_MS that get the connection closed. */
export const ABUSE_LIMIT = 100;
export const ABUSE_WINDOW_MS = 10_000;
