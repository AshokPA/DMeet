import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import {
  mayChat,
  mayReact,
  mayShareScreen,
  type BlockedParticipant,
  type ChatMessage,
  type EventMessage,
  type EventName,
  type Events,
  type JoinedResult,
  type JoinResult,
  type MeetingFeatures,
  type MeetingInfo,
  type PublishedStream,
  type RequestParams,
  type Role,
  type ScreenShareStopReason,
  type ServerCapability,
  type SubscribedStream,
  type TelemetryReport,
  type TrackSource,
  type VideoQuality,
  type WaitingParticipant,
} from '@dmeet/core/protocol';
import { uuidv7, type MeetingPolicy, type ParticipantJoinedData, type RtcEventType, type SessionEndReason } from '@dmeet/contracts';
import { config } from '../config.js';
import { iceServersFor } from '../signaling/turn.js';
import * as E from '@dmeet/core/errors';
import { RequestError } from '../errors.js';
import { metrics } from '../metrics.js';
import type { MediaConnection, MediaHandle, Jsep, PluginData } from '../media/client.js';
import { ROOM_PLUGIN } from '../media/wire.js';
import type { ClientConnection } from '../signaling/client-connection.js';
import { record, type EventInput } from '../valkey.js';
import { ANONYMOUS, Participant, type Identity } from './participant.js';
import { ASK_COOLDOWN_MS, BULK_CONCURRENCY, Blocklist, ChatBlocks, mapLimit, mayUnmute, resolveFeatures } from './moderation.js';
import { SpotlightList } from './spotlight.js';

