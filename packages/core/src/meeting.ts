import { Emitter } from './emitter.js';
import * as E from './error-ids.js';
import { DMeetError, fail, type DMeetErrorCode } from './errors.js';
import type { Logger } from './logger.js';
import { captureCamera, captureMicrophone, captureScreen, captureUserMedia, type AudioOptions, type ScreenShareOptions, type VideoOptions } from './media/capture.js';
import { deviceOfErrorId } from './media/media-errors.js';
import { Publisher } from './media/publisher.js';
import { Subscriber, type RemoteTrack } from './media/subscriber.js';
import { Telemetry, type TelemetryOptions } from './media/telemetry.js';
import { lowerQuality, NetworkQualityCap } from './media/quality.js';
import { CameraEffects, NO_EFFECT, validateVideoEffect, type VideoEffect, type VideoEffectsEngine } from './media/video-effects.js';
import { Participant } from './participant.js';
import {
  canModerate,
  mayChat,
  mayReact,
  mayShareScreen,
  mayUnmute,
  resolveFeatures,
  type BlockedParticipant,
  type ChatMessage,
  type EventMessage,
  type Events,
  type IceServer,
  type JoinedResult,
  type MeetingFeatures,
  type MeetingInfo,
  type Method,
  type ParticipantInfo,
  type RequestParams,
  type RequestResult,
  type Role,
  type ScreenShareStopReason,
  type ServerCapability,
  type TrackSource,
  type VideoQuality,
  type WaitingParticipant,
} from './protocol.js';
import { SignalingClient } from './signaling.js';
import type { WebRTCImplementation } from './webrtc.js';

export type MeetingState =
  /** Created, join() not called yet. */
  | 'idle'
  /** join() in progress: getting media, connecting. */
  | 'connecting'
  /** In the waiting room until a host admits us. */
  | 'waiting'
  | 'joined'
  /** Connection dropped; trying to get back in automatically. */
  | 'reconnecting'
  /** Final: the meeting is over for us. See the 'ended' event for why. */
  | 'ended';

export type EndReason = 'left' | 'ended-by-host' | 'removed' | 'denied' | 'connection-lost' | 'join-failed';

export interface JoinOptions {
  displayName: string;
  /** Capture the microphone. Pass options to pick a device. Default true. */
  audio?: boolean | AudioOptions;
  /** Capture the camera. Pass options to pick a device or front/back camera. Default true. */
  video?: boolean | VideoOptions;
  /** Join with the microphone muted (it is still captured, so unmuting is instant). */
  micMuted?: boolean;
  /** Join with the camera off (the camera is not opened until turned on). */
  cameraOff?: boolean;
  /**
   * Join ticket from the DMeet API (POST /api/v1/meetings/by-code/:code/join-ticket).
   * Needed for company meetings that require sign-in, company membership or a passcode.
   */
  token?: string;
  /**
   * A background effect for the camera, applied before anything is sent (needs `videoEffects` in
   * `new DMeet()`). If it can't start, you join with the camera off and get 'videoEffectError'.
   */
  videoEffect?: VideoEffect;
}

export interface MeetingEvents {
  stateChanged: { state: MeetingState; previous: MeetingState };
  /** Final event: the meeting is over for us. */
  ended: { reason: EndReason; error?: DMeetError };

  participantJoined: Participant;
  participantLeft: { participant: Participant; reason: 'left' | 'removed' | 'disconnected' };
  /** Any participant (including you) changed: state, role, tracks or speaking. */
  participantUpdated: Participant;
  /** The most recent person to speak; null when they leave. */
  activeSpeakerChanged: Participant | null;

  meetingUpdated: MeetingInfo;
  /**
   * Who is spotlighted for everyone changed (a host or co-host set or removed it, or the person left for
   * good). `participants` are the ones in the meeting right now; `participantIds` can also name someone
   * who is reconnecting. Also fires after a reconnect when it changed meanwhile.
   */
  spotlightChanged: { participantIds: string[]; participants: Participant[] };
  /**
   * What participants may do changed (a host turned chat, reactions, screen sharing or self-unmute on or
   * off). Also fires after a reconnect when it changed meanwhile.
   */
  featuresChanged: { features: Required<MeetingFeatures>; previous: Required<MeetingFeatures> };
  chatMessage: ChatMessage;
  reaction: { participantId: string; participant: Participant | null; emoji: string };

  /** A host muted you. Your microphone is already muted when this fires. */
  mutedByHost: { by: Participant | null };
  /** A host turned off your camera. It is already off when this fires. */
  videoStoppedByHost: { by: Participant | null };
  /** A host asked you to unmute. Call setMicEnabled(true) if the user agrees (it works even while self-unmute is off). */
  unmuteRequested: { by: Participant | null };
  /**
   * A host or co-host asks you to turn your camera on. The SDK doesn't touch the camera: ask the user,
   * and call setCameraEnabled(true) only if they agree. Never turn it on automatically.
   */
  videoRequested: { by: Participant | null };
  /**
   * A host or co-host turned your chat off (`blocked: true`; you can still read) or back on. Also fires
   * after a reconnect when it changed meanwhile; `by` is null then.
   */
  chatBlockChanged: { blocked: boolean; by: Participant | null };
  /**
   * A host stopped your screen share (`reason: 'host'`), or sharing became hosts-only (`'hosts-only'`).
   * The SDK has already stopped sending your screen when this fires.
   */
  screenShareStoppedByHost: { by: Participant | null; reason: ScreenShareStopReason };

  /** Hosts and co-hosts: the waiting room list changed. */
  waitingRoomUpdated: WaitingParticipant[];
  /** Hosts and co-hosts: the list of people removed and blocked from rejoining changed. */
  blockedParticipantsUpdated: BlockedParticipant[];

  /** A device couldn't be used (permission denied, not found…). The meeting goes on without it. */
  mediaError: DMeetError;
  /** The background effect changed: by `setVideoEffect()`, or reset to none after a failure. */
  videoEffectChanged: { effect: VideoEffect; previous: VideoEffect };
  /**
   * A background effect failed to start or stopped while running (304xx). The SDK has already turned the
   * camera off, so the background was never sent, and reset the effect to none.
   */
  videoEffectError: DMeetError;
}

/** @internal */
export interface MeetingContext {
  serverUrl: string;
  impl: () => WebRTCImplementation;
  iceServers: IceServer[] | undefined;
  requestTimeoutMs: number;
  reconnect: boolean;
  telemetry: TelemetryOptions | false;
  log: Logger;
  /** Send the camera in three sizes (DMeetOptions.simulcast). */
  simulcast: boolean;
  /** Loads the background effects engine (DMeetOptions.videoEffects); null when none was passed. */
  videoEffects?: (() => Promise<VideoEffectsEngine>) | null;
}

const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 8000];
/** Join answers that won't change on a retry: the reconnect loop stops on these. */
const STOP_RECONNECT: readonly DMeetErrorCode[] = ['meeting-ended', 'meeting-not-found', 'ticket-invalid', 'denied', 'meeting-locked'];

/**
 * One meeting. Create it with `dmeet.meeting(id)`, add listeners, then call `join()`.
 */
