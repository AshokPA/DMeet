import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type {
  ChatMessage,
  EventName,
  Events,
  JoinedResult,
  JoinResult,
  MeetingInfo,
  PublishedStream,
  RequestParams,
  Role,
  SubscribedStream,
  TelemetryReport,
  TrackSource,
  VideoQuality,
  WaitingParticipant,
} from '@dmeet/core/protocol';
import { uuidv7, type MeetingPolicy, type ParticipantJoinedData, type RtcEventType, type SessionEndReason } from '@dmeet/contracts';
import { config } from '../config.js';
import { iceServersFor } from '../signaling/turn.js';
import { RequestError } from '../errors.js';
import type { MediaConnection, MediaHandle, Jsep, PluginData } from '../media/client.js';
import { ROOM_PLUGIN } from '../media/wire.js';
import type { ClientConnection } from '../signaling/client-connection.js';
import { record, type EventInput } from '../valkey.js';
import { ANONYMOUS, Participant, type Identity } from './participant.js';
import { SpotlightList } from './spotlight.js';

const MAX_CHAT_HISTORY = 500;
const SLOW_LINK_EVERY_MS = 10_000;
/** Simulcast layer per quality. The media server numbers them from the smallest (0) up. */
const SUBSTREAM: Record<VideoQuality, number> = { low: 0, medium: 1, high: 2 };

type JoinParams = RequestParams<'join'>;
type WaitReason = 'lobby' | 'host-not-here';

export interface MeetingDeps {
  media: MediaConnection;
  /** Shared handle for room-level requests (create, destroy, kick, moderate). */
  control: () => MediaHandle;
  log: Logger;
  onActive: (meeting: Meeting) => void;
  onEmpty: (meeting: Meeting) => void;
  onEnded: (meeting: Meeting) => void;
}

interface WaitingEntry {
  participant: Participant;
  client: ClientConnection;
  params: JoinParams;
  requestedAt: number;
  reason: WaitReason;
}

const isModerator = (role: Role) => role === 'host' || role === 'cohost';

/**
 * One meeting: who is in it, their roles, the waiting room, chat, and the
 * media server room that carries the media. Only this server knows the room secret.
 */
export class Meeting {
  readonly mediaRoom = randomInt(1_000_000, 2_000_000_000);
  readonly startedAt = Date.now();
  /** This live run of the meeting (rtc_sessions.id in Meeting Insights). */
  readonly sessionId = uuidv7();
  title: string;
  locked = false;
  waitingRoomEnabled = false;
  ended = false;
  /** Set from the join ticket or the API's published policy: every meeting has one now (only the API makes meetings). Null only in unit tests. */
  policy: MeetingPolicy | null = null;

  private sessionRecorded = false;
  /** user id → participant id, so a user who comes back is the same participant. */
  private readonly userParticipants = new Map<string, string>();

  private readonly secret = randomBytes(16).toString('hex');
  private roomReady: Promise<void> | null = null;
  private readonly participants = new Map<string, Participant>();
  private readonly resumable = new Map<string, { participant: Participant; timer: NodeJS.Timeout }>();
  private readonly waiting = new Map<string, WaitingEntry>();
  private readonly feeds = new Map<number, Participant>();
  private readonly chat: ChatMessage[] = [];
  private readonly speaking = new Set<string>();
  /** Spotlighted for everyone by a host. Kept while someone is reconnecting (same id), dropped when they leave for good. */
  private readonly spotlight = new SpotlightList();
  private readonly log: Logger;

  constructor(
    readonly id: string,
    private readonly deps: MeetingDeps,
  ) {
    this.title = id;
    this.log = deps.log.child({ meeting: id });
  }

  get isEmpty(): boolean {
    return this.participants.size === 0 && this.waiting.size === 0 && this.resumable.size === 0;
  }

  get participantCount(): number {
    return this.participants.size;
  }

  info(): MeetingInfo {
    return {
      id: this.id,
      title: this.title,
      locked: this.locked,
      waitingRoomEnabled: this.waitingRoomEnabled,
      startedAt: this.startedAt,
      spotlight: this.spotlight.list(),
      ...(this.policy ? { features: { chat: this.policy.settings.chat, reactions: this.policy.settings.reactions, screenShare: this.policy.settings.screenShare } } : {}),
    };
  }

  /** Company meeting rules. Applied once, when the meeting is first seen with a policy. */
  applyPolicy(policy: MeetingPolicy): void {
    if (this.policy) return;
    this.policy = policy;
    this.title = policy.title;
    this.waitingRoomEnabled = policy.settings.waitingRoom;
  }

  // ================================================================ Meeting Insights events

  private emit(type: RtcEventType, e: Omit<EventInput, 'type' | 'sessionId' | 'code'> = {}): void {
    record({ type, sessionId: this.sessionId, code: this.id, ...e });
  }

  private ensureSessionRecorded(): void {
    if (this.sessionRecorded) return;
    this.sessionRecorded = true;
    this.emit('session.started', {
      at: this.startedAt,
      data: {
        code: this.id,
        title: this.title,
        mediaRoom: this.mediaRoom,
        meetingId: this.policy?.meetingId ?? null,
        orgId: this.policy?.orgId ?? null,
        settings: this.policy?.settings ?? null,
      },
    });
  }

  /** Close the session in Insights (host ended it, everyone left, a server went away). */
  recordEnd(reason: SessionEndReason): void {
    if (!this.sessionRecorded) return;
    this.emit('session.ended', { data: { reason }, severity: reason === 'host_ended' || reason === 'all_left' ? 'info' : 'error' });
    this.sessionRecorded = false;
  }

  private joinedData(p: Participant): ParticipantJoinedData {
    return {
      name: p.displayName,
      kind: p.identity.kind,
      userId: p.identity.userId,
      orgId: p.identity.orgId ?? this.policy?.orgId ?? null,
      role: p.role,
      micMuted: p.micMuted,
      cameraOff: p.cameraOff,
      joinMethod: p.identity.joinMethod,
    };
  }

