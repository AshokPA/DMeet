import type { Redis } from 'ioredis';

/** When each email of the last 24 hours was sent: a sorted set, shared by every worker. */
const SENT_KEY = 'dmeet:mail:sent';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Everything but password emails stops here, so the rest of the day's limit is kept for them. */
const SHARE_FOR_OTHERS = 0.75;

export type Reservation = { ok: true; release: () => Promise<void> } | { ok: false; /** The whole limit is used, not only the share for other emails. */ full: boolean };

/** Keeps to the mailbox's daily limit, over a rolling 24 hours. */
export class Budget {
  constructor(
    private readonly redis: Redis,
    readonly dailyLimit: number,
  ) {}

  async sentLast24h(now = Date.now()): Promise<number> {
    return this.redis.zcount(SENT_KEY, now - DAY_MS, '+inf');
  }

  /**
   * Takes a place before sending, so two workers can't both take the last one. `release` gives it
   * back when the email didn't go out.
   */
  async reserve(id: string, passwordEmail: boolean, now = Date.now()): Promise<Reservation> {
    const limit = passwordEmail ? this.dailyLimit : Math.floor(this.dailyLimit * SHARE_FOR_OTHERS);
    const member = `${id}:${now}`;
    const results = await this.redis
      .multi()
      .zremrangebyscore(SENT_KEY, 0, now - DAY_MS)
      .zadd(SENT_KEY, now, member)
      .zcard(SENT_KEY)
      .pexpire(SENT_KEY, DAY_MS)
      .exec();
    const used = Number(results?.[2]?.[1]);
    const release = async () => void (await this.redis.zrem(SENT_KEY, member));
    if (used <= limit) return { ok: true, release };
    await release();
    return { ok: false, full: used > this.dailyLimit };
  }
}