export class Meeting extends Emitter<MeetingEvents> {
  readonly id: string;
  state: MeetingState = 'idle';
  /** Meeting settings (title, locked, waiting room). null until joined. */
  info: MeetingInfo | null = null;
  /** You. null until joined. */
  local: Participant | null = null;
  /** Chat history visible to you, oldest first. */
  messages: ChatMessage[] = [];
  /** Hosts and co-hosts: people waiting to be admitted. */
  waitingRoom: WaitingParticipant[] = [];
  /** The most recent person to speak. Stays on them while everyone is silent; null when they leave. */
  activeSpeaker: Participant | null = null;
  private blocked: BlockedParticipant[] = [];
  /** Host actions the connected server understands (from the last join). */
  private serverCapabilities: ServerCapability[] = [];

  private readonly remotes = new Map<string, Participant>();
  private signaling: SignalingClient | null = null;
  private publisher: Publisher | null = null;
  private subscriber: Subscriber | null = null;
  private remoteTracks: RemoteTrack[] = [];

  private joinOptions: JoinOptions | null = null;
  private audioOptions: AudioOptions = {};
  private videoOptions: VideoOptions = {};
  private micTrack: MediaStreamTrack | null = null;
  private cameraTrack: MediaStreamTrack | null = null;
  private screenTracks: { video: MediaStreamTrack; audio: MediaStreamTrack | null } | null = null;
  private micMuted = false;
  private cameraOff = false;
  /** The camera's background effect and its processor. */
  private readonly effects: CameraEffects;
  /** The camera track the publisher sends now (raw or processed), so an unchanged one isn't swapped again. */
  private sentCamera: MediaStreamTrack | null = null;
  /** The newest setVideoEffect call: older ones still queued give way to it. */
  private effectRequest = 0;

  private resumeToken: string | null = null;
  /** Camera quality the app asked for, per participant (setVideoQuality). */
  private videoWishes = new Map<string, VideoQuality>();
  /** What was last sent to the server, per participant. */
  private videoSent = new Map<string, VideoQuality>();
  /** Camera quality for everyone without a wish (setVideoQuality('*')); null until the app sets one. */
  private defaultWish: VideoQuality | null = null;
  private networkCap = new NetworkQualityCap();
  private qualityTimer: ReturnType<typeof setInterval> | null = null;
  /** ICE restarts: a timer per connection while its path looks broken, and attempts since it last worked. */
  private iceTimers: Partial<Record<'publisher' | 'subscriber', ReturnType<typeof setTimeout>>> = {};
  private iceAttempts = { publisher: 0, subscriber: 0 };
  /** Publisher and subscriber send through this, so they keep working across a reconnect (new socket). */
  private readonly link = { request: <M extends Method>(method: M, params: RequestParams<M>) => this.request(method, params) };
  private lastVideoPackets = { received: 0, lost: 0 };
  private iceServers: IceServer[] = [];
  private admission: { resolve: (r: JoinedResult) => void; reject: (e: DMeetError) => void } | null = null;
  private telemetry: Telemetry | null = null;
  /** Why we're waiting: 'lobby' (a host must admit us) or 'host-not-here' (we get in when a host joins). */
  waitingReason: 'lobby' | 'host-not-here' | null = null;

  /** @internal Use `dmeet.meeting(id)`. */
  constructor(
    id: string,
    private readonly ctx: MeetingContext,
  ) {
    super();
    this.id = id;
    this.effects = new CameraEffects(ctx.videoEffects ?? null, ctx.log, (err) => this.onEffectStopped(err));
  }

  // ================================================================ getters

  /** Everyone else in the meeting, in join order. */
  get participants(): Participant[] {
    return [...this.remotes.values()];
  }

  /** You first, then everyone else. */
  get allParticipants(): Participant[] {
    return this.local ? [this.local, ...this.remotes.values()] : this.participants;
  }

  getParticipant(id: string): Participant | null {
    if (this.local?.id === id) return this.local;
    return this.remotes.get(id) ?? null;
  }

  get isJoined(): boolean {
    return this.state === 'joined';
  }

  /** True when you are host or co-host. */
  get canModerate(): boolean {
    return this.local !== null && canModerate(this.local.role);
  }

  get isMicEnabled(): boolean {
    return this.micTrack !== null && !this.micMuted;
  }

  get isCameraEnabled(): boolean {
    return this.cameraTrack !== null && !this.cameraOff;
  }

  get isScreenSharing(): boolean {
    return this.screenTracks !== null;
  }

  /** The camera's background effect. `{ type: 'none' }` by default. */
  get videoEffect(): VideoEffect {
    return this.effects.effect;
  }

  /** False when the meeting lets only hosts and co-hosts share their screen and you aren't one. */
  get canShareScreen(): boolean {
    return this.local === null ? this.info?.features?.screenShare !== 'hosts' : mayShareScreen(this.local.role, this.info?.features);
  }

  /**
   * What participants may do right now, with defaults (everything on) for older servers. Hosts and
   * co-hosts change it with `setFeatures()`; see the 'featuresChanged' event.
   */
  get features(): Required<MeetingFeatures> {
    return resolveFeatures(this.info?.features);
  }

  /** False while a host has turned off self-unmute and you are a participant they haven't asked to speak. */
  get canUnmute(): boolean {
    return this.local === null || mayUnmute(this.local.role, this.info?.features, this.local.unmuteAllowed);
  }

  /**
   * False when a host turned chat off for the meeting, or for you (`local.chatBlocked`), and you aren't a
   * host or co-host. You can still read messages.
   */
  get canChat(): boolean {
    return this.local === null || mayChat(this.local.role, this.info?.features, this.local.chatBlocked);
  }

  /** Host actions the connected server understands. Empty before joining and on older servers. */
  get capabilities(): readonly ServerCapability[] {
    return this.serverCapabilities;
  }

  /**
   * Whether the connected server understands a host action ('request-video', 'chat-block'). Checked
   * again on every (re)join, as a reconnect can reach a different server version. Hide the action when false.
   */
  supports(capability: ServerCapability): boolean {
    return this.serverCapabilities.includes(capability);
  }

  /** False when a host turned reactions off and you aren't a host or co-host. */
  get canReact(): boolean {
    return this.local === null || mayReact(this.local.role, this.info?.features);
  }

  /** Hosts and co-hosts: people removed and blocked from rejoining this session, oldest first. Empty for others. */
  get blockedParticipants(): readonly BlockedParticipant[] {
    return this.blocked;
  }

  /**
   * Who a host or co-host spotlighted for everyone, oldest first: the raw ids, which can include someone
   * who is reconnecting. Empty when nobody is (and on servers without spotlight).
   */
  get spotlightIds(): readonly string[] {
    return this.info?.spotlight ?? [];
  }

  /** The spotlighted people who are in the meeting right now (you or others), in order. */
  get spotlight(): readonly Participant[] {
    return this.spotlightIds.map((id) => this.getParticipant(id)).filter((p): p is Participant => p !== null);
  }

  // ================================================================ join / leave