  /** Quality samples and client events the SDK reports for Meeting Insights. */
  recordTelemetry(p: Participant, report: TelemetryReport): void {
    const offset = report.sentAt ? Date.now() - report.sentAt : 0;
    const ids = { participantId: p.id, connectionId: p.connectionId ?? undefined };
    if (report.client && !p.clientInfoSent) {
      p.clientInfoSent = true;
      this.emit('connection.client_info', { ...ids, data: { ...report.client } });
    }
    for (const e of report.events ?? []) {
      const severity = e.type === 'client.ice_failed' || e.type === 'client.error' ? 'error' : e.type === 'client.media_error' ? 'warning' : 'info';
      this.emit(e.type, { ...ids, at: e.at + offset, clientAt: e.at, data: e.data ?? {}, severity, source: 'client' });
    }
    for (const s of report.samples ?? []) {
      this.emit('quality.sample', { ...ids, at: s.at + offset, clientAt: s.at, data: { ...s, at: s.at + offset }, source: 'client' });
    }
  }

  // ================================================================ join / leave

  async join(client: ClientConnection, params: JoinParams, identity: Identity = ANONYMOUS): Promise<JoinResult> {
    try {
      return await this.tryJoin(client, params, identity);
    } catch (err) {
      if (err instanceof RequestError) {
        this.ensureSessionRecorded();
        this.emit('participant.join_failed', {
          severity: 'warning',
          data: { code: err.code, message: err.message, name: params.displayName, userId: identity.userId, userAgent: client.userAgent },
        });
      }
      throw err;
    }
  }

  private async tryJoin(client: ClientConnection, params: JoinParams, identity: Identity): Promise<JoinResult> {
    if (this.ended) throw new RequestError('meeting-ended', 'This meeting has ended.');

    // Someone whose socket dropped a moment ago comes back in place, media and all when their client kept it.
    const away = this.findAway(params.resumeToken, identity.userId);
    if (away) return this.comeBack(away, client, params);

    // A dropped participant can rejoin as themselves: with the resume token, or (signed-in) as the same user.
    let resumed = params.resumeToken ? this.takeResumable(params.resumeToken) : null;
    if (!resumed && identity.userId) {
      const seat = [...this.resumable.values()].find((r) => r.participant.identity.userId === identity.userId);
      if (seat) resumed = this.takeResumable(seat.participant.resumeToken);
    }
    if (resumed) {
      this.log.info({ participant: resumed.id }, 'participant resumed');
      return this.enter(resumed, client, params, true);
    }

    if (this.locked) throw new RequestError('meeting-locked', 'This meeting is locked.');
    if (this.policy && this.participants.size + this.waiting.size >= this.policy.settings.maxParticipants) {
      throw new RequestError('meeting-full', 'This meeting is full.');
    }

    // The same signed-in user keeps their participant id in this session (unless they're in on another device right now).
    const previousId = identity.userId ? this.userParticipants.get(identity.userId) : undefined;
    const reuse = previousId && !this.participants.has(previousId) && !this.waiting.has(previousId) ? previousId : undefined;
    const participant = new Participant(params.displayName, identity, reuse);

    const isOrganizer = identity.ticketRole === 'host' || identity.ticketRole === 'cohost';
    const hostHere = this.moderators().length > 0;
    let reason: WaitReason | null = null;
    if (this.policy && !isOrganizer && !hostHere && !this.policy.settings.joinBeforeHost) reason = 'host-not-here';
    else if (this.waitingRoomEnabled && hostHere && !isOrganizer && !identity.bypassLobby) reason = 'lobby';

    if (reason) {
      this.ensureSessionRecorded();
      this.waiting.set(participant.id, { participant, client, params, requestedAt: Date.now(), reason });
      client.setWaiting(this, participant.id);
      this.notifyWaitingRoom();
      this.emit('participant.waiting', { participantId: participant.id, data: { ...this.joinedData(participant), reason } });
      this.log.info({ participant: participant.id, name: params.displayName, reason }, 'participant waiting');
      return { status: 'waiting', reason };
    }
    return this.enter(participant, client, params);
  }

  /** Put a participant into the media room and the meeting. */
  private async enter(p: Participant, client: ClientConnection, params: JoinParams, resumed = false): Promise<JoinedResult> {
    p.displayName = params.displayName;
    p.micMuted = params.micMuted;
    p.cameraOff = params.cameraOff;
    p.screenSharing = false;
    p.streams = [];
    p.mediaUp = false;
    p.moderated = { audio: false, video: false };
    p.sub = Participant.freshSubscription();

    await this.ensureRoom();
    const session = await this.deps.media.createSession().catch((err: Error) => {
      throw new RequestError('media-server-error', `Media server unavailable: ${err.message}`);
    });
    try {
      const publisher = await session.attach(ROOM_PLUGIN);
      const { data } = await publisher.message({
        request: 'join',
        ptype: 'publisher',
        room: this.mediaRoom,
        display: p.displayName,
      });
      p.media = { session, publisher, subscriber: null, feedId: data.id, privateId: data.private_id };
      publisher.on('event', (d) => this.onPublisherEvent(d));
      publisher.on('webrtcup', () => {
        p.mediaUp = true;
        this.emit('media.webrtc_up', { participantId: p.id, connectionId: p.connectionId ?? undefined });
        this.syncOthers(p);
      });
      publisher.on('hangup', (reason) => {
        if (this.participants.has(p.id)) this.emit('media.hangup', { participantId: p.id, connectionId: p.connectionId ?? undefined, severity: 'warning', data: { reason } });
        this.onPublisherHangup(p);
      });
      publisher.on('slowlink', (info) => this.onSlowLink(p, info));
      session.on('destroyed', () => {
        if (p.media?.session === session) this.onMediaSessionLost(p);
      });
    } catch (err) {
      await session.destroy();
      throw new RequestError('media-server-error', `Could not join the media room: ${(err as Error).message}`);
    }
    if (this.ended || client.isClosed) {
      await session.destroy();
      p.media = null;
      throw new RequestError('meeting-ended', 'This meeting has ended.');
    }

    p.client = client;
    p.connectionId = client.id;
    p.clientInfoSent = false;
    client.attach(this, p);
    this.feeds.set(p.media.feedId, p);
    if (!resumed) this.assignRole(p);
    this.participants.set(p.id, p);
    if (p.identity.userId) this.userParticipants.set(p.identity.userId, p.id);
    this.deps.onActive(this);
    this.log.info({ participant: p.id, name: p.displayName, role: p.role }, 'participant joined');

    this.ensureSessionRecorded();
    this.emit(resumed ? 'participant.resumed' : 'participant.joined', { participantId: p.id, connectionId: client.id, data: { ...this.joinedData(p) } });
    this.emit('connection.opened', { participantId: p.id, connectionId: client.id, data: { userAgent: client.userAgent, ipHash: client.ipHash } });
    client.joinedAs = { sessionId: this.sessionId, code: this.id, participantId: p.id };
    if (isModerator(p.role)) setImmediate(() => void this.releaseHostWaiters());

    const result = this.joinedResult(p, false);
    this.broadcast('participant-joined', p.info(), p);
    // After the join response has gone out: subscribe them to everyone already publishing.
    setImmediate(() => void this.syncSubscriptions(p));
    return result;
  }

