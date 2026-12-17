import { mailWorks, type MailState } from '@dmeet/contracts';
import type { Logger } from 'pino';
import { classify, refusalCodes } from './classify.js';

const MINUTE = 60_000;
/** How long a problem with the whole mailbox stops the queue, and when the mailbox is tried again. */
export const PAUSE_MS = { rejected: 15 * MINUTE, limited: 60 * MINUTE } as const;
const RETRY_MS = { ...PAUSE_MS, unreachable: MINUTE } as const;
export type MailProblem = keyof typeof RETRY_MS;

export interface StoredState {
  state: MailState;
  since: string;
  retryAt?: string;
}

/**
 * The state of the mailbox. It is kept in Valkey, not here, so every worker and the API agree on it,
 * and it gets better by itself: after a problem the sign-in is tried again, also when no email waits.
 */
export class Mailbox {
  constructor(
    private readonly deps: {
      /** Without a mailbox the state never changes. */
      fixed?: 'off' | 'log' | 'misconfigured';
      verify: () => Promise<void>;
      read: () => Promise<StoredState | null>;
      write: (state: StoredState) => Promise<void>;
      /** Lets the queue go on before its pause is over. */
      unpause: () => Promise<void>;
      log: Logger;
    },
  ) {}

  /** A send went through. */
  async works(): Promise<void> {
    if ((await this.deps.read())?.state !== 'ready') await this.set('ready');
  }

  /** A send failed for a reason that concerns every email. */
  async problem(state: MailProblem): Promise<void> {
    await this.set(state, RETRY_MS[state]);
  }

  /** Signs in to see whether the mailbox works, and lets the queue go on if it does. */
  async check(): Promise<void> {
    if (this.deps.fixed) return this.set(this.deps.fixed);
    try {
      await this.deps.verify();
    } catch (err) {
      const refusal = classify(err);
      this.deps.log.warn({ ...refusalCodes(err) }, 'the mail server did not accept the sign-in');
      return this.problem(refusal === 'rejected' || refusal === 'limited' ? refusal : 'unreachable');
    }
    await this.deps.unpause();
    await this.set('ready');
  }

  /** Every minute: keeps the state alive (it expires when the worker stops), and tries again when it's time. */
  async tick(now = Date.now()): Promise<void> {
    const current = await this.deps.read();
    if (this.deps.fixed || !current) return this.check();
    if (current.state === 'ready') return this.deps.write(current);
    if (current.retryAt && now < Date.parse(current.retryAt)) return this.deps.write(current);
    // Signing in works while the limit is used up, so only the next email can tell.
    if (current.state === 'limited') return this.set('ready');
    return this.check();
  }

  private async set(state: MailState, retryInMs?: number): Promise<void> {
    const before = await this.deps.read();
    if (before?.state !== state) this.deps.log[mailWorks(state) ? 'info' : 'warn']({ state, before: before?.state }, 'email status changed');
    await this.deps.write({
      state,
      since: before?.state === state ? before.since : new Date().toISOString(),
      ...(retryInMs ? { retryAt: new Date(Date.now() + retryInMs).toISOString() } : {}),
    });
  }
}