  /**
   * Join the meeting. Resolves once you are in (after the waiting room, if any).
   * Camera or microphone problems don't fail the join: they fire 'mediaError'.
   */
  async join(options: JoinOptions): Promise<void> {
    if (this.state !== 'idle') {
      throw fail(E.JOIN_ALREADY_CALLED, { params: { state: this.state } });
    }
    if (!options.displayName?.trim()) throw fail(E.DISPLAY_NAME_REQUIRED);
    if (options.videoEffect !== undefined) this.changeEffect(this.checkEffect(options.videoEffect));
    this.joinOptions = options;
    this.audioOptions = typeof options.audio === 'object' ? options.audio : {};
    this.videoOptions = typeof options.video === 'object' ? options.video : {};
    this.micMuted = options.micMuted ?? false;
    this.cameraOff = options.cameraOff ?? false;
    this.setState('connecting');
    if (this.ctx.telemetry) {
      this.telemetry = new Telemetry(
        {
          publisher: () => this.publisher?.connection ?? null,
          subscriber: () => this.subscriber?.connection ?? null,
          publishedSource: (mid) => this.publisher?.sourceOf(mid),
          subscribedStream: (mid) => this.subscriber?.streamOf(mid),
          send: (report) => this.request('telemetry', report),
          log: this.ctx.log,
        },
        this.ctx.telemetry,
      );
    }

    try {
      const impl = this.ctx.impl();
      const wantAudio = options.audio !== false;
      const wantVideo = options.video !== false && !this.cameraOff;
      const captured = await captureUserMedia(impl, wantAudio ? this.audioOptions : null, wantVideo ? this.videoOptions : null);
      this.micTrack = captured.audio;
      this.cameraTrack = captured.video;
      if (this.micTrack) this.micTrack.enabled = !this.micMuted;
      if (options.video === false) this.cameraOff = true;
      for (const err of captured.errors) {
        this.reportMediaError(err);
        this.emit('mediaError', err);
      }
      // The effect runs before anything is sent; if it can't, the camera stays off.
      if (this.cameraTrack && this.effects.active) await this.effects.run(() => this.attachEffect(this.cameraTrack!).catch(() => undefined));

      await this.connectSignaling();
      const result = await this.request('join', this.joinParams());
      const joined = result.status === 'joined' ? result : await this.waitForAdmission(result.reason ?? 'lobby');
      await this.onJoined(joined);
    } catch (err) {
      const error = err instanceof DMeetError ? err : fail(E.SDK_UNEXPECTED, { cause: err });
      this.finish(error.code === 'denied' ? 'denied' : 'join-failed', error);
      throw error;
    }
  }

  /** Leave the meeting. Others see you leave right away. */
  async leave(): Promise<void> {
    if (this.state === 'ended' || this.state === 'idle') return;
    if (this.signaling?.isOpen) {
      if (this.state === 'joined') await Promise.race([this.telemetry?.flush(), sleep(500)]);
      await Promise.race([this.request('leave', {}).catch(() => undefined), sleep(1500)]);
    }
    this.finish('left');
  }

  // ================================================================ your media

  /**
   * Mute/unmute your microphone. Unmuting asks for permission if it was never granted. While a host has
   * turned off self-unmute (`canUnmute` false), unmuting asks the server first and rejects with
   * `forbidden` (21103) without sending any audio.
   */
  async setMicEnabled(enabled: boolean): Promise<void> {
    this.assertJoined();
    // Hard mute: the server decides before anything changes here, so no audio leaves the device on a refusal.
    const askFirst = enabled && !this.canUnmute;
    if (askFirst) await this.request('set-media-state', { micMuted: false });
    if (enabled && !this.micTrack) {
      this.micTrack = await captureMicrophone(this.ctx.impl(), this.audioOptions);
      await this.publisher!.replaceTrack('microphone', this.micTrack);
    }
    if (this.micTrack) this.micTrack.enabled = enabled;
    this.micMuted = !enabled;
    this.local!._setLocalState({ micMuted: !enabled });
    this.emit('participantUpdated', this.local!);
    if (!askFirst) await this.request('set-media-state', { micMuted: !enabled });
  }

  /** Turn your camera on/off. Off releases the camera (its light turns off). */
  async setCameraEnabled(enabled: boolean): Promise<void> {
    this.assertJoined();
    await this.effects.run(async () => {
      if (enabled) {
        if (!this.cameraTrack || this.cameraTrack.readyState === 'ended') {
          this.cameraTrack = await captureCamera(this.ctx.impl(), this.videoOptions);
        }
        // With an effect, the processor gets the camera first; only its output is ever sent.
        if (this.effects.active) await this.attachEffect(this.cameraTrack);
        this.cameraOff = false;
      } else {
        this.cameraOff = true;
        await this.sendCamera(null);
        this.cameraTrack?.stop();
        this.cameraTrack = null;
        this.effects.detach();
      }
      await this.sendCamera(this.outgoingCamera());
      this.local!._setTrack('camera', this.outgoingCamera());
      this.local!._setLocalState({ cameraOff: !enabled });
      this.emit('participantUpdated', this.local!);
      await this.request('set-media-state', { cameraOff: !enabled });
    });
  }

  /**
   * Blur or replace your camera's background, or `{ type: 'none' }` to turn it off. Needs `videoEffects`
   * in `new DMeet()`. Works before joining too: the effect is kept and applied when the camera starts.
   * The raw camera is never sent while an effect is on: if the effect can't start, the camera is turned
   * off, the effect goes back to none, 'videoEffectError' fires and this rejects (304xx). Quick calls in a
   * row are coalesced: the last one wins.
   */
  async setVideoEffect(effect: VideoEffect): Promise<void> {
    if (this.state === 'ended') throw fail(E.NOT_IN_MEETING_STATE, { params: { state: this.state } });
    const next = this.checkEffect(effect);
    const request = ++this.effectRequest;
    await this.effects.run(async () => {
      if (request !== this.effectRequest || this.currentState() === 'ended') return; // a newer call replaces this one
      await this.applyEffect(next);
    });
  }

  /** Share your screen (browser: shows the picker). Stops by itself if the user ends it from the browser UI. */
  async startScreenShare(options: ScreenShareOptions = {}): Promise<void> {
    this.assertJoined();
    if (this.screenTracks) return;
    // Refuse before the screen picker opens; the server checks again.
    if (!this.canShareScreen) throw fail(E.SCREEN_SHARE_HOSTS_ONLY);
    const tracks = await captureScreen(this.ctx.impl(), options);
    this.screenTracks = tracks;
    tracks.video.addEventListener('ended', () => void this.stopScreenShare().catch(() => undefined));
    try {
      await this.publisher!.startScreen(tracks.video, tracks.audio);
    } catch (err) {
      this.stopScreenTracks();
      throw err;
    }
    this.local!._setTrack('screen', tracks.video);
    this.local!._setLocalState({ screenSharing: true });
    this.emit('participantUpdated', this.local!);
    await this.request('set-media-state', { screenSharing: true });
  }

  async stopScreenShare(): Promise<void> {
    if (!this.screenTracks) return;
    this.stopScreenTracks();
    this.local?._setTrack('screen', null);
    this.local?._setLocalState({ screenSharing: false });
    if (this.local) this.emit('participantUpdated', this.local);
    if (this.state !== 'joined') return;
    await this.publisher!.stopScreen();
    await this.request('set-media-state', { screenSharing: false });
  }