  private joinedResult(p: Participant, mediaKept: boolean): JoinedResult {
    return {
      status: 'joined',
      self: p.info(),
      meeting: this.info(),
      participants: [...this.participants.values()].filter((o) => o !== p).map((o) => o.info()),
      messages: this.chat.filter((m) => m.toId === null || m.toId === p.id || m.fromId === p.id),
      waiting: isModerator(p.role) ? this.waitingList() : [],
      resumeToken: p.resumeToken,
      iceServers: iceServersFor(p.id),
      mediaKept,
    };
  }

  async leave(p: Participant): Promise<void> {
    await this.removeParticipant(p, 'left');
  }

  /**
   * The participant's socket dropped. Usually that's a network change (Wi-Fi to mobile data): they stay
   * in the meeting with their media for a while, shown as reconnecting, so they can come back in place.
   */
  onClientClosed(p: Participant, closeCode?: number, closeReason?: string, serverStopping = false): void {
    // When this server is stopping, the session end tells the story: no per-person drop.
    const close = serverStopping ? undefined : { closeCode, closeReason };
    if (!serverStopping && p.media && config.resumeGraceMs > 0 && this.participants.get(p.id) === p) this.markAway(p, close);
    else void this.removeParticipant(p, 'disconnected', true, close);
  }

  private markAway(p: Participant, close: { closeCode?: number; closeReason?: string } | undefined): void {
    this.emitLeft(p, 'disconnected', close); // Insights: the drop, as before; 'participant.resumed' if they come back
    p.client?.detach();
    p.client = null;
    if (this.speaking.delete(p.id)) this.broadcast('speaking', { participantId: p.id, speaking: false });
    p.away = setTimeout(() => {
      p.away = null;
      void this.removeParticipant(p, 'disconnected', false, undefined, { seatReleased: !!close });
    }, config.resumeGraceMs);
    this.log.info({ participant: p.id }, 'participant reconnecting');
    this.broadcast('participant-updated', p.info());
  }

  /** Someone holding a seat here (in the room, away for a moment, or just dropped) has this resume token. */
  knowsResumeToken(token: string): boolean {
    return this.resumable.has(token) || [...this.participants.values()].some((p) => p.resumeToken === token);
  }

  private findAway(resumeToken: string | undefined, userId: string | null | undefined): Participant | null {
    const away = [...this.participants.values()].filter((p) => p.away);
    return (resumeToken && away.find((p) => p.resumeToken === resumeToken)) || (userId && away.find((p) => p.identity.userId === userId)) || null;
  }

  /** Someone reconnecting is back. With their old connections still alive on both sides, nothing else changes. */
  private async comeBack(p: Participant, client: ClientConnection, params: JoinParams): Promise<JoinedResult> {
    clearTimeout(p.away!);
    p.away = null;
    if (params.keepMedia && p.media) return this.resumeInPlace(p, client, params);
    // A new page or device: it brings new connections, so the media is replaced too.
    const media = p.media;
    p.media = null;
    if (media) {
      this.feeds.delete(media.feedId);
      void media.session.destroy();
    }
    this.log.info({ participant: p.id }, 'participant resumed');
    return this.enter(p, client, params, true);
  }

  private resumeInPlace(p: Participant, client: ClientConnection, params: JoinParams): JoinedResult {
    p.client = client;
    p.connectionId = client.id;
    p.clientInfoSent = false;
    p.displayName = params.displayName;
    p.micMuted = params.micMuted;
    p.cameraOff = params.cameraOff;
    client.attach(this, p);
    client.joinedAs = { sessionId: this.sessionId, code: this.id, participantId: p.id };
    this.log.info({ participant: p.id }, 'participant resumed in place');
    this.emit('participant.resumed', { participantId: p.id, connectionId: client.id, data: { ...this.joinedData(p), mediaKept: true } });
    this.emit('connection.opened', { participantId: p.id, connectionId: client.id, data: { userAgent: client.userAgent, ipHash: client.ipHash } });
    const result = this.joinedResult(p, true);
    this.broadcast('participant-updated', p.info(), p);
    // After the response: an offer they missed while away goes out again, then whatever changed meanwhile.
    setImmediate(() => {
      if (p.client !== client) return;
      if (p.sub.offered) {
        client.send('subscriber-offer', p.sub.offered);
        p.sub.dirty = true;
      } else {
        void this.syncSubscriptions(p);
      }
    });
    return result;
  }

  /** The media server reports heavy packet loss for this participant. */
  private onSlowLink(p: Participant, info: { uplink: boolean; lost: number }): void {
    const now = Date.now();
    if (now - p.lastSlowLinkAt < SLOW_LINK_EVERY_MS || !this.participants.has(p.id)) return;
    p.lastSlowLinkAt = now;
    this.emit('media.slow_link', { participantId: p.id, connectionId: p.connectionId ?? undefined, severity: 'warning', data: info });
  }

  /** Grant the ticket's role. Without a known policy (unit tests only), the first person in hosts. */
  private assignRole(p: Participant): void {
    const granted = p.identity.ticketRole;
    if (granted === 'host') {
      // The organizer arrives: someone promoted in the meantime becomes co-host.
      for (const other of this.participants.values()) {
        if (other.role === 'host') {
          other.role = 'cohost';
          this.broadcast('participant-updated', other.info());
          this.emit('participant.role_changed', { participantId: other.id, data: { role: 'cohost', reason: 'organizer_joined' } });
        }
      }
      p.role = 'host';
    } else if (granted === 'cohost') {
      p.role = this.hasHost() ? 'cohost' : 'host';
    } else if (!this.policy && !this.hasHost()) {
      p.role = 'host';
    } else {
      p.role = 'participant';
    }
  }

