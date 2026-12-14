import { createLogger, type Logger, type LogLevel } from './logger.js';
import { Meeting } from './meeting.js';
import { VIDEO_EFFECT_LOAD_FAILED } from './error-ids.js';
import { toMediaError } from './media/media-errors.js';
import { toVideoEffectError, type VideoEffectsEngine, type VideoEffectsOption, type VideoEffectsSupport } from './media/video-effects.js';
import type { TelemetryOptions } from './media/telemetry.js';
import type { IceServer } from './protocol.js';
import { isWebRTCSupported, resolveWebRTC, type WebRTCImplementation } from './webrtc.js';

export interface DMeetOptions {
  /** WebSocket URL of your DMeet server, e.g. "wss://meet.example.com". */
  serverUrl: string;
  /** STUN/TURN servers. Default: whatever the server provides. */
  iceServers?: IceServer[];
  /** Console logging. Default "warn". */
  logLevel?: LogLevel;
  /** Send logs somewhere else (Sentry, your logger…). Default: console. */
  logger?: Logger;
  /**
   * WebRTC implementation. Browsers need nothing. On React Native pass
   * `{ RTCPeerConnection, MediaStream, mediaDevices }` from react-native-webrtc.
   */
  webrtc?: Partial<WebRTCImplementation>;
  /** How long to wait for a server answer. Default 15000 ms. */
  requestTimeoutMs?: number;
  /** Rejoin automatically after a dropped connection. Default true. */
  reconnect?: boolean;
  /**
   * Send connection quality (from getStats) and device/connection errors to the DMeet server,
   * for Meeting Insights. Default true; false turns it off.
   */
  telemetry?: boolean | TelemetryOptions;
  /**
   * Send your camera in three sizes (simulcast): full, half and quarter resolution. The media server
   * then gives each viewer the size that fits their tile and network, so one weak connection or a
   * thumbnail no longer costs everyone. Uses more upload (about 1 Mbps in all). Default false: one size.
   * Viewers need nothing: every SDK asks for sizes, and the server ignores that for one-size senders.
   */
  simulcast?: boolean;
  /**
   * The engine for background blur and image backgrounds (`meeting.setVideoEffect()`). Browsers: pass
   * `() => import('@dmeet/effects').then((m) => m.createVideoEffects())` so it downloads only when used.
   * It's loaded once per DMeet. Without it, effects are off (`checkVideoEffectsSupport()` says 'no-engine').
   */
  videoEffects?: VideoEffectsOption;
}

export interface DeviceList {
  microphones: MediaDeviceInfo[];
  cameras: MediaDeviceInfo[];
  /** Audio outputs (browsers only; apply with HTMLMediaElement.setSinkId). */
  speakers: MediaDeviceInfo[];
}

/**
 * Entry point of the SDK.
 *
 * ```ts
 * const dmeet = new DMeet({ serverUrl: 'wss://meet.example.com' });
 * const meeting = dmeet.meeting('team-standup');
 * meeting.on('participantJoined', (p) => console.log(p.displayName, 'joined'));
 * await meeting.join({ displayName: 'Ashok' });
 * ```
 */
export class DMeet {
  readonly devices: Devices;
  private readonly log: Logger;
  private implCache: WebRTCImplementation | null = null;
  private engineLoad: Promise<VideoEffectsEngine> | null = null;

  constructor(private readonly options: DMeetOptions) {
    if (!options?.serverUrl) throw new TypeError('DMeet: serverUrl is required');
    this.log = createLogger(options.logLevel ?? 'warn', options.logger);
    this.devices = new Devices(() => this.impl());
  }

  /** True when this environment has WebRTC without extra setup (always false on React Native). */
  static isSupported(): boolean {
    return isWebRTCSupported();
  }

  /**
   * Whether background effects can run here, and at which tier. Never rejects: without an engine, or when
   * it can't be loaded, the answer is `{ supported: false, reason: 'no-engine' }`.
   */
  async checkVideoEffectsSupport(): Promise<VideoEffectsSupport> {
    const load = this.videoEffectsLoader();
    if (!load) return { supported: false, reason: 'no-engine' };
    try {
      return await (await load()).checkSupport();
    } catch (err) {
      this.log.warn('background effects engine unavailable', err);
      return { supported: false, reason: 'no-engine' };
    }
  }

  /** Get a meeting object. Add your listeners, then call `join()`. */
  meeting(meetingId: string): Meeting {
    if (!meetingId?.trim()) throw new TypeError('DMeet: meetingId is required');
    return new Meeting(meetingId.trim(), {
      serverUrl: this.options.serverUrl,
      impl: () => this.impl(),
      iceServers: this.options.iceServers,
      requestTimeoutMs: this.options.requestTimeoutMs ?? 15000,
      reconnect: this.options.reconnect ?? true,
      telemetry: this.options.telemetry === false ? false : this.options.telemetry === true || !this.options.telemetry ? {} : this.options.telemetry,
      log: this.log,
      simulcast: this.options.simulcast === true,
      videoEffects: this.videoEffectsLoader(),
    });
  }

  /** Loads the engine once; a failed load (offline) is tried again next time. */
  private videoEffectsLoader(): (() => Promise<VideoEffectsEngine>) | null {
    const option = this.options.videoEffects;
    if (!option) return null;
    return () => {
      this.engineLoad ??= Promise.resolve()
        .then(() => (typeof option === 'function' ? option() : option))
        .catch((err: unknown) => {
          this.engineLoad = null;
          throw toVideoEffectError(err, VIDEO_EFFECT_LOAD_FAILED);
        });
      return this.engineLoad;
    };
  }

  private impl(): WebRTCImplementation {
    this.implCache ??= resolveWebRTC(this.options.webrtc);
    return this.implCache;
  }
}

export class Devices {
  /** @internal */
  constructor(private readonly impl: () => WebRTCImplementation) {}

  /**
   * List cameras, microphones and speakers. Labels are empty until the user
   * has granted permission once (call `requestPermissions()` first for a settings page).
   */
  async list(): Promise<DeviceList> {
    const all = await this.impl().mediaDevices.enumerateDevices();
    return {
      microphones: all.filter((d) => d.kind === 'audioinput'),
      cameras: all.filter((d) => d.kind === 'videoinput'),
      speakers: all.filter((d) => d.kind === 'audiooutput'),
    };
  }

  /**
   * Ask for camera/microphone permission up front (e.g. on a pre-join screen). Rejects with a
   * DMeetError (30xxx): about the camera when video was asked for, otherwise the microphone.
   */
  async requestPermissions(kinds: { audio?: boolean; video?: boolean } = { audio: true, video: true }): Promise<void> {
    let stream: MediaStream;
    try {
      stream = await this.impl().mediaDevices.getUserMedia({ audio: !!kinds.audio, video: !!kinds.video });
    } catch (err) {
      throw toMediaError(err, kinds.video ? 'camera' : 'microphone');
    }
    stream.getTracks().forEach((t) => t.stop());
  }

  /** Called when devices are plugged in or removed. Returns an unsubscribe function. */
  onChange(listener: () => void): () => void {
    const devices = this.impl().mediaDevices as MediaDevices & { addEventListener?: MediaDevices['addEventListener'] };
    if (!devices.addEventListener) return () => undefined;
    devices.addEventListener('devicechange', listener);
    return () => devices.removeEventListener('devicechange', listener);
  }
}