  /** Use another microphone (deviceId from `dmeet.devices.list()`). */
  async switchMicrophone(deviceId: string): Promise<void> {
    this.assertJoined();
    this.audioOptions = { ...this.audioOptions, deviceId };
    if (!this.micTrack) return;
    const next = await captureMicrophone(this.ctx.impl(), this.audioOptions);
    next.enabled = !this.micMuted;
    await this.publisher!.replaceTrack('microphone', next);
    this.micTrack.stop();
    this.micTrack = next;
  }

  /** Use another camera (deviceId from `dmeet.devices.list()`). */
  async switchCamera(deviceId: string): Promise<void> {
    this.assertJoined();
    this.videoOptions = { ...this.videoOptions, deviceId, facingMode: undefined };
    if (this.cameraTrack) await this.restartCamera();
  }

  /** Mobile: switch between the front and back camera. */
  async flipCamera(): Promise<void> {
    this.assertJoined();
    const current = this.videoOptions.facingMode ?? 'user';
    this.videoOptions = { ...this.videoOptions, deviceId: undefined, facingMode: current === 'user' ? 'environment' : 'user' };
    if (this.cameraTrack) await this.restartCamera();
  }

  // ================================================================ interaction

  async raiseHand(): Promise<void> {
    await this.setHand(true);
  }

  async lowerHand(): Promise<void> {
    await this.setHand(false);
  }

  /** You send your camera in three sizes (the `simulcast` option of `new DMeet()`). */
  get isSimulcast(): boolean {
    return this.ctx.simulcast;
  }

  /**
   * The camera quality you want to receive from one participant, e.g. 'low' for a small tile and
   * 'high' for the big one. Has an effect for people whose app sends simulcast; for others it is
   * kept and does nothing. The SDK also lowers quality by itself when your network loses packets,
   * and raises it again when it recovers: you get the smaller of the two.
   *
   * `participantId '*'` sets the default for everyone you haven't asked about by id, in one request:
   * for example 'low', so cameras you show no tile for arrive small. Kept across reconnects.
   */
  async setVideoQuality(participantId: string, quality: VideoQuality): Promise<void> {
    this.assertJoined();
    if (quality !== 'low' && quality !== 'medium' && quality !== 'high') throw fail(E.UNKNOWN_VIDEO_QUALITY, { cause: quality });
    if (participantId === '*') {
      const previous = this.defaultWish;
      this.defaultWish = quality;
      try {
        await this.sendVideoQuality('*');
      } catch (err) {
        this.defaultWish = previous; // e.g. a server without '*': keep asking per person
        throw err;
      }
      return;
    }
    if (!this.remotes.has(participantId)) throw fail(E.PARTICIPANT_NOT_FOUND);
    this.videoWishes.set(participantId, quality);
    await this.sendVideoQuality(participantId);
  }

  /** Send an emoji reaction to everyone (e.g. "👍", "❤️", "😂"). */
  async sendReaction(emoji: string): Promise<void> {
    this.assertJoined();
    if (!this.canReact) throw fail(E.REACTIONS_OFF); // the server checks again
    await this.request('send-reaction', { emoji });
    this.emit('reaction', { participantId: this.local!.id, participant: this.local, emoji });
  }

  /** Send a chat message to everyone, or privately with `toId`. */
  async sendMessage(text: string, options: { toId?: string } = {}): Promise<ChatMessage> {
    this.assertJoined();
    if (!this.canChat) throw fail(this.local?.chatBlocked ? E.CHAT_BLOCKED : E.CHAT_OFF); // the server checks again
    const { message } = await this.request('send-chat', { text, toId: options.toId ?? null });
    this.messages.push(message);
    this.emit('chatMessage', message);
    return message;
  }

  // ================================================================ host & co-host controls

  /** Mute someone. They can unmute themselves later, unless self-unmute is off. */
  async muteParticipant(participantId: string): Promise<void> {
    await this.moderate('mute-participant', { participantId });
  }

  /**
   * Mute everyone except you. `allowSelfUnmute: false` also stops participants unmuting themselves
   * (hard mute) until a host turns it back on with `setFeatures({ selfUnmute: true })` or asks one person
   * to unmute. Left out, self-unmute stays as it is. Hosts and co-hosts can always unmute.
   */
  async muteAll(options: { allowSelfUnmute?: boolean } = {}): Promise<void> {
    await this.moderate('mute-all', options.allowSelfUnmute === undefined ? {} : { selfUnmute: options.allowSelfUnmute });
  }

  /**
   * Ask someone to unmute. Browsers don't allow forcing a microphone on, and hosts never unmute anyone.
   * While self-unmute is off, this also lets that person unmute (`participant.unmuteAllowed`).
   */
  async requestUnmute(participantId: string): Promise<void> {
    await this.moderate('request-unmute', { participantId });
  }

  /** Stop someone's screen share. They can share again unless sharing is hosts-only. Co-hosts can't stop the host's. */
  async stopParticipantScreenShare(participantId: string): Promise<void> {
    await this.moderate('stop-screen-share', { participantId });
  }

  /** Lower every raised hand at once. */
  async lowerAllHands(): Promise<void> {
    await this.moderate('lower-all-hands', {});
  }

  /**
   * Change what participants may do, during this call only: `chat`, `reactions`, `screenShare`
   * ('everyone' | 'hosts': switching to 'hosts' stops participants' shares) and `selfUnmute`. Fields
   * left out keep their values. Hosts and co-hosts are never limited.
   */
  async setFeatures(patch: Partial<MeetingFeatures>): Promise<void> {
    const keys = Object.keys(patch) as (keyof MeetingFeatures)[];
    const bad = keys.find((k) => !isFeatureValue(k, patch[k]));
    if (bad !== undefined || !keys.length) throw fail(E.WS_INVALID_PARAMS, { params: { field: bad ?? 'features' } });
    await this.moderate('set-features', patch);
  }

  /** Turn off someone's camera. They can turn it back on. Co-hosts can't turn off the host's (21303). */
  async stopParticipantVideo(participantId: string): Promise<void> {
    await this.moderate('stop-video', { participantId });
  }

  /**
   * Ask someone to turn their camera on; they choose ('videoRequested' on their side). Nobody can turn
   * on someone else's camera. Resolves even when no prompt was shown: their camera is already on, or
   * someone asked them in the last 10 seconds. Check `supports('request-video')` first.
   */
  async requestVideo(participantId: string): Promise<void> {
    await this.moderate('request-video', { participantId });
  }

  /**
   * Turn chat off (`blocked: true`) or back on for one participant. They can still read messages, and
   * a signed-in person stays blocked if they leave and rejoin this session. Hosts and co-hosts can always
   * chat (21105). Check `supports('chat-block')` first.
   */
  async setParticipantChatBlocked(participantId: string, blocked: boolean): Promise<void> {
    await this.moderate('set-chat-blocked', { participantId, blocked });
  }

  async lowerParticipantHand(participantId: string): Promise<void> {
    await this.moderate('lower-hand', { participantId });
  }