  /** A host arrived: people waiting for the host get in (or move to the lobby when it's on). */
  private async releaseHostWaiters(): Promise<void> {
    const waiters = [...this.waiting.values()].filter((w) => w.reason === 'host-not-here');
    if (!waiters.length) return;
    for (const w of waiters) {
      if (this.waitingRoomEnabled && !w.participant.identity.bypassLobby) {
        w.reason = 'lobby';
        continue;
      }
      this.waiting.delete(w.participant.id);
      try {
        const result = await this.enter(w.participant, w.client, w.params);
        w.client.send('admitted', result);
      } catch (err) {
        this.log.warn({ err: (err as Error).message }, 'letting in after the host arrived failed');
        w.client.send('denied', {});
        w.client.clearWaiting();
      }
    }
    this.notifyWaitingRoom();
  }

  onWaitingClientClosed(participantId: string): void {
    if (this.waiting.delete(participantId)) {
      this.notifyWaitingRoom();
      this.checkEmpty();
    }
  }

  private async removeParticipant(
    p: Participant,
    reason: 'left' | 'removed' | 'disconnected',
    resumable = false,
    close?: { closeCode?: number; closeReason?: string },
    /** Their grace period after a drop ran out: the drop was already recorded. */
    afterAway?: { seatReleased: boolean },
  ): Promise<void> {
    if (p.away) clearTimeout(p.away);
    p.away = null;
    if (!this.participants.delete(p.id)) return;
    // Others' quality wishes about them stay while they can still come back as the same person.
    if (!resumable) for (const other of this.participants.values()) other.videoQuality.delete(p.id);
    if (afterAway?.seatReleased) this.emit('participant.seat_released', { participantId: p.id });
    else if (!afterAway) this.emitLeft(p, reason, close);
    const media = p.media;
    p.media = null;
    p.client?.detach();
    p.client = null;
    this.speaking.delete(p.id);
    if (media) {
      this.feeds.delete(media.feedId);
      void media.session.destroy();
    }
    this.log.info({ participant: p.id, reason }, 'participant left');
    this.broadcast('participant-left', { participantId: p.id, reason });

    if (resumable) {
      const timer = setTimeout(() => {
        this.resumable.delete(p.resumeToken);
        if (close) this.emit('participant.seat_released', { participantId: p.id });
        this.dropSpotlight(p.id);
        this.ensureHost();
        this.checkEmpty();
      }, config.resumeGraceMs);
      this.resumable.set(p.resumeToken, { participant: p, timer });
    } else {
      // Gone for good. A signed-in user who comes back later gets the same id: they must not be spotlighted again.
      this.dropSpotlight(p.id);
      this.ensureHost();
    }
    this.checkEmpty();
  }

  private emitLeft(p: Participant, reason: 'left' | 'removed' | 'disconnected', close?: { closeCode?: number; closeReason?: string }): void {
    if (reason === 'disconnected' && !close) return;
    this.emit('participant.left', {
      participantId: p.id,
      connectionId: p.connectionId ?? undefined,
      severity: reason === 'disconnected' && close?.closeCode !== 1001 ? 'warning' : 'info',
      data: { reason, ...(close?.closeCode !== undefined ? { closeCode: close.closeCode } : {}), ...(close?.closeReason ? { closeReason: close.closeReason } : {}) },
    });
  }

  private takeResumable(token: string): Participant | null {
    const entry = this.resumable.get(token);
    if (!entry) return null;
    clearTimeout(entry.timer);
    this.resumable.delete(token);
    return entry.participant;
  }

  // ================================================================ media

  async publish(p: Participant, sdp: string, streams: PublishedStream[]): Promise<{ sdp: string }> {
    const media = this.requireMedia(p);
    if (streams.some((s) => s.source === 'screen') && !p.streams.some((s) => s.source === 'screen')) this.assertCanShare(p);
    let answer: Jsep | undefined;
    try {
      ({ jsep: answer } = await media.publisher.message(
        { request: 'configure', descriptions: streams.map((s) => ({ mid: s.mid, description: s.source })) },
        { type: 'offer', sdp },
      ));
    } catch (err) {
      this.emit('media.publish_failed', { participantId: p.id, connectionId: p.connectionId ?? undefined, severity: 'error', data: { message: (err as Error).message } });
      throw new RequestError('media-server-error', `Publishing failed: ${(err as Error).message}`);
    }
    if (!answer) throw new RequestError('media-server-error', 'The media server sent no answer.');
    p.streams = streams;
    p.simulcast = /^a=simulcast:/m.test(sdp);
    this.broadcast('participant-updated', p.info());
    // First publish: others subscribe once the media server reports 'webrtcup'. Renegotiation (screen share): now.
    if (p.mediaUp) this.syncOthers(p);
    return { sdp: answer.sdp };
  }

  /** Update everyone else's subscriptions after p's streams changed. */
  private syncOthers(p: Participant): void {
    for (const other of this.participants.values()) {
      if (other !== p) void this.syncSubscriptions(other);
    }
  }

  async trickle(p: Participant, target: 'publisher' | 'subscriber', candidate: Record<string, unknown> | null) {
    const media = this.requireMedia(p);
    const handle = target === 'publisher' ? media.publisher : media.subscriber;
    if (handle) await handle.trickle(candidate);
  }

  async subscriberAnswer(p: Participant, sdp: string): Promise<void> {
    const media = this.requireMedia(p);
    if (!media.subscriber) throw new RequestError('invalid-request', 'There is no subscriber offer to answer.');
    try {
      await media.subscriber.message({ request: 'start' }, { type: 'answer', sdp });
      p.sub.offered = null;
    } finally {
      p.sub.busy = false;
      this.continueSubscriptions(p);
    }
  }