const MAX_CHAT_HISTORY = 500;
const SLOW_LINK_EVERY_MS = 10_000;
/** Simulcast layer per quality. The media server numbers them from the smallest (0) up. */
const SUBSTREAM: Record<VideoQuality, number> = { low: 0, medium: 1, high: 2 };
/** Host actions this server understands beyond the base protocol (JoinedResult.capabilities). */
const CAPABILITIES: ServerCapability[] = ['request-video', 'chat-block'];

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
  /** What participants may do right now: starts from the policy, hosts change it during the call (set-features). Session only. */
  features: Required<MeetingFeatures> = resolveFeatures(null);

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
  /** Signed-in users a host removed and kept out of this session. */
  private readonly blocklist = new Blocklist();
  /** Signed-in users whose chat a host turned off, so it stays off when they rejoin this session. */
  private readonly chatBlocks = new ChatBlocks();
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
      features: { ...this.features },
    };
  }

  /** Company meeting rules. Applied once, when the meeting is first seen with a policy. */
  applyPolicy(policy: MeetingPolicy): void {
    if (this.policy) return;
    this.policy = policy;
    this.title = policy.title;
    this.waitingRoomEnabled = policy.settings.waitingRoom;
    this.features = resolveFeatures(policy);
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
          data: { code: err.code, errorId: err.errorId, message: err.message, name: params.displayName, userId: identity.userId, userAgent: client.userAgent },
        });
      }
      throw err;
    }
  }

  private async tryJoin(client: ClientConnection, params: JoinParams, identity: Identity): Promise<JoinResult> {
    if (this.ended) throw new RequestError(E.MEETING_ENDED);
    // Before every way back in (away, resumable seat, new seat, waiting room): a removed and blocked user stays out.
    if (identity.userId && this.blocklist.has(identity.userId)) throw new RequestError(E.REMOVED_FROM_MEETING);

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

    if (this.locked) throw new RequestError(E.MEETING_LOCKED);
    if (this.policy && this.participants.size + this.waiting.size >= this.policy.settings.maxParticipants) {
      throw new RequestError(E.MEETING_FULL);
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
    p.moderated = { audio: false, video: false, screen: false };
    p.sub = Participant.freshSubscription();

    await this.ensureRoom();
    const session = await this.deps.media.createSession().catch((err: Error) => {
      throw new RequestError(E.MEDIA_SERVER_UNREACHABLE, { cause: err.message });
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
      throw new RequestError(E.MEDIA_ROOM_JOIN_FAILED, { cause: (err as Error).message });
    }
    if (this.ended || client.isClosed) {
      await session.destroy();
      p.media = null;
      throw new RequestError(E.MEETING_ENDED_WHILE_JOINING);
    }

    p.client = client;
    p.connectionId = client.id;
    p.clientInfoSent = false;
    client.attach(this, p);
    this.feeds.set(p.media.feedId, p);
    if (!resumed) {
      this.assignRole(p);
      // A resumed seat keeps its own flag; a new seat of a signed-in user gets their block back.
      const userId = p.identity.userId;
      p.chatBlocked = !isModerator(p.role) && !!userId && this.chatBlocks.has(userId);
    }
    // Under hard mute they arrive muted, whatever they chose before joining (the mic is moderated once published).
    if (!mayUnmute(p, this.features)) p.micMuted = true;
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
      ...(isModerator(p.role) ? { blocked: this.blocklist.list() } : {}),
      capabilities: CAPABILITIES,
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
    // The kept feed is still moderated at the media server: their client doesn't decide that they're unmuted.
    this.enforceHardMute(p);
    if (p.moderated.audio) p.micMuted = true;
    const forcedMute = p.micMuted && !params.micMuted;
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
      if (forcedMute) client.send('muted-by-host', { byId: this.moderators()[0]?.id ?? '' });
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
    const newShare = streams.some((s) => s.source === 'screen') && !p.streams.some((s) => s.source === 'screen');
    if (newShare) this.assertCanShare(p);
    let answer: Jsep | undefined;
    try {
      ({ jsep: answer } = await media.publisher.message(
        { request: 'configure', descriptions: streams.map((s) => ({ mid: s.mid, description: s.source })) },
        { type: 'offer', sdp },
      ));
    } catch (err) {
      this.emit('media.publish_failed', { participantId: p.id, connectionId: p.connectionId ?? undefined, severity: 'error', data: { message: (err as Error).message } });
      throw new RequestError(E.PUBLISH_FAILED, { cause: (err as Error).message });
    }
    if (!answer) throw new RequestError(E.PUBLISH_NO_ANSWER);
    const micBefore = p.streamMid('microphone');
    p.streams = streams;
    p.simulcast = /^a=simulcast:/m.test(sdp);
    if (newShare && p.moderated.screen) {
      // Sharing again after a host stopped it: the SDK reuses the screen's m-line (same mid), still muted at the media server.
      p.moderated.screen = false;
      void this.moderateStream(p, 'screen', false);
      void this.moderateStream(p, 'screen-audio', false);
    }
    // Late joiners, people let in from the waiting room and rejoins with new media arrive muted under hard mute.
    this.enforceHardMute(p, p.streamMid('microphone') !== micBefore);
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
    if (!media.subscriber) throw new RequestError(E.NO_SUBSCRIBER_OFFER);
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
        // A share a host stopped reaches nobody, even if the sharer's app ignores the stop.
        if (other.moderated.screen && (s.source === 'screen' || s.source === 'screen-audio')) continue;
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

  /**
   * Every check runs before any change or Insights event. Flags change synchronously, then the media
   * server hears about it: a "Mute all" that lands while this waits can't be undone by it.
   */
  async setMediaState(p: Participant, state: RequestParams<'set-media-state'>): Promise<void> {
    if (state.screenSharing && !p.screenSharing) this.assertCanShare(p);
    if (state.micMuted === false && !mayUnmute(p, this.features)) throw new RequestError(E.UNMUTE_NOT_ALLOWED);
    const ids = { participantId: p.id, connectionId: p.connectionId ?? undefined };
    if (state.micMuted !== undefined && state.micMuted !== p.micMuted) this.emit(state.micMuted ? 'media.mic_muted' : 'media.mic_unmuted', ids);
    if (state.cameraOff !== undefined && state.cameraOff !== p.cameraOff) this.emit(state.cameraOff ? 'media.camera_off' : 'media.camera_on', ids);
    if (state.screenSharing !== undefined && state.screenSharing !== p.screenSharing)
      this.emit(state.screenSharing ? 'media.screen_share_started' : 'media.screen_share_stopped', ids);
    const lifted: Promise<void>[] = [];
    if (state.micMuted !== undefined) {
      p.micMuted = state.micMuted;
      if (!state.micMuted && p.moderated.audio) {
        p.moderated.audio = false;
        lifted.push(this.moderateStream(p, 'microphone', false));
      }
    }
    if (state.cameraOff !== undefined) {
      p.cameraOff = state.cameraOff;
      if (!state.cameraOff && p.moderated.video) {
        p.moderated.video = false;
        lifted.push(this.moderateStream(p, 'camera', false));
      }
    }
    if (state.screenSharing !== undefined) p.screenSharing = state.screenSharing;
    await Promise.all(lifted);
    this.broadcast('participant-updated', p.info());
  }

  sendChat(p: Participant, text: string, toId: string | null): ChatMessage {
    // The more specific reason first: a host turned off this person's chat.
    if (p.chatBlocked && !isModerator(p.role)) throw new RequestError(E.CHAT_BLOCKED);
    if (!mayChat(p.role, this.features)) throw new RequestError(E.CHAT_OFF);
    if (toId && !this.participants.has(toId)) throw new RequestError(E.PARTICIPANT_NOT_FOUND);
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
    if (!mayReact(p.role, this.features)) throw new RequestError(E.REACTIONS_OFF);
    this.broadcast('reaction', { participantId: p.id, emoji }, p);
  }

  // ================================================================ host & co-host

  async muteParticipant(by: Participant, targetId: string): Promise<void> {
    const t = this.target(targetId);
    const wasAllowed = t.unmuteAllowed;
    const alreadyMuted = t.moderated.audio && t.micMuted;
    t.unmuteAllowed = false;
    const muting = this.muteOne(by, t);
    // muteOne changed the flags synchronously: one update with both changes.
    if (wasAllowed || !alreadyMuted) this.broadcast('participant-updated', t.info());
    await muting;
  }

  /**
   * Mute everyone except `by`. `selfUnmute` (when given) is applied first, before any await, so an unmute
   * that starts afterwards is refused. Everyone hears about it in one 'participants-changed', not one
   * update per person.
   */
  async muteAll(by: Participant, selfUnmute?: boolean): Promise<void> {
    if (selfUnmute !== undefined) await this.setFeatures(by, { selfUnmute });
    const others = [...this.participants.values()].filter((p) => p !== by);
    const changed = new Set<string>();
    for (const p of others) {
      if (p.unmuteAllowed) changed.add(p.id);
      p.unmuteAllowed = false;
    }
    await mapLimit(others, BULK_CONCURRENCY, async (p) => {
      if (await this.muteOne(by, p)) changed.add(p.id);
    });
    if (changed.size) this.broadcast('participants-changed', { participantIds: [...changed], changes: { micMuted: true, unmuteAllowed: false }, byId: by.id });
  }

  /**
   * Ask someone to unmute. While self-unmute is off, this is also what lets that one person unmute: that
   * always happens, but they get at most one prompt per cooldown (ASK_COOLDOWN_MS), whichever host asks.
   */
  requestUnmute(by: Participant, targetId: string): void {
    const t = this.target(targetId);
    if (!mayUnmute(t, this.features)) {
      t.unmuteAllowed = true;
      this.broadcast('participant-updated', t.info());
    }
    const now = Date.now();
    if (!t.client || now - t.lastUnmuteAskAt < ASK_COOLDOWN_MS) return;
    t.lastUnmuteAskAt = now;
    t.client.send('unmute-requested', { byId: by.id });
  }

  /**
   * Ask someone to turn their camera on: a prompt to them only, and they choose. Nothing changes here but
   * the time of the ask. Ignored for yourself, a camera that's on, someone reconnecting, or a repeat ask
   * inside the cooldown (from any host).
   */
  requestVideo(by: Participant, targetId: string): void {
    const t = this.target(targetId);
    const now = Date.now();
    if (t === by || !t.cameraOff || !t.client || now - t.lastVideoAskAt < ASK_COOLDOWN_MS) return;
    t.lastVideoAskAt = now;
    t.client.send('video-requested', { byId: by.id });
    this.emit('media.video_requested', { participantId: by.id, targetParticipantId: t.id });
  }

  /**
   * Turn chat off or back on for one participant (they can still read). A signed-in user's other seats
   * (another device, a seat held after a drop) change with it, and the block is kept by user id so it
   * comes back when they rejoin this session. Hosts and co-hosts can always chat.
   */
  setChatBlocked(by: Participant, targetId: string, blocked: boolean): void {
    const t = this.target(targetId);
    if (isModerator(t.role)) throw new RequestError(E.CANNOT_BLOCK_MODERATOR_CHAT);
    if (t.chatBlocked === blocked) return;
    const userId = t.identity.userId;
    if (userId && blocked) this.chatBlocks.set(userId, by.id);
    else if (userId) this.chatBlocks.delete(userId);
    const seats = userId ? this.seatsOf(userId) : [t];
    for (const seat of seats) {
      if (isModerator(seat.role) || seat.chatBlocked === blocked) continue;
      seat.chatBlocked = blocked;
      if (this.participants.get(seat.id) !== seat) continue; // a held seat: they learn it when they rejoin
      seat.client?.send('chat-block-changed', { byId: by.id, blocked });
      this.broadcast('participant-updated', seat.info());
    }
    this.emit('participant.chat_blocked', { participantId: by.id, targetParticipantId: t.id, data: { blocked } });
  }

  /** Every seat of a signed-in user: in the meeting (any device, or away) and held after a drop. */
  private seatsOf(userId: string): Participant[] {
    const inMeeting = [...this.participants.values()].filter((p) => p.identity.userId === userId);
    const held = [...this.resumable.values()].map((r) => r.participant).filter((p) => p.identity.userId === userId);
    return [...inMeeting, ...held];
  }

  /** Hosts and co-hosts can always chat: a promotion lifts a chat block for good (a later demotion doesn't bring it back). */
  private liftChatBlockOnPromotion(p: Participant): void {
    if (!isModerator(p.role)) return;
    p.chatBlocked = false;
    if (p.identity.userId) this.chatBlocks.delete(p.identity.userId);
  }

  /**
   * Change what participants may do. Only fields that really change count; nothing changed means no
   * broadcast. Turning sharing to hosts-only stops participants' running shares.
   */
  async setFeatures(by: Participant, patch: Partial<MeetingFeatures>): Promise<void> {
    const changes: Partial<MeetingFeatures> = {};
    if (patch.chat !== undefined && patch.chat !== this.features.chat) changes.chat = patch.chat;
    if (patch.reactions !== undefined && patch.reactions !== this.features.reactions) changes.reactions = patch.reactions;
    if (patch.screenShare !== undefined && patch.screenShare !== this.features.screenShare) changes.screenShare = patch.screenShare;
    if (patch.selfUnmute !== undefined && patch.selfUnmute !== this.features.selfUnmute) changes.selfUnmute = patch.selfUnmute;
    if (!Object.keys(changes).length) return;
    Object.assign(this.features, changes);
    this.emit('meeting.features_changed', { participantId: by.id, data: { changes } });
    this.broadcast('meeting-updated', this.info());
    if (changes.selfUnmute === true) {
      // Only matters while self-unmute is off: cleared, so a later hard mute starts from nobody allowed.
      const allowed = [...this.participants.values()].filter((p) => p.unmuteAllowed);
      for (const p of allowed) p.unmuteAllowed = false;
      if (allowed.length) this.broadcast('participants-changed', { participantIds: allowed.map((p) => p.id), changes: { unmuteAllowed: false }, byId: by.id });
    }
    if (changes.screenShare === 'hosts') {
      const sharing = [...this.participants.values()].filter((p) => !isModerator(p.role) && this.isSharing(p));
      await Promise.all(sharing.map((p) => this.stopShare(by, p, 'hosts-only')));
    }
  }

  /** Stop one person's screen share. Nothing happens if they aren't sharing. */
  async stopScreenShare(by: Participant, targetId: string): Promise<void> {
    const t = this.target(targetId);
    if (t.role === 'host' && by.role !== 'host') throw new RequestError(E.COHOST_CANNOT_STOP_HOST_SHARE);
    if (this.isSharing(t)) await this.stopShare(by, t, 'host');
  }

  /**
   * Flags first (nobody is subscribed to a moderated screen any more), then the media server drops it,
   * so it stays stopped even if the sharer's app ignores the event.
   */
  private async stopShare(by: Participant, t: Participant, reason: ScreenShareStopReason): Promise<void> {
    t.moderated.screen = true;
    t.screenSharing = false;
    const muting = Promise.all([this.moderateStream(t, 'screen', true), this.moderateStream(t, 'screen-audio', true)]);
    t.client?.send('screen-share-stopped-by-host', { byId: by.id, reason });
    this.emit('media.screen_share_stopped_by_host', { participantId: by.id, targetParticipantId: t.id, data: { reason } });
    this.broadcast('participant-updated', t.info());
    this.syncOthers(t);
    await muting;
  }

  private isSharing(p: Participant): boolean {
    return p.screenSharing || (!p.moderated.screen && p.streams.some((s) => s.source === 'screen'));
  }

  /** Lower every raised hand, in one 'participants-changed'. */
  lowerAllHands(by: Participant): void {
    const raised = [...this.participants.values()].filter((p) => p.handRaised);
    if (!raised.length) return;
    for (const p of raised) p.handRaised = false;
    this.broadcast('participants-changed', { participantIds: raised.map((p) => p.id), changes: { handRaised: false }, byId: by.id });
    this.emit('meeting.hands_lowered', { participantId: by.id, data: { count: raised.length } });
  }

  /**
   * Turn off someone's camera. Flags first, then the media server: a 'set-media-state' that lands while
   * this waits isn't overwritten. The person can turn it back on (soft off).
   */
  async stopVideo(by: Participant, targetId: string): Promise<void> {
    const t = this.target(targetId);
    if (t.role === 'host' && by.role !== 'host') throw new RequestError(E.COHOST_CANNOT_STOP_HOST_VIDEO);
    t.moderated.video = true;
    t.cameraOff = true;
    const muting = this.moderateStream(t, 'camera', true);
    t.client?.send('video-stopped-by-host', { byId: by.id });
    this.emit('media.video_stopped_by_host', { participantId: by.id, targetParticipantId: t.id });
    this.broadcast('participant-updated', t.info());
    await muting;
  }

  lowerHand(_by: Participant, targetId: string): void {
    this.setHand(this.target(targetId), false);
  }

  /**
   * Remove someone. With `block` (the default), a signed-in user is also kept out of this session: every
   * other seat of theirs goes too (another device, a seat kept after a drop, the waiting room). Guests
   * have no stable id and the meeting's organizer is never locked out, so for them `blocked` is false.
   */
  async removeByHost(by: Participant, targetId: string, block = true): Promise<{ blocked: boolean }> {
    const t = this.target(targetId);
    if (t === by) throw new RequestError(E.CANNOT_REMOVE_SELF);
    if (t.role === 'host' && by.role !== 'host') throw new RequestError(E.COHOST_CANNOT_REMOVE_HOST);
    const userId = t.identity.userId;
    const blocked = block && !!userId && t.identity.ticketRole !== 'host';
    if (blocked && userId) {
      this.blocklist.add(t, by.id);
      this.notifyBlocked();
      await this.removeOtherSeats(by, t, userId);
    }
    await this.kickOut(by, t, blocked);
    return { blocked };
  }

  /** Let a blocked person join again. Nothing happens if they aren't blocked. */
  unblock(by: Participant, participantId: string): void {
    if (!this.blocklist.remove(participantId)) return;
    this.emit('participant.unblocked', { participantId: by.id, targetParticipantId: participantId });
    this.notifyBlocked();
  }

  private async kickOut(by: Participant, t: Participant, blocked: boolean): Promise<void> {
    if (t.media) {
      await this.control({ request: 'kick', id: t.media.feedId }).catch((err) => this.log.warn({ err: (err as Error).message }, 'kick failed'));
    }
    const client = t.client;
    this.emit('participant.removed', { participantId: by.id, targetParticipantId: t.id, data: { blocked } });
    client?.send('removed', { byId: by.id, blocked });
    await this.removeParticipant(t, 'removed');
    setTimeout(() => client?.close(4001, 'removed from meeting'), 200);
  }

  /** A blocked user's other seats: another device in the meeting, a seat kept after a drop, the waiting room. */
  private async removeOtherSeats(by: Participant, t: Participant, userId: string): Promise<void> {
    for (const other of [...this.participants.values()]) {
      if (other !== t && other.identity.userId === userId) await this.kickOut(by, other, true);
    }
    for (const [token, seat] of [...this.resumable]) {
      if (seat.participant.identity.userId !== userId) continue;
      clearTimeout(seat.timer);
      this.resumable.delete(token);
    }
    let waitingChanged = false;
    for (const [id, entry] of [...this.waiting]) {
      if (entry.participant.identity.userId !== userId) continue;
      this.waiting.delete(id);
      entry.client.send('denied', {});
      entry.client.clearWaiting();
      waitingChanged = true;
    }
    if (waitingChanged) this.notifyWaitingRoom();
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
    if (!entry) throw new RequestError(E.WAITING_PERSON_GONE);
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
    if (!entry) throw new RequestError(E.WAITING_PERSON_GONE);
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
    if (by.role !== 'host') throw new RequestError(E.HOST_ONLY_ROLES);
    const t = this.target(targetId);
    if (t === by) throw new RequestError(E.CANNOT_CHANGE_OWN_ROLE);
    if (role === 'host') {
      t.role = 'host';
      by.role = 'cohost';
      this.broadcast('participant-updated', by.info());
      this.emit('participant.role_changed', { participantId: by.id, data: { role: 'cohost', by: by.id } });
    } else {
      t.role = role;
    }
    this.liftChatBlockOnPromotion(t);
    this.emit('participant.role_changed', { participantId: t.id, data: { role: t.role, by: by.id } });
    // No longer a host or co-host under hard mute: muted like everyone else.
    if (this.enforceHardMute(t)) t.client?.send('muted-by-host', { byId: by.id });
    this.broadcast('participant-updated', t.info());
    if (isModerator(t.role)) this.sendModeratorLists(t);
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
        throw new RequestError(E.MEDIA_ROOM_CREATE_FAILED, { cause: err.message });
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
    await this.control({ request: 'moderate', id: p.media.feedId, mid, mute }).catch((err) => {
      // The one way a hard mute or a stopped share can leak: counted, so it shows up.
      metrics.moderateFailures.inc({ source });
      this.log.warn({ participant: p.id, source, mute, err: (err as Error).message }, 'moderate failed');
    });
  }

  /**
   * Under hard mute, someone who may not unmute is muted, and their mic moderated at the media server
   * (again when `force`: a new mic m-line). True when anything changed.
   */
  private enforceHardMute(p: Participant, force = false): boolean {
    if (mayUnmute(p, this.features)) return false;
    let changed = !p.micMuted;
    p.micMuted = true;
    if (p.streamMid('microphone') && (force || !p.moderated.audio)) {
      changed ||= !p.moderated.audio;
      p.moderated.audio = true;
      void this.moderateStream(p, 'microphone', true);
    }
    return changed;
  }

  /**
   * Mutes t: flags first, synchronously, then the media server. The caller tells everyone (one update, or
   * one 'participants-changed' for many). True when anything changed.
   */
  private async muteOne(by: Participant, t: Participant): Promise<boolean> {
    if (t.moderated.audio && t.micMuted) return false;
    t.moderated.audio = true;
    t.micMuted = true;
    t.client?.send('muted-by-host', { byId: by.id });
    this.emit('media.muted_by_host', { participantId: by.id, targetParticipantId: t.id });
    await this.moderateStream(t, 'microphone', true);
    return true;
  }

  private target(id: string): Participant {
    const p = this.participants.get(id);
    if (!p) throw new RequestError(E.PARTICIPANT_NOT_FOUND);
    return p;
  }

  private requireMedia(p: Participant) {
    if (!p.media) throw new RequestError(E.MEDIA_NOT_CONNECTED);
    return p.media;
  }

  private assertCanShare(p: Participant): void {
    if (!mayShareScreen(p.role, this.features)) {
      throw new RequestError(E.SCREEN_SHARE_HOSTS_ONLY);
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
    this.liftChatBlockOnPromotion(next);
    this.log.info({ participant: next.id }, 'promoted to host');
    this.emit('participant.role_changed', { participantId: next.id, data: { role: 'host', reason: 'host_left' } });
    this.broadcast('participant-updated', next.info());
    this.sendModeratorLists(next);
  }

  /** A new host or co-host learns the waiting room and who is blocked. */
  private sendModeratorLists(p: Participant): void {
    p.client?.send('waiting-room-updated', { waiting: this.waitingList() });
    p.client?.send('blocked-updated', { blocked: this.blocklist.list() });
  }

  private notifyBlocked(): void {
    const blocked: BlockedParticipant[] = this.blocklist.list();
    for (const m of this.moderators()) m.client?.send('blocked-updated', { blocked });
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

  /** Serialized once, the same text for everyone (this runs for every speaking change). */
  private broadcast<E extends EventName>(event: E, data: Events[E], except?: Participant): void {
    let text: string | null = null;
    for (const p of this.participants.values()) {
      if (p === except || !p.client) continue;
      text ??= JSON.stringify({ type: 'event', event, data } satisfies EventMessage<E>);
      p.client.sendRaw(text);
    }
  }
}