  /**
   * Remove someone from the meeting. By default (`block: true`) a signed-in person also can't rejoin this
   * session; `blocked` says whether that happened. Guests (no account) and the meeting's organizer can't
   * be blocked: lock the meeting to keep a guest out.
   */
  async removeParticipant(participantId: string, options: { block?: boolean } = {}): Promise<{ blocked: boolean }> {
    const result = await this.moderate('remove-participant', { participantId, ...(options.block === undefined ? {} : { block: options.block }) });
    return { blocked: (result as { blocked?: boolean } | undefined)?.blocked === true }; // older servers answer {}
  }

  /** Let someone you removed and blocked join again (an id from `blockedParticipants`). */
  async unblockParticipant(participantId: string): Promise<void> {
    await this.moderate('unblock-participant', { participantId });
  }

  /** Lock: nobody new can join. */
  async lock(): Promise<void> {
    await this.moderate('set-locked', { locked: true });
  }

  async unlock(): Promise<void> {
    await this.moderate('set-locked', { locked: false });
  }

  /**
   * Spotlight someone for everyone: every app shows them on the main tile (yourself included). One at a
   * time today: a new spotlight replaces the current one. See `spotlight` and the 'spotlightChanged' event.
   */
  async spotlightParticipant(participantId: string): Promise<void> {
    await this.moderate('set-spotlight', { participantId, on: true });
  }

  /** Remove someone's spotlight. Nothing happens if they aren't spotlighted. */
  async removeSpotlight(participantId: string): Promise<void> {
    await this.moderate('set-spotlight', { participantId, on: false });
  }

  /** Remove every spotlight. */
  async clearSpotlight(): Promise<void> {
    await this.moderate('clear-spotlight', {});
  }

  /** Waiting room on: new people wait until a host admits them. */
  async setWaitingRoomEnabled(enabled: boolean): Promise<void> {
    await this.moderate('set-waiting-room', { enabled });
  }

  async admit(participantId: string): Promise<void> {
    await this.moderate('admit', { participantId });
  }

  async deny(participantId: string): Promise<void> {
    await this.moderate('deny', { participantId });
  }

  async admitAll(): Promise<void> {
    await this.moderate('admit-all', {});
  }

  /** Host only. Make someone co-host or participant, or hand over host (you become co-host). */
  async setRole(participantId: string, role: Role): Promise<void> {
    this.assertJoined();
    if (this.local!.role !== 'host') throw fail(E.HOST_ONLY_ROLES);
    await this.request('set-role', { participantId, role });
  }

  /** Host only. End the meeting for everyone. */
  async endForAll(): Promise<void> {
    this.assertJoined();
    if (this.local!.role !== 'host') throw fail(E.HOST_ONLY_END);
    await this.request('end-meeting', {});
    this.finish('ended-by-host');
  }

  // ================================================================ internals: connection

  private async connectSignaling(): Promise<void> {
    const impl = this.ctx.impl();
    const signaling = new SignalingClient(this.ctx.serverUrl, impl.WebSocket, this.ctx.requestTimeoutMs, this.ctx.log);
    signaling.on('event', (msg) => this.onEvent(msg));
    signaling.on('close', ({ intentional }) => {
      if (intentional || this.signaling !== signaling) return;
      void this.onConnectionLost();
    });
    this.signaling = signaling;
    await signaling.connect();
  }

  private joinParams(): RequestParams<'join'> {
    return {
      meetingId: this.id,
      displayName: this.joinOptions!.displayName.trim(),
      micMuted: !this.isMicEnabled,
      cameraOff: !this.isCameraEnabled,
      token: this.joinOptions!.token,
      resumeToken: this.resumeToken ?? undefined,
      // After a drop we still have our connections: ask to keep them and only restart ICE.
      keepMedia: this.resumeToken && this.publisher && this.subscriber ? true : undefined,
    };
  }

  private waitForAdmission(reason: 'lobby' | 'host-not-here'): Promise<JoinedResult> {
    this.waitingReason = reason;
    this.setState('waiting');
    return new Promise((resolve, reject) => {
      this.admission = { resolve, reject };
    });
  }

  /** Runs on first join and after every reconnect. */
  private async onJoined(result: JoinedResult): Promise<void> {
    const impl = this.ctx.impl();
    const log = this.ctx.log;
    this.resumeToken = result.resumeToken;
    this.iceServers = this.ctx.iceServers ?? result.iceServers;
    const spotlightBefore = this.spotlightIds;
    const featuresBefore = this.info ? this.features : null;
    const chatBlockedBefore = this.local ? this.local.chatBlocked : null;
    this.info = result.meeting;
    this.serverCapabilities = result.capabilities ?? [];
    this.messages = result.messages;
    this.waitingRoom = result.waiting;
    this.blocked = result.blocked ?? [];

    // Media connections must exist before the first await: the server may send an offer right away.
    this.waitingReason = null;
    // Back after a drop with our media kept on both sides: same connections, new network path (below).
    const kept = result.mediaKept === true && !!this.publisher && !!this.subscriber;
    if (!kept) {
      this.closeMedia();
      this.applyRemoteTracks([]);
      this.subscriber = new Subscriber(impl, this.iceServers, this.link, log);
      this.subscriber.on('tracks', (tracks) => this.applyRemoteTracks(tracks));
      this.publisher = new Publisher(impl, this.iceServers, this.link, log, this.ctx.simulcast);
      this.publisher.on('connectionState', (s) => this.onMediaConnectionState('publisher', s));
      this.subscriber.on('connectionState', (s) => this.onMediaConnectionState('subscriber', s));
    }

    const makeStream = (tracks: MediaStreamTrack[]) => new impl.MediaStream(tracks);
    if (!this.local) this.local = new Participant(result.self, true, makeStream);
    else this.local._applyInfo(result.self);
    this.local._setTrack('camera', this.outgoingCamera());
    // Under hard mute you arrive muted, whatever you chose before joining (the server forces the same).
    if (!this.canUnmute) this.muteLocalMic();
    this.local._setLocalState({ micMuted: !this.isMicEnabled, cameraOff: !this.isCameraEnabled });

    // Reconcile remote participants (matters after a reconnect).
    const present = new Set(result.participants.map((p) => p.id));
    for (const [id, participant] of this.remotes) {
      if (!present.has(id)) {
        this.remotes.delete(id);
        this.emit('participantLeft', { participant, reason: 'disconnected' });
      }
    }
    for (const info of result.participants) this.upsertRemote(info, makeStream);
    // A change missed while reconnecting comes from this snapshot.
    this.emitSpotlightIfChanged(spotlightBefore);
    if (featuresBefore) this.emitFeaturesIfChanged(featuresBefore);
    if (chatBlockedBefore !== null && chatBlockedBefore !== this.local.chatBlocked) this.emit('chatBlockChanged', { blocked: this.local.chatBlocked, by: null });

    this.setState('joined');
    this.telemetry?.start(this.iceServers);
    this.startQualityChecks();
    if (kept) {
      this.ctx.log.info('reconnected with media kept: restarting ICE');
      this.iceAttempts = { publisher: 0, subscriber: 0 };
      await Promise.all([this.restartIce('publisher'), this.restartIce('subscriber')]);
      return;
    }
    this.sentCamera = this.outgoingCamera();
    await this.publisher!.start(this.micTrack, this.sentCamera);
    if (this.screenTracks) await this.publisher!.startScreen(this.screenTracks.video, this.screenTracks.audio);
  }