  /**
   * Make the participant's subscriber connection receive every stream others publish.
   * Only one renegotiation runs at a time per participant; changes in between are batched.
   * The media server itself removes streams of people who leave, sending its own offer.
   */
  private async syncSubscriptions(p: Participant): Promise<void> {
    const media = p.media;
    if (!media || !p.client) return;
    if (p.sub.busy) {
      p.sub.dirty = true;
      return;
    }
    const desired = new Set<string>();
    const toAdd: { feed: number; mid: string }[] = [];
    for (const other of this.participants.values()) {
      if (other === p || !other.media || !other.mediaUp) continue;
      for (const s of other.streams) {
        const key = `${other.media.feedId}:${s.mid}`;
        desired.add(key);
        if (!p.sub.current.has(key)) toAdd.push({ feed: other.media.feedId, mid: s.mid });
      }
    }
    // Streams someone stopped publishing (e.g. screen share). Feeds of people who left
    // are skipped: the media server removes those by itself.
    const toRemove: { feed: number; mid: string }[] = [];
    for (const key of p.sub.current) {
      const [feed, mid] = key.split(':') as [string, string];
      if (!desired.has(key) && this.feeds.has(Number(feed))) toRemove.push({ feed: Number(feed), mid });
    }
    if (!toAdd.length && !toRemove.length) return;
    if (!media.subscriber && !toAdd.length) return;

    p.sub.busy = true;
    try {
      let res: { data: PluginData; jsep?: Jsep };
      if (!media.subscriber) {
        const handle = await media.session.attach(ROOM_PLUGIN);
        handle.on('event', (data, jsep) => this.onSubscriberEvent(p, handle, data, jsep));
        try {
          res = await handle.message({
            request: 'join',
            ptype: 'subscriber',
            room: this.mediaRoom,
            streams: toAdd,
            private_id: media.privateId,
          });
        } catch (err) {
          void handle.detach(); // a failed join leaves the handle unusable
          throw err;
        }
        media.subscriber = handle;
      } else {
        res = await media.subscriber.message({
          request: 'update',
          ...(toAdd.length ? { subscribe: toAdd } : {}),
          ...(toRemove.length ? { unsubscribe: toRemove } : {}),
        });
      }
      if (p.media !== media) return;
      if (res.jsep) {
        this.sendSubscriberOffer(p, res.jsep, res.data.streams ?? []);
      } else {
        this.applySubscribedStreams(p, res.data.streams ?? []);
        p.sub.busy = false;
        this.continueSubscriptions(p);
      }
    } catch (err) {
      this.log.warn({ participant: p.id, err: (err as Error).message }, 'subscription update failed, retrying');
      if (p.sub.retries >= 3)
        this.emit('media.subscribe_failed', { participantId: p.id, connectionId: p.connectionId ?? undefined, severity: 'error', data: { message: (err as Error).message } });
      p.sub.busy = false;
      if (p.sub.retries++ < 3) setTimeout(() => void this.syncSubscriptions(p), 1000 * p.sub.retries);
      return;
    }
    p.sub.retries = 0;
  }

  private continueSubscriptions(p: Participant): void {
    if (p.sub.queuedOffer) {
      const { jsep, streams } = p.sub.queuedOffer;
      p.sub.queuedOffer = null;
      this.sendSubscriberOffer(p, jsep, streams);
    } else if (p.sub.restart) {
      void this.runSubscriberRestart(p);
    } else if (p.sub.dirty) {
      p.sub.dirty = false;
      void this.syncSubscriptions(p);
    }
  }

  /** Offers the media server sends on its own, e.g. when a publisher leaves. */
  private onSubscriberEvent(p: Participant, handle: MediaHandle, data: PluginData, jsep: Jsep | undefined): void {
    if (p.media?.subscriber !== handle) return;
    if (!jsep) {
      if (data.streams) this.applySubscribedStreams(p, data.streams);
      return;
    }
    if (p.sub.busy) {
      p.sub.queuedOffer = { jsep, streams: data.streams ?? [] };
      return;
    }
    this.sendSubscriberOffer(p, jsep, data.streams ?? []);
  }

  /** streams null: the same streams as before (an ICE-restart offer). */
  private sendSubscriberOffer(p: Participant, jsep: Jsep, streams: PluginData[] | null): void {
    p.sub.busy = true;
    if (streams) this.applySubscribedStreams(p, streams);
    p.sub.offered = { sdp: jsep.sdp, streams: this.describeSubscribedStreams(streams ?? p.sub.lastStreams) };
    p.client?.send('subscriber-offer', p.sub.offered); // while they're away, it waits in p.sub.offered
  }

  /** The client's receiving connection lost its network path: ask the media server for an ICE-restart offer. */
  restartSubscriberIce(p: Participant): void {
    const media = this.requireMedia(p);
    if (!media.subscriber) return; // nothing received yet: the first offer will use the new network
    if (p.sub.busy) p.sub.restart = true;
    else void this.runSubscriberRestart(p);
  }

  private async runSubscriberRestart(p: Participant): Promise<void> {
    const media = p.media;
    if (!media?.subscriber || !p.client) return;
    p.sub.restart = false;
    p.sub.busy = true;
    try {
      const res = await media.subscriber.message({ request: 'configure', restart: true });
      if (p.media !== media) return;
      if (res.jsep) return this.sendSubscriberOffer(p, res.jsep, null);
    } catch (err) {
      this.log.warn({ participant: p.id, err: (err as Error).message }, 'ICE restart failed');
    }
    p.sub.busy = false;
    this.continueSubscriptions(p);
  }

  private applySubscribedStreams(p: Participant, streams: PluginData[]): void {
    p.sub.lastStreams = streams;
    const live = streams.filter((s) => s.type !== 'data' && s.active !== false && s.feed_id);
    const before = p.sub.mids;
    p.sub.current = new Set(live.map((s) => `${s.feed_id}:${s.feed_mid}`));
    p.sub.mids = new Map(live.map((s) => [`${s.feed_id}:${s.feed_mid}`, String(s.mid)]));
    // A camera that was just subscribed starts at the quality this person asked for earlier.
    for (const [targetId, quality] of p.videoQuality) {
      const key = this.cameraKey(targetId);
      if (key && p.sub.mids.has(key) && before.get(key) !== p.sub.mids.get(key)) void this.applyVideoQuality(p, targetId, quality);
    }
    // The rest start at their default ('*'): the media server would otherwise send its top layer.
    if (p.defaultQuality) {
      const fresh = this.camerasWithoutWish(p, (key) => before.get(key) !== p.sub.mids.get(key));
      void this.configureLayers(p, fresh, p.defaultQuality);
    }
  }

