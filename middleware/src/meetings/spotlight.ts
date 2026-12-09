/** How many people can be spotlighted at once. The list shape allows more later (Meet 3, Zoom 9). */
export const MAX_SPOTLIGHT = 1;

/**
 * Who a host or co-host spotlighted for everyone, oldest first. Kept in memory with the meeting, like
 * `locked`. Each change says whether the list changed, so the meeting broadcasts only real changes.
 */
export class SpotlightList {
  private ids: string[] = [];

  /** A copy, for MeetingInfo. */
  list(): string[] {
    return [...this.ids];
  }

  has(id: string): boolean {
    return this.ids.includes(id);
  }

  /** Adds someone; past the limit, the oldest entry makes way. */
  add(id: string): boolean {
    if (this.ids.includes(id)) return false;
    this.ids.push(id);
    while (this.ids.length > MAX_SPOTLIGHT) this.ids.shift();
    return true;
  }

  remove(id: string): boolean {
    const before = this.ids.length;
    this.ids = this.ids.filter((x) => x !== id);
    return this.ids.length !== before;
  }

  clear(): boolean {
    if (!this.ids.length) return false;
    this.ids = [];
    return true;
  }
}