  /**
   * A media connection whose network path broke (Wi-Fi to mobile data, a VPN going up…) gets an ICE
   * restart: same connection and media, new path. 'disconnected' often heals by itself, so wait a moment
   * first; 'failed' restarts at once. Repeated failures wait longer each time.
   */
  private onMediaConnectionState(target: 'publisher' | 'subscriber', state: RTCPeerConnectionState): void {
    this.telemetry?.onConnectionState(target, state);
    clearTimeout(this.iceTimers[target]);
    delete this.iceTimers[target];
    if (state === 'connected') {
      this.iceAttempts[target] = 0;
      return;
    }
    if (state !== 'disconnected' && state !== 'failed') return;
    const backoff = Math.min(1000 * 2 ** this.iceAttempts[target], 16_000);
    const delay = state === 'failed' && this.iceAttempts[target] === 0 ? 0 : 2000 + backoff;
    this.iceTimers[target] = setTimeout(() => void this.restartIce(target), delay);
  }

  private async restartIce(target: 'publisher' | 'subscriber'): Promise<void> {
    delete this.iceTimers[target];
    // Without a socket the reconnect restarts ICE once it's back.
    if (this.state !== 'joined' || !this.signaling?.isOpen) return;
    this.iceAttempts[target]++;
    try {
      if (target === 'publisher') await this.publisher?.restartIce();
      else await this.request('restart-ice', {});
    } catch (err) {
      this.ctx.log.debug(`ICE restart (${target}) failed`, err);
      // No answer: the socket is probably dead too, without having noticed yet. Reconnect now.
      if (err instanceof DMeetError && err.code === 'timeout' && this.state === 'joined') this.dropConnection();
    }
  }

  /** Treat the socket as lost (it stopped answering) and start the reconnect. */
  private dropConnection(): void {
    this.signaling?.close();
    void this.onConnectionLost();
  }

  private async onConnectionLost(): Promise<void> {
    if (this.state !== 'joined' || !this.ctx.reconnect || !this.resumeToken) {
      if (this.state !== 'ended') this.finish('connection-lost', fail(E.CONNECTION_LOST));
      return;
    }
    this.setState('reconnecting');
    this.telemetry?.stop();
    // Media connections stay: the server keeps its side for a while, so after the reconnect an ICE
    // restart is enough (onJoined). Video freezes meanwhile instead of disappearing.
    let refused: DMeetError | undefined;
    for (const delay of RECONNECT_DELAYS_MS) {
      await sleep(delay);
      if (this.currentState() !== 'reconnecting') return; // the user may have left meanwhile
      try {
        await this.connectSignaling();
        const result = await this.request('join', this.joinParams());
        if (result.status !== 'joined') throw fail(E.REJOIN_SENT_TO_WAITING_ROOM);
        await this.onJoined(result);
        this.ctx.log.info('reconnected');
        return;
      } catch (err) {
        this.ctx.log.debug('reconnect attempt failed', err);
        this.signaling?.close();
        // Permanent answers stop the loop; service-unavailable (the server can't check the meeting yet) keeps retrying.
        if (err instanceof DMeetError && STOP_RECONNECT.includes(err.code)) {
          refused = err;
          break;
        }
      }
    }
    if (this.currentState() === 'reconnecting') {
      this.finish('connection-lost', refused ?? fail(E.RECONNECT_FAILED));
    }
  }

  /** Reads state without TypeScript's narrowing: it changes across awaits. */
  private currentState(): MeetingState {
    return this.state;
  }

  // ================================================================ internals: server events

  private onEvent(msg: EventMessage): void {
    const impl = this.ctx.impl();
    const makeStream = (tracks: MediaStreamTrack[]) => new impl.MediaStream(tracks);

    switch (msg.event) {
      case 'participant-joined': {
        const data = msg.data as ParticipantInfo;
        if (data.id !== this.local?.id) this.upsertRemote(data, makeStream);
        break;
      }
      case 'participant-updated': {
        const data = msg.data as ParticipantInfo;
        const participant = this.getParticipant(data.id);
        if (participant?._applyInfo(data)) this.emit('participantUpdated', participant);
        break;
      }
      case 'participants-changed':
        this.onParticipantsChanged(msg.data as Events['participants-changed']);
        break;
      case 'participant-left': {
        const { participantId, reason } = msg.data as { participantId: string; reason: 'left' | 'removed' | 'disconnected' };
        const participant = this.remotes.get(participantId);
        if (!participant) break;
        this.remotes.delete(participantId);
        this.videoWishes.delete(participantId);
        this.videoSent.delete(participantId);
        if (this.activeSpeaker === participant) {
          this.activeSpeaker = null;
          this.emit('activeSpeakerChanged', null);
        }
        this.emit('participantLeft', { participant, reason });
        break;
      }
      case 'meeting-updated': {
        const spotlightBefore = this.spotlightIds;
        const featuresBefore = this.features;
        this.info = msg.data as MeetingInfo;
        this.emit('meetingUpdated', this.info);
        this.emitSpotlightIfChanged(spotlightBefore);
        this.emitFeaturesIfChanged(featuresBefore);
        break;
      }
      case 'subscriber-offer': {
        const { sdp, streams } = msg.data as { sdp: string; streams: [] };
        void this.subscriber?.handleOffer(sdp, streams).catch((err) => {
          if (this.state !== 'ended') this.ctx.log.error(err);
        });
        break;
      }
      case 'chat': {
        const message = msg.data as ChatMessage;
        this.messages.push(message);
        this.emit('chatMessage', message);
        break;
      }
      case 'reaction': {
        const { participantId, emoji } = msg.data as { participantId: string; emoji: string };
        this.emit('reaction', { participantId, participant: this.getParticipant(participantId), emoji });
        break;
      }
      case 'speaking': {
        const { participantId, speaking } = msg.data as { participantId: string; speaking: boolean };
        const participant = this.getParticipant(participantId);
        if (!participant) break;
        participant._setSpeaking(speaking);
        this.emit('participantUpdated', participant);
        if (speaking && this.activeSpeaker !== participant) {
          this.activeSpeaker = participant;
          this.emit('activeSpeakerChanged', participant);
        }
        break;
      }
      case 'muted-by-host': {
        const by = this.getParticipant((msg.data as { byId: string }).byId);
        this.muteLocalMic();
        this.local?._setLocalState({ micMuted: true });
        this.emit('mutedByHost', { by });
        break;
      }
      case 'screen-share-stopped-by-host': {
        const { byId, reason } = msg.data as Events['screen-share-stopped-by-host'];
        const by = this.getParticipant(byId);
        void this.stopScreenShare()
          .catch((err) => this.ctx.log.debug('stopping the screen share after a host stopped it failed', err))
          .then(() => this.emit('screenShareStoppedByHost', { by, reason }));
        break;
      }
      case 'blocked-updated':
        this.blocked = (msg.data as Events['blocked-updated']).blocked;
        this.emit('blockedParticipantsUpdated', this.blocked);
        break;
      case 'video-stopped-by-host': {
        const by = this.getParticipant((msg.data as { byId: string }).byId);
        void this.setCameraEnabled(false).catch(() => undefined);
        this.emit('videoStoppedByHost', { by });
        break;
      }
      case 'unmute-requested':
        this.emit('unmuteRequested', { by: this.getParticipant((msg.data as { byId: string }).byId) });
        break;
      case 'video-requested':
        // Never turns the camera on: the app asks the user.
        this.emit('videoRequested', { by: this.getParticipant((msg.data as Events['video-requested']).byId) });
        break;
      case 'chat-block-changed': {
        const { byId, blocked } = msg.data as Events['chat-block-changed'];
        // Ahead of the 'participant-updated' that follows: canChat is already right when the event fires.
        if (this.local?._setChatBlocked(blocked)) this.emit('participantUpdated', this.local);
        this.emit('chatBlockChanged', { blocked, by: this.getParticipant(byId) });
        break;
      }
      case 'waiting-room-updated':
        this.waitingRoom = (msg.data as { waiting: WaitingParticipant[] }).waiting;
        this.emit('waitingRoomUpdated', this.waitingRoom);
        break;
      case 'admitted':
        this.admission?.resolve(msg.data as JoinedResult);
        this.admission = null;
        break;
      case 'denied':
        this.admission?.reject(fail(E.NOT_ADMITTED));
        this.admission = null;
        break;
      case 'removed':
        // Removed and blocked: the error says so, and a rejoin would be refused with the same id.
        this.finish('removed', (msg.data as Events['removed']).blocked ? fail(E.REMOVED_FROM_MEETING) : undefined);
        break;
      case 'meeting-ended':
        this.finish('ended-by-host');
        break;
    }
  }

