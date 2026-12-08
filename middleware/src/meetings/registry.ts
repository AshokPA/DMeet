import type { Logger } from 'pino';
import { config } from '../config.js';
import { record } from '../valkey.js';
import type { MediaConnection, MediaHandle } from '../media/client.js';
import { Meeting } from './meeting.js';

/** All live meetings, by meeting id. Meetings are created on first join (in memory for now). */
export class MeetingRegistry {
  private readonly meetings = new Map<string, Meeting>();
  private readonly emptyTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly media: MediaConnection,
    private readonly control: () => MediaHandle,
    private readonly log: Logger,
  ) {}

  get size(): number {
    return this.meetings.size;
  }

  get(id: string): Meeting | undefined {
    return this.meetings.get(id);
  }

  getOrCreate(id: string): Meeting {
    let meeting = this.meetings.get(id);
    if (!meeting) {
      meeting = new Meeting(id, {
        media: this.media,
        control: this.control,
        log: this.log,
        onActive: (m) => this.clearEmptyTimer(m.id),
        onEmpty: (m) => this.scheduleCleanup(m),
        onEnded: (m) => this.remove(m),
      });
      this.meetings.set(id, meeting);
      this.log.info({ meeting: id }, 'meeting created');
    }
    return meeting;
  }

  get all(): Meeting[] {
    return [...this.meetings.values()];
  }

  /** The media server went away: drop every meeting; clients reconnect and start fresh. */
  resetAll(): void {
    for (const meeting of this.meetings.values()) {
      record({ type: 'media_server.disconnected', sessionId: meeting.sessionId, code: meeting.id, severity: 'error', source: 'infra' });
      meeting.recordEnd('media_server_lost');
      meeting.closeAllClients(1012, 'media server restarting');
    }
    for (const timer of this.emptyTimers.values()) clearTimeout(timer);
    this.emptyTimers.clear();
    this.meetings.clear();
  }

  private scheduleCleanup(meeting: Meeting): void {
    this.clearEmptyTimer(meeting.id);
    this.emptyTimers.set(
      meeting.id,
      setTimeout(() => {
        this.emptyTimers.delete(meeting.id);
        if (!meeting.isEmpty || this.meetings.get(meeting.id) !== meeting) return;
        this.log.info({ meeting: meeting.id }, 'empty meeting closed');
        meeting.recordEnd('all_left');
        this.remove(meeting);
        void meeting.destroyRoom();
      }, config.emptyMeetingTtlMs),
    );
  }

  private remove(meeting: Meeting): void {
    this.clearEmptyTimer(meeting.id);
    if (this.meetings.get(meeting.id) === meeting) this.meetings.delete(meeting.id);
  }

  private clearEmptyTimer(id: string): void {
    const timer = this.emptyTimers.get(id);
    if (timer) clearTimeout(timer);
    this.emptyTimers.delete(id);
  }
}