  // ================================================================ simulcast

  /**
   * Which camera layer p receives from one participant. The media server sends that layer, or a smaller
   * one while it stalls. Kept even while the target sends one size, in case they turn simulcast on later.
   * `targetId '*'`: the default for everyone p hasn't asked about, sent to the media server in one request.
   */
  async setVideoQuality(p: Participant, targetId: string, quality: VideoQuality): Promise<void> {
    if (targetId === '*') {
      if (p.defaultQuality === quality) return;
      p.defaultQuality = quality;
      await this.configureLayers(p, this.camerasWithoutWish(p), quality);
      return;
    }
    if (targetId === p.id) return;
    this.target(targetId);
    if (p.videoQuality.get(targetId) === quality) return;
    p.videoQuality.set(targetId, quality);
    await this.applyVideoQuality(p, targetId, quality);
  }

  private async applyVideoQuality(p: Participant, targetId: string, quality: VideoQuality): Promise<void> {
    if (!this.participants.get(targetId)?.simulcast) return; // one size: nothing to pick
    const key = this.cameraKey(targetId);
    const mid = key ? p.sub.mids.get(key) : undefined;
    if (mid) await this.configureLayers(p, [mid], quality); // otherwise applied when the subscription appears (applySubscribedStreams)
  }

  /** Subscriber mids of the simulcast cameras p receives and has no wish for (optionally only some of them). */
  private camerasWithoutWish(p: Participant, only?: (key: string) => boolean): string[] {
    const mids: string[] = [];
    for (const other of this.participants.values()) {
      if (other === p || !other.simulcast || p.videoQuality.has(other.id)) continue;
      const key = this.cameraKey(other.id);
      const mid = key ? p.sub.mids.get(key) : undefined;
      if (key && mid && (!only || only(key))) mids.push(mid);
    }
    return mids;
  }

  /** One subscriber configure that sets the layer of several streams. */
  private async configureLayers(p: Participant, mids: string[], quality: VideoQuality): Promise<void> {
    const subscriber = p.media?.subscriber;
    if (!mids.length || !subscriber) return;
    try {
      await subscriber.message({ request: 'configure', streams: mids.map((mid) => ({ mid, substream: SUBSTREAM[quality] })) });
    } catch (err) {
      this.log.debug({ participant: p.id, streams: mids.length, err: (err as Error).message }, 'video quality not applied');
    }
  }

  /** "feedId:mid" of someone's camera stream, if they publish one. */
  private cameraKey(participantId: string): string | null {
    const t = this.participants.get(participantId);
    const camera = t?.streams.find((s) => s.source === 'camera');
    return t?.media && camera ? `${t.media.feedId}:${camera.mid}` : null;
  }

  private describeSubscribedStreams(streams: PluginData[]): SubscribedStream[] {
    return streams
      .filter((s) => s.type === 'audio' || s.type === 'video')
      .map((s) => {
        const owner = this.feeds.get(s.feed_id);
        const source: TrackSource = owner?.streams.find((o) => o.mid === s.feed_mid)?.source ?? (s.type === 'audio' ? 'microphone' : 'camera');
        return {
          mid: String(s.mid),
          participantId: owner?.id ?? '',
          kind: s.type,
          source,
          active: s.active !== false && owner !== undefined,
        };
      });
  }

  private onPublisherEvent(data: PluginData): void {
    if (data.videoroom !== 'talking' && data.videoroom !== 'stopped-talking') return;
    // Every publisher in the room gets these; the Set removes duplicates.
    const p = this.feeds.get(data.id);
    if (!p) return;
    const speaking = data.videoroom === 'talking';
    if (speaking === this.speaking.has(p.id)) return;
    if (speaking) this.speaking.add(p.id);
    else this.speaking.delete(p.id);
    this.broadcast('speaking', { participantId: p.id, speaking });
  }

  private onPublisherHangup(p: Participant): void {
    p.mediaUp = false;
    if (!this.participants.has(p.id) || !p.streams.length) return;
    p.streams = [];
    this.broadcast('participant-updated', p.info());
  }

  /** The media server dropped this participant's session: close their socket so the SDK reconnects. */
  private onMediaSessionLost(p: Participant): void {
    if (!this.participants.has(p.id)) return;
    this.log.warn({ participant: p.id }, 'media session lost');
    this.emit('media.session_lost', { participantId: p.id, connectionId: p.connectionId ?? undefined, severity: 'error' });
    // Nothing left to keep: they rejoin with new media (and drop out now if they were already away).
    const media = p.media;
    p.media = null;
    if (media) this.feeds.delete(media.feedId);
    if (p.away) void this.removeParticipant(p, 'disconnected', true);
    else p.client?.close(1011, 'media session lost');
  }

  // ================================================================ participant actions

  async setMediaState(p: Participant, state: RequestParams<'set-media-state'>): Promise<void> {
    if (state.screenSharing && !p.screenSharing) this.assertCanShare(p);
    const ids = { participantId: p.id, connectionId: p.connectionId ?? undefined };
    if (state.micMuted !== undefined && state.micMuted !== p.micMuted) this.emit(state.micMuted ? 'media.mic_muted' : 'media.mic_unmuted', ids);
    if (state.cameraOff !== undefined && state.cameraOff !== p.cameraOff) this.emit(state.cameraOff ? 'media.camera_off' : 'media.camera_on', ids);
    if (state.screenSharing !== undefined && state.screenSharing !== p.screenSharing)
      this.emit(state.screenSharing ? 'media.screen_share_started' : 'media.screen_share_stopped', ids);
    if (state.micMuted !== undefined) {
      p.micMuted = state.micMuted;
      if (!state.micMuted && p.moderated.audio) {
        await this.moderateStream(p, 'microphone', false);
        p.moderated.audio = false;
      }
    }
    if (state.cameraOff !== undefined) {
      p.cameraOff = state.cameraOff;
      if (!state.cameraOff && p.moderated.video) {
        await this.moderateStream(p, 'camera', false);
        p.moderated.video = false;
      }
    }
    if (state.screenSharing !== undefined) p.screenSharing = state.screenSharing;
    this.broadcast('participant-updated', p.info());
  }