  private upsertRemote(info: ParticipantInfo, makeStream: (t: MediaStreamTrack[]) => MediaStream): void {
    const existing = this.remotes.get(info.id);
    if (existing) {
      if (existing._applyInfo(info)) this.emit('participantUpdated', existing);
      return;
    }
    const participant = new Participant(info, false, makeStream);
    this.remotes.set(info.id, participant);
    this.assignTracks(participant);
    this.emit('participantJoined', participant);
  }

  private applyRemoteTracks(tracks: RemoteTrack[]): void {
    this.remoteTracks = tracks;
    for (const participant of this.remotes.values()) {
      if (this.assignTracks(participant)) this.emit('participantUpdated', participant);
    }
  }

  private assignTracks(participant: Participant): boolean {
    const next = new Map<TrackSource, MediaStreamTrack>();
    for (const t of this.remoteTracks) {
      if (t.participantId === participant.id) next.set(t.source, t.track);
    }
    return participant._setTracks(next);
  }

  // ================================================================ internals: helpers

  private async setHand(raised: boolean): Promise<void> {
    this.assertJoined();
    await this.request('set-hand', { raised });
    this.local!._setLocalState({ handRaised: raised });
    this.emit('participantUpdated', this.local!);
  }

  private async moderate<M extends Method>(method: M, params: RequestParams<M>): Promise<RequestResult<M>> {
    this.assertJoined();
    if (!this.canModerate) throw fail(E.HOSTS_AND_COHOSTS_ONLY);
    return this.request(method, params);
  }

  /** One change for several people ("Mute all", "Lower all hands"): applied in one pass, one 'participantUpdated' each. */
  private onParticipantsChanged({ participantIds, changes }: Events['participants-changed']): void {
    for (const id of participantIds) {
      const participant = this.getParticipant(id);
      if (!participant) continue;
      // Muted with everyone: the local track goes off too, even if the direct 'muted-by-host' was lost.
      if (participant === this.local && changes.micMuted === true) this.muteLocalMic();
      if (participant._applyChanges(changes)) this.emit('participantUpdated', participant);
    }
  }

  private muteLocalMic(): void {
    if (this.micTrack) this.micTrack.enabled = false;
    this.micMuted = true;
  }

  private emitFeaturesIfChanged(previous: Required<MeetingFeatures>): void {
    const features = this.features;
    const same = (Object.keys(features) as (keyof MeetingFeatures)[]).every((k) => features[k] === previous[k]);
    if (!same) this.emit('featuresChanged', { features, previous });
  }

  private emitSpotlightIfChanged(before: readonly string[]): void {
    const now = this.spotlightIds;
    if (now.length === before.length && now.every((id, i) => id === before[i])) return;
    this.emit('spotlightChanged', { participantIds: [...now], participants: [...this.spotlight] });
  }

  /** Device problems go to Meeting Insights too. */
  private reportMediaError(err: DMeetError): void {
    const name = (err.cause as { name?: string } | undefined)?.name ?? null;
    const device = deviceOfErrorId(err.errorId);
    this.telemetry?.event('client.media_error', { errorId: err.errorId ?? null, code: err.code, name, device, message: err.message.slice(0, 300) });
  }

  private restartCamera(): Promise<void> {
    return this.effects.run(async () => {
      // Stop first: many phones can't open two cameras at once.
      this.cameraTrack?.stop();
      this.effects.detach();
      this.cameraTrack = await captureCamera(this.ctx.impl(), this.videoOptions);
      // With an effect the processor takes the new camera and its output stays the same: nothing to swap.
      if (!this.cameraOff && this.effects.active) await this.attachEffect(this.cameraTrack);
      await this.sendCamera(this.outgoingCamera());
      this.local!._setTrack('camera', this.outgoingCamera());
      this.emit('participantUpdated', this.local!);
    });
  }

  // ================================================================ internals: background effects

  /** What the publisher sends and the self-view shows: never the raw camera while an effect is on. */
  private outgoingCamera(): MediaStreamTrack | null {
    return this.cameraOff ? null : this.effects.outgoing(this.cameraTrack);
  }

  /** Swaps the camera track being sent, if it changed. Before publishing, publisher.start picks it up. */
  private async sendCamera(track: MediaStreamTrack | null): Promise<void> {
    if (track === this.sentCamera || !this.publisher) return;
    try {
      await this.publisher.replaceTrack('camera', track);
      this.sentCamera = track;
    } catch (err) {
      if (err instanceof DMeetError && err.errorId === E.NOT_SENDING_SOURCE.id) return; // start() will send it
      throw err;
    }
  }

  private checkEffect(effect: VideoEffect): VideoEffect {
    const next = validateVideoEffect(effect);
    if (next.type !== 'none' && !this.effects.configured) throw fail(E.VIDEO_EFFECTS_NOT_CONFIGURED);
    return next;
  }

  private changeEffect(effect: VideoEffect): void {
    const previous = this.effects.set(effect);
    if (previous) this.emit('videoEffectChanged', { effect, previous });
  }

  /** Runs in the effects queue. Turning an effect off sends the raw camera first, then stops the processor. */
  private async applyEffect(next: VideoEffect): Promise<void> {
    const previous = this.effects.effect;
    if (!this.effects.set(next)) return;
    const raw = this.cameraOff ? null : this.cameraTrack;
    if (raw && next.type !== 'none') {
      try {
        await this.effects.attach(raw);
      } catch (err) {
        await this.failClosed(err as DMeetError, previous);
        throw err;
      }
    }
    await this.sendCamera(this.outgoingCamera());
    if (next.type === 'none') this.effects.stopProcessor();
    if (this.local) {
      this.local._setTrack('camera', this.outgoingCamera());
      this.emit('participantUpdated', this.local);
    }
    this.emit('videoEffectChanged', { effect: next, previous });
  }

