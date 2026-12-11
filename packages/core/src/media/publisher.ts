import { Emitter } from '../emitter.js';
import { DEVICE_SWITCH_FAILED, NOT_SENDING_SOURCE, START_SENDING_FAILED } from '../error-ids.js';
import { DMeetError, fail, type SdkErrorDef } from '../errors.js';
import type { Logger } from '../logger.js';
import type { IceServer, PublishedStream, TrackKind, TrackSource } from '../protocol.js';
import type { SignalingClient } from '../signaling.js';
import type { WebRTCImplementation } from '../webrtc.js';
import { toIceCandidate } from './ice.js';

interface PublisherEvents {
  connectionState: RTCPeerConnectionState;
}

/**
 * Sends our media on one RTCPeerConnection.
 * Microphone and camera always have a transceiver, so turning them on/off
 * or switching devices is a track swap with no renegotiation. Screen sharing
 * adds/removes transceivers and renegotiates.
 */
export class Publisher extends Emitter<PublisherEvents> {
  private readonly pc: RTCPeerConnection;
  private readonly transceivers = new Map<TrackSource, RTCRtpTransceiver>();
  private queue: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(
    impl: WebRTCImplementation,
    iceServers: IceServer[],
    /** Requests go over whichever socket is current, so the connection survives a reconnect. */
    private readonly signaling: Pick<SignalingClient, 'request'>,
    private readonly log: Logger,
    /** Send the camera in three sizes (the server's simulcast setting). */
    private readonly simulcast = false,
  ) {
    super();
    this.pc = new impl.RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
    this.pc.onicecandidate = (ev) => {
      if (this.closed) return;
      this.signaling
        .request('trickle', { target: 'publisher', candidate: ev.candidate ? toIceCandidate(ev.candidate) : null })
        .catch((err) => this.log.debug('publisher trickle failed', err));
    };
    this.pc.onconnectionstatechange = () => this.emit('connectionState', this.pc.connectionState);
  }

  /** Start sending. Either track may be null (e.g. camera off or missing). */
  async start(microphone: MediaStreamTrack | null, camera: MediaStreamTrack | null): Promise<void> {
    this.addTransceiver('microphone', 'audio', microphone);
    this.addTransceiver('camera', 'video', camera);
    await this.negotiate();
  }

  /** Swap the track for a source without renegotiating. null stops sending. */
  async replaceTrack(source: 'microphone' | 'camera', track: MediaStreamTrack | null): Promise<void> {
    const transceiver = this.transceivers.get(source);
    if (!transceiver) throw fail(NOT_SENDING_SOURCE, { params: { source } });
    try {
      await transceiver.sender.replaceTrack(track);
    } catch (err) {
      throw asDMeetError(err, DEVICE_SWITCH_FAILED);
    }
  }

  /**
   * Send the screen and renegotiate. A screen transceiver from an earlier share is used again
   * (see `pauseScreen`). If the server refuses (for example `forbidden`: hosts only), the screen
   * is taken away again before the next renegotiation can run, so later offers (an ICE restart,
   * another try) don't carry the refused screen.
   */
  async startScreen(video: MediaStreamTrack, audio: MediaStreamTrack | null): Promise<void> {
    await this.sendScreenTrack('screen', 'video', video);
    await this.sendScreenTrack('screen-audio', 'audio', audio);
    await this.negotiate(undefined, () => this.pauseScreen());
  }

  async stopScreen(): Promise<void> {
    if ((await this.pauseScreen()) && !this.closed) await this.negotiate();
  }

  private async sendScreenTrack(source: 'screen' | 'screen-audio', kind: TrackKind, track: MediaStreamTrack | null): Promise<void> {
    const transceiver = this.transceivers.get(source);
    if (!transceiver) {
      if (track) this.addTransceiver(source, kind, track);
      return;
    }
    try {
      await transceiver.sender.replaceTrack(track);
    } catch (err) {
      throw asDMeetError(err, START_SENDING_FAILED);
    }
    transceiver.direction = track ? 'sendonly' : 'inactive';
  }

  /**
   * Stop sending the screen. A transceiver that was agreed with the server is kept, set to inactive,
   * for the next share: stopping it would free its m-line, and the browser would put the next share's
   * screen in that same m-line under a new mid, which the media server doesn't accept (it keeps the
   * m-line's first mid and answers with it, and the browser rejects that answer). One that was never
   * agreed (a refused offer, rolled back) has no m-line yet, so it is stopped and forgotten.
   * True if anything was being sent.
   */
  private async pauseScreen(): Promise<boolean> {
    let changed = false;
    for (const source of ['screen', 'screen-audio'] as const) {
      const transceiver = this.transceivers.get(source);
      if (!transceiver) continue;
      if (transceiver.mid === null) {
        try {
          transceiver.stop();
        } catch (err) {
          this.log.debug(`could not stop the ${source} transceiver`, err);
        }
        this.transceivers.delete(source);
        changed = true;
        continue;
      }
      if (transceiver.direction === 'inactive') continue;
      transceiver.direction = 'inactive';
      try {
        await transceiver.sender.replaceTrack(null);
      } catch (err) {
        this.log.debug(`could not clear the ${source} track`, err);
      }
      changed = true;
    }
    return changed;
  }