  sendChat(p: Participant, text: string, toId: string | null): ChatMessage {
    if (this.policy && !this.policy.settings.chat) throw new RequestError('forbidden', 'Chat is turned off in this meeting.');
    if (toId && !this.participants.has(toId)) throw new RequestError('not-found', 'That person is not in the meeting.');
    const message: ChatMessage = {
      id: randomUUID(),
      fromId: p.id,
      fromName: p.displayName,
      text,
      toId,
      sentAt: Date.now(),
    };
    this.chat.push(message);
    if (this.chat.length > MAX_CHAT_HISTORY) this.chat.shift();
    if (toId) this.participants.get(toId)?.client?.send('chat', message);
    else this.broadcast('chat', message, p);
    return message;
  }

  setHand(p: Participant, raised: boolean): void {
    p.handRaised = raised;
    this.broadcast('participant-updated', p.info());
  }

  sendReaction(p: Participant, emoji: string): void {
    if (this.policy && !this.policy.settings.reactions) throw new RequestError('forbidden', 'Reactions are turned off in this meeting.');
    this.broadcast('reaction', { participantId: p.id, emoji }, p);
  }

  // ================================================================ host & co-host

  async muteParticipant(by: Participant, targetId: string): Promise<void> {
    await this.muteOne(by, this.target(targetId));
  }

  async muteAll(by: Participant): Promise<void> {
    for (const p of [...this.participants.values()]) {
      if (p !== by) await this.muteOne(by, p);
    }
  }

  requestUnmute(by: Participant, targetId: string): void {
    this.target(targetId).client?.send('unmute-requested', { byId: by.id });
  }

  async stopVideo(by: Participant, targetId: string): Promise<void> {
    const t = this.target(targetId);
    await this.moderateStream(t, 'camera', true);
    t.moderated.video = true;
    t.cameraOff = true;
    t.client?.send('video-stopped-by-host', { byId: by.id });
    this.broadcast('participant-updated', t.info());
  }

  lowerHand(_by: Participant, targetId: string): void {
    this.setHand(this.target(targetId), false);
  }

  async removeByHost(by: Participant, targetId: string): Promise<void> {
    const t = this.target(targetId);
    if (t === by) throw new RequestError('invalid-request', 'Use leave() to leave the meeting.');
    if (t.role === 'host' && by.role !== 'host') throw new RequestError('forbidden', 'Co-hosts cannot remove the host.');
    if (t.media) {
      await this.control({ request: 'kick', id: t.media.feedId }).catch((err) => this.log.warn({ err: (err as Error).message }, 'kick failed'));
    }
    const client = t.client;
    this.emit('participant.removed', { participantId: by.id, targetParticipantId: t.id });
    client?.send('removed', { byId: by.id });
    await this.removeParticipant(t, 'removed');
    setTimeout(() => client?.close(4001, 'removed from meeting'), 200);
  }

  setLocked(locked: boolean): void {
    if (locked !== this.locked) this.emit(locked ? 'meeting.locked' : 'meeting.unlocked');
    this.locked = locked;
    this.broadcast('meeting-updated', this.info());
  }

  /** Spotlight someone for everyone, or remove theirs. Repeating a request changes nothing. */
  setSpotlight(by: Participant, targetId: string, on: boolean): void {
    if (on) {
      this.target(targetId); // only people in the meeting (not the waiting room)
      if (!this.spotlight.add(targetId)) return;
    } else if (!this.spotlight.remove(targetId)) {
      return;
    }
    this.spotlightChanged(by, on ? 'on' : 'off', targetId);
  }

  clearSpotlight(by: Participant): void {
    if (this.spotlight.clear()) this.spotlightChanged(by, 'clear');
  }

  /** Someone left for good: their spotlight goes, and everyone hears about it. */
  private dropSpotlight(participantId: string): void {
    if (this.spotlight.remove(participantId)) this.spotlightChanged(null, 'off', participantId);
  }

  private spotlightChanged(by: Participant | null, action: 'on' | 'off' | 'clear', targetId?: string): void {
    this.emit('meeting.spotlight_changed', { participantId: by?.id, targetParticipantId: targetId, data: { participantIds: this.spotlight.list(), action } });
    this.broadcast('meeting-updated', this.info());
  }

  setWaitingRoom(enabled: boolean): void {
    if (enabled !== this.waitingRoomEnabled) this.emit('waiting_room.toggled', { data: { enabled } });
    this.waitingRoomEnabled = enabled;
    this.broadcast('meeting-updated', this.info());
  }

  async admit(by: Participant, participantId: string): Promise<void> {
    const entry = this.waiting.get(participantId);
    if (!entry) throw new RequestError('not-found', 'That person is no longer waiting.');
    this.waiting.delete(participantId);
    this.emit('participant.admitted', { participantId: by.id, targetParticipantId: participantId });
    this.notifyWaitingRoom();
    try {
      const result = await this.enter(entry.participant, entry.client, entry.params);
      entry.client.send('admitted', result);
    } catch (err) {
      this.log.warn({ err: (err as Error).message }, 'admit failed');
      entry.client.send('denied', {});
      entry.client.clearWaiting();
    }
  }

  deny(by: Participant, participantId: string): void {
    const entry = this.waiting.get(participantId);
    if (!entry) throw new RequestError('not-found', 'That person is no longer waiting.');
    this.waiting.delete(participantId);
    this.emit('participant.denied', { participantId: by.id, targetParticipantId: participantId });
    entry.client.send('denied', {});
    entry.client.clearWaiting();
    this.notifyWaitingRoom();
    this.checkEmpty();
  }

  async admitAll(by: Participant): Promise<void> {
    for (const id of [...this.waiting.keys()]) await this.admit(by, id);
  }

