import { mayUnmute as mayUnmuteRule, type BlockedParticipant, type MeetingFeatures } from '@dmeet/core/protocol';
import type { MeetingPolicy } from '@dmeet/contracts';
import type { Participant } from './participant.js';

/** Blocked users kept per meeting. Each entry costs a real join and removal, so this is only a backstop. */
export const MAX_BLOCKED = 1000;
/** Media server requests in flight at once for a bulk action ("Mute all"). */
export const BULK_CONCURRENCY = 16;
/** A person gets at most one "turn on camera" or "unmute" prompt this often, whichever host asks. */
export const ASK_COOLDOWN_MS = 10_000;

/**
 * Signed-in users a host removed and kept out of this live session, by user id. Kept in memory with the
 * meeting, like `locked`: it goes when the session ends. Guests have no stable id, so they can't be here.
 */
export class Blocklist {
  private readonly byUser = new Map<string, BlockedParticipant>();

  has(userId: string): boolean {
    return this.byUser.has(userId);
  }

  /** Blocks the user behind this participant. Past the cap, the oldest entry makes way. */
  add(p: Participant, byId: string): void {
    const userId = p.identity.userId;
    if (!userId) return;
    this.byUser.delete(userId);
    this.byUser.set(userId, { id: p.id, displayName: p.displayName, blockedAt: Date.now(), byId });
    while (this.byUser.size > MAX_BLOCKED) {
      const oldest = this.byUser.keys().next().value;
      if (oldest === undefined) break;
      this.byUser.delete(oldest);
    }
  }

  /** Unblocks by participant id. Says whether anything changed. */
  remove(participantId: string): boolean {
    for (const [userId, entry] of this.byUser) {
      if (entry.id === participantId) return this.byUser.delete(userId);
    }
    return false;
  }

  /** Oldest first, for hosts and co-hosts. */
  list(): BlockedParticipant[] {
    return [...this.byUser.values()];
  }
}

/**
 * Signed-in users whose chat a host turned off, by user id, so the block survives a rejoin in this live
 * session. In memory like the Blocklist (same lifetime and cap); guests are blocked on their seat only.
 */
export class ChatBlocks {
  private readonly byUser = new Map<string, { byId: string; at: number }>();

  has(userId: string): boolean {
    return this.byUser.has(userId);
  }

  /** Past the cap, the oldest entry makes way. */
  set(userId: string, byId: string): void {
    this.byUser.delete(userId);
    this.byUser.set(userId, { byId, at: Date.now() });
    while (this.byUser.size > MAX_BLOCKED) {
      const oldest = this.byUser.keys().next().value;
      if (oldest === undefined) break;
      this.byUser.delete(oldest);
    }
  }

  delete(userId: string): void {
    this.byUser.delete(userId);
  }
}

/** The features a meeting starts with: its saved options, or everything on (unit tests without a policy). */
export function resolveFeatures(policy: MeetingPolicy | null): Required<MeetingFeatures> {
  if (!policy) return { chat: true, reactions: true, screenShare: 'everyone', selfUnmute: true };
  const { chat, reactions, screenShare } = policy.settings;
  return { chat, reactions, screenShare, selfUnmute: true };
}

/** Whether this person may unmute now: hosts and co-hosts always, others when self-unmute is on or a host asked them. */
export function mayUnmute(p: Participant, features: MeetingFeatures): boolean {
  return mayUnmuteRule(p.role, features, p.unmuteAllowed);
}

/** Runs `fn` over `items` with at most `limit` running at once. Never rejects: `fn` handles its own errors. */
export async function mapLimit<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