  /** The network path broke (e.g. Wi-Fi to mobile data): renegotiate with new ICE credentials, keeping the media. */
  restartIce(): Promise<void> {
    return this.negotiate({ iceRestart: true });
  }

  /** @internal For telemetry. */
  get connection(): RTCPeerConnection | null {
    return this.closed ? null : this.pc;
  }

  /** @internal Which source an m-line carries. */
  sourceOf(mid: string): TrackSource | undefined {
    for (const [source, t] of this.transceivers) if (t.mid === mid) return source;
    return undefined;
  }

  close(): void {
    this.closed = true;
    this.pc.onicecandidate = null;
    this.pc.onconnectionstatechange = null;
    this.pc.close();
  }

  private addTransceiver(source: TrackSource, kind: TrackKind, track: MediaStreamTrack | null): void {
    let transceiver: RTCRtpTransceiver;
    try {
      const sendEncodings = source === 'camera' && this.simulcast ? simulcastEncodings() : [encodingFor(kind)];
      transceiver = this.pc.addTransceiver(track ?? kind, { direction: 'sendonly', sendEncodings: sendEncodings as RTCRtpEncodingParameters[] });
    } catch (err) {
      // A WebRTC implementation that rejects sendEncodings here (some React Native versions) still sends, in one size and without priority.
      this.log.debug('sending without priority hints or simulcast', err);
      transceiver = this.pc.addTransceiver(track ?? kind, { direction: 'sendonly' });
    }
    this.transceivers.set(source, transceiver);
  }

  /**
   * Offer → server → answer. Calls are queued so two renegotiations never overlap.
   * If it fails, the offer is rolled back, so the connection is back to its last agreed state, and
   * `undo` runs before the next queued renegotiation.
   */
  private negotiate(options?: RTCOfferOptions, undo?: () => unknown): Promise<void> {
    const run = async () => {
      if (this.closed) return;
      try {
        const offer = await this.pc.createOffer(options);
        await this.pc.setLocalDescription(offer);
        const { sdp } = await this.signaling.request('publish', {
          sdp: this.pc.localDescription!.sdp,
          streams: this.describeStreams(),
        });
        if (this.closed) return;
        await this.pc.setRemoteDescription({ type: 'answer', sdp });
      } catch (err) {
        await this.rollback();
        await undo?.();
        throw asDMeetError(err, START_SENDING_FAILED);
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Undo an offer the server didn't answer, back to the last agreed description. */
  private async rollback(): Promise<void> {
    if (this.closed || this.pc.signalingState !== 'have-local-offer') return;
    try {
      await this.pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit);
    } catch (err) {
      this.log.debug('could not roll back the unanswered offer', err);
    }
  }

  private describeStreams(): PublishedStream[] {
    const streams: PublishedStream[] = [];
    for (const [source, transceiver] of this.transceivers) {
      // An inactive screen transceiver is kept for the next share; it isn't published.
      if (transceiver.mid === null || transceiver.direction === 'inactive') continue;
      const kind: TrackKind = source === 'microphone' || source === 'screen-audio' ? 'audio' : 'video';
      streams.push({ mid: transceiver.mid, kind, source });
    }
    return streams;
  }
}

/** WebRTC priority levels (RTCPriorityType); not in every TypeScript DOM library, so declared here. */
type Priority = 'very-low' | 'low' | 'medium' | 'high';

/**
 * Voice before video. When bandwidth runs short, the browser shares it out by priority: audio is
 * marked high, so video slows down (lower resolution and frame rate) first and speech keeps flowing.
 * `priority` sets the share of bandwidth; `networkPriority` sets the packets' DSCP marking, which
 * routers that honor it (many office and Wi-Fi networks) use to send voice first. Video keeps the
 * browser's default (low). Browsers that don't know these fields ignore them.
 */
export function encodingFor(kind: TrackKind): { priority: Priority; networkPriority: Priority } {
  const priority: Priority = kind === 'audio' ? 'high' : 'low';
  return { priority, networkPriority: priority };
}

/**
 * The camera in three sizes (simulcast): full, half and quarter resolution. The media server forwards
 * one of them to each viewer (set-video-quality), so a small tile or a weak network gets a small
 * stream while others still get the full one. rids are listed largest first, as the media server
 * expects. The bitrates add up to about 1 Mbps, the server's default PUBLISHER_BITRATE. All layers
 * keep video's low priority, so voice still goes first.
 */
export function simulcastEncodings(): { rid: string; scaleResolutionDownBy: number; maxBitrate: number; priority: Priority; networkPriority: Priority }[] {
  const low = encodingFor('video');
  return [
    { rid: 'h', scaleResolutionDownBy: 1, maxBitrate: 650_000, ...low },
    { rid: 'm', scaleResolutionDownBy: 2, maxBitrate: 250_000, ...low },
    { rid: 'l', scaleResolutionDownBy: 4, maxBitrate: 100_000, ...low },
  ];
}

/** Browser WebRTC errors (InvalidStateError, OperationError…) become DMeetError, so every public SDK method rejects with DMeetError. */
function asDMeetError(err: unknown, def: SdkErrorDef): DMeetError {
  if (err instanceof DMeetError) return err;
  return fail(def, { cause: err });
}