  setRole(by: Participant, targetId: string, role: Role): void {
    if (by.role !== 'host') throw new RequestError('forbidden', 'Only the host can change roles.');
    const t = this.target(targetId);
    if (t === by) throw new RequestError('invalid-request', 'Hand over host to someone else instead.');
    if (role === 'host') {
      t.role = 'host';
      by.role = 'cohost';
      this.broadcast('participant-updated', by.info());
      this.emit('participant.role_changed', { participantId: by.id, data: { role: 'cohost', by: by.id } });
    } else {
      t.role = role;
    }
    this.emit('participant.role_changed', { participantId: t.id, data: { role: t.role, by: by.id } });
    this.broadcast('participant-updated', t.info());
    if (isModerator(t.role)) t.client?.send('waiting-room-updated', { waiting: this.waitingList() });
  }

  async end(by: Participant | null): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.log.info({ by: by?.id }, 'meeting ended');
    this.recordEnd(by ? 'host_ended' : 'error');
    const byId = by?.id ?? null;
    for (const entry of this.waiting.values()) {
      entry.client.send('meeting-ended', { byId });
      entry.client.clearWaiting();
    }
    this.waiting.clear();
    for (const p of this.participants.values()) {
      if (p.away) clearTimeout(p.away);
      p.away = null;
      const client = p.client;
      const media = p.media;
      client?.detach();
      // Clear first: destroying the session fires 'destroyed', which must not look like a lost connection.
      p.media = null;
      p.client = null;
      if (media) void media.session.destroy();
      if (client && p !== by) {
        client.send('meeting-ended', { byId });
        setTimeout(() => client.close(1000, 'meeting ended'), 200);
      }
    }
    this.participants.clear();
    for (const { timer } of this.resumable.values()) clearTimeout(timer);
    this.resumable.clear();
    await this.destroyRoom();
    this.deps.onEnded(this);
  }

  // ================================================================ helpers

  async destroyRoom(): Promise<void> {
    if (!this.roomReady) return;
    this.roomReady = null;
    await this.control({ request: 'destroy' }).catch(() => undefined);
  }

  /** Close every socket (e.g. the media server restarted); clients reconnect on their own. */
  closeAllClients(code: number, reason: string): void {
    for (const p of this.participants.values()) p.client?.close(code, reason);
    for (const entry of this.waiting.values()) entry.client.close(code, reason);
  }

  private ensureRoom(): Promise<void> {
    this.roomReady ??= this.deps
      .control()
      .message({
        request: 'create',
        room: this.mediaRoom,
        description: `DMeet ${this.id}`,
        secret: this.secret,
        ...(config.mediaAdminKey ? { admin_key: config.mediaAdminKey } : {}),
        is_private: true,
        permanent: false,
        publishers: 100,
        bitrate: config.publisherBitrate,
        fir_freq: 10,
        audiolevel_event: true,
        audio_active_packets: 25,
        audio_level_average: 40,
        notify_joining: false,
      })
      .then(() => this.log.info({ mediaRoom: this.mediaRoom }, 'media room created'))
      .catch((err: Error) => {
        this.roomReady = null;
        throw new RequestError('media-server-error', `Could not create the media room: ${err.message}`);
      });
    return this.roomReady;
  }

  /** Room-level media server request with our room id and secret filled in. */
  private control(body: Record<string, unknown>) {
    return this.deps.control().message({ ...body, room: this.mediaRoom, secret: this.secret });
  }

  private async moderateStream(p: Participant, source: TrackSource, mute: boolean): Promise<void> {
    const mid = p.streamMid(source);
    if (!mid || !p.media) return;
    await this.control({ request: 'moderate', id: p.media.feedId, mid, mute }).catch((err) => this.log.warn({ err: (err as Error).message }, 'moderate failed'));
  }

  private async muteOne(by: Participant, t: Participant): Promise<void> {
    if (t.moderated.audio && t.micMuted) return;
    await this.moderateStream(t, 'microphone', true);
    t.moderated.audio = true;
    t.micMuted = true;
    t.client?.send('muted-by-host', { byId: by.id });
    this.emit('media.muted_by_host', { participantId: by.id, targetParticipantId: t.id });
    this.broadcast('participant-updated', t.info());
  }

  private target(id: string): Participant {
    const p = this.participants.get(id);
    if (!p) throw new RequestError('not-found', 'That person is not in the meeting.');
    return p;
  }

  private requireMedia(p: Participant) {
    if (!p.media) throw new RequestError('not-joined', 'Not connected to the media room.');
    return p.media;
  }

  private assertCanShare(p: Participant): void {
    if (this.policy?.settings.screenShare === 'hosts' && !isModerator(p.role)) {
      throw new RequestError('forbidden', 'Only hosts can share their screen in this meeting.');
    }
  }

  private hasHost(): boolean {
    for (const p of this.participants.values()) if (p.role === 'host') return true;
    return false;
  }

  private moderators(): Participant[] {
    return [...this.participants.values()].filter((p) => isModerator(p.role));
  }

  /** If the host is gone for good, promote a co-host, else the longest-present participant. */
  private ensureHost(): void {
    if (this.hasHost() || this.ended) return;
    for (const { participant } of this.resumable.values()) if (participant.role === 'host') return;
    const all = [...this.participants.values()];
    const next = all.find((p) => p.role === 'cohost') ?? all.sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (!next) return;
    next.role = 'host';
    this.log.info({ participant: next.id }, 'promoted to host');
    this.emit('participant.role_changed', { participantId: next.id, data: { role: 'host', reason: 'host_left' } });
    this.broadcast('participant-updated', next.info());
    next.client?.send('waiting-room-updated', { waiting: this.waitingList() });
  }

  private waitingList(): WaitingParticipant[] {
    return [...this.waiting.values()].map((w) => ({
      id: w.participant.id,
      displayName: w.participant.displayName,
      requestedAt: w.requestedAt,
    }));
  }

  private notifyWaitingRoom(): void {
    const waiting = this.waitingList();
    for (const m of this.moderators()) m.client?.send('waiting-room-updated', { waiting });
  }

  private checkEmpty(): void {
    if (this.isEmpty) this.deps.onEmpty(this);
  }

  private broadcast<E extends EventName>(event: E, data: Events[E], except?: Participant): void {
    for (const p of this.participants.values()) {
      if (p !== except) p.client?.send(event, data);
    }
  }
}