  /** Starts or updates the processor for this camera; on failure the camera goes off and this rejects. Runs in the queue. */
  private async attachEffect(raw: MediaStreamTrack): Promise<void> {
    const previous = this.effects.effect;
    try {
      await this.effects.attach(raw);
    } catch (err) {
      await this.failClosed(err as DMeetError, previous);
      throw err;
    }
  }

  /** A running effect failed. Stop sending at once, ahead of anything queued; then turn the camera off. */
  private onEffectStopped(err: DMeetError): void {
    if (this.publisher && this.sentCamera) {
      this.sentCamera = null;
      void this.publisher.replaceTrack('camera', null).catch((e) => this.ctx.log.warn('stopping the camera after an effect failure failed', e));
    }
    void this.effects.run(() => this.failClosed(err, this.effects.effect));
  }

  /**
   * Fail closed: an effect was asked for and can't run, so the camera goes off instead of sending the
   * background. The effect goes back to none, and the app hears why. Runs in the effects queue.
   */
  private async failClosed(err: DMeetError, previous: VideoEffect): Promise<void> {
    const log = this.ctx.log;
    const wasOn = this.isCameraEnabled && this.state === 'joined';
    await this.sendCamera(null).catch((e) => log.warn('stopping the camera after an effect failure failed', e));
    this.cameraTrack?.stop();
    this.cameraTrack = null;
    this.cameraOff = true;
    this.effects.stopProcessor();
    this.effects.set(NO_EFFECT);
    if (this.local) {
      this.local._setTrack('camera', null);
      this.local._setLocalState({ cameraOff: true });
      this.emit('participantUpdated', this.local);
    }
    if (wasOn) await this.request('set-media-state', { cameraOff: true }).catch((e) => log.warn('telling the server the camera is off failed', e));
    if (previous.type !== 'none') this.emit('videoEffectChanged', { effect: NO_EFFECT, previous });
    this.reportMediaError(err);
    this.emit('videoEffectError', err);
  }

  // ================================================================ internals: simulcast

  /** After every join: the server may be new (reconnect), so send every wish again, and watch the network. */
  private startQualityChecks(): void {
    if (this.qualityTimer) clearInterval(this.qualityTimer);
    this.qualityTimer = null;
    this.videoSent.clear();
    this.lastVideoPackets = { received: 0, lost: 0 };
    // Runs whatever our own setting: others may send simulcast.
    for (const id of this.qualityTargets(false)) void this.sendVideoQuality(id).catch(() => undefined);
    this.qualityTimer = setInterval(() => void this.checkNetworkQuality(), 4000);
  }

  /** Reads loss on the video we receive and moves the network cap; resends qualities when it moves. */
  private async checkNetworkQuality(): Promise<void> {
    const pc = this.subscriber?.connection;
    if (!pc) return;
    let received = 0;
    let lost = 0;
    try {
      (await pc.getStats()).forEach((r: { type?: string; kind?: string; packetsReceived?: number; packetsLost?: number }) => {
        if (r.type !== 'inbound-rtp' || r.kind !== 'video') return;
        received += r.packetsReceived ?? 0;
        lost += Math.max(0, r.packetsLost ?? 0);
      });
    } catch {
      return;
    }
    const last = this.lastVideoPackets;
    this.lastVideoPackets = { received, lost };
    // Counters restart when streams are added or removed: skip that check.
    if (received < last.received || lost < last.lost) return;
    const before = this.networkCap.quality;
    const cap = this.networkCap.update(received - last.received, lost - last.lost);
    if (cap === before) return;
    this.ctx.log.debug(`network video cap ${before} → ${cap}`);
    for (const id of this.qualityTargets(true)) void this.sendVideoQuality(id).catch(() => undefined);
  }

  /**
   * Who to (re)send qualities for. With a default ('*') set, one request covers everyone without a wish,
   * instead of one per person (499 at 500 people, over the rate limit). Without one, a network cap
   * change still has to reach every remote.
   */
  private qualityTargets(capChanged: boolean): string[] {
    if (this.defaultWish) return ['*', ...this.videoWishes.keys()];
    return capChanged ? [...this.remotes.keys()] : [...this.videoWishes.keys()];
  }

  /** Sends min(the app's wish, the network cap) for one participant (or '*', the default), if it changed. */
  private async sendVideoQuality(participantId: string): Promise<void> {
    if (this.state !== 'joined') return;
    const wish = participantId === '*' ? this.defaultWish : (this.videoWishes.get(participantId) ?? this.defaultWish);
    const quality = lowerQuality(wish ?? 'high', this.networkCap.quality);
    if (this.videoSent.get(participantId) === quality) return;
    this.videoSent.set(participantId, quality);
    try {
      await this.request('set-video-quality', { participantId, quality });
    } catch (err) {
      this.videoSent.delete(participantId);
      throw err;
    }
  }

  private request<M extends Method>(method: M, params: RequestParams<M>): Promise<RequestResult<M>> {
    if (!this.signaling) return Promise.reject(fail(E.NOT_CONNECTED_YET));
    return this.signaling.request(method, params);
  }

  private assertJoined(): void {
    if (this.state !== 'joined' || !this.local || !this.publisher) {
      throw fail(E.NOT_IN_MEETING_STATE, { params: { state: this.state } });
    }
  }

  private setState(state: MeetingState): void {
    if (state === this.state) return;
    const previous = this.state;
    this.state = state;
    this.emit('stateChanged', { state, previous });
  }

  private stopScreenTracks(): void {
    this.screenTracks?.video.stop();
    this.screenTracks?.audio?.stop();
    this.screenTracks = null;
  }

  private closeMedia(): void {
    if (this.qualityTimer) clearInterval(this.qualityTimer);
    this.qualityTimer = null;
    for (const timer of Object.values(this.iceTimers)) clearTimeout(timer);
    this.iceTimers = {};
    this.publisher?.close();
    this.subscriber?.close();
    this.publisher = null;
    this.subscriber = null;
    this.sentCamera = null;
  }

  /** Final cleanup: release devices, close connections, emit 'ended'. */
  private finish(reason: EndReason, error?: DMeetError): void {
    if (this.state === 'ended') return;
    this.telemetry?.stop();
    this.admission?.reject(fail(E.JOIN_CANCELLED));
    this.admission = null;
    this.closeMedia();
    this.signaling?.close();
    this.signaling = null;
    this.micTrack?.stop();
    this.cameraTrack?.stop();
    this.stopScreenTracks();
    this.micTrack = null;
    this.cameraTrack = null;
    this.effects.stopProcessor();
    this.sentCamera = null;
    this.local?._setTrack('camera', null);
    this.local?._setTrack('screen', null);
    this.applyRemoteTracks([]);
    this.setState('ended');
    this.emit('ended', { reason, error });
  }
}

/** Local check for setFeatures, so a typo fails at once with the field name. */
function isFeatureValue(key: string, value: unknown): boolean {
  if (key === 'chat' || key === 'reactions' || key === 'selfUnmute') return typeof value === 'boolean';
  if (key === 'screenShare') return value === 'everyone' || value === 'hosts';
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
