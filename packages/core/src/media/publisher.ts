import { Emitter } from '../emitter.js';
import { DMeetError } from '../errors.js';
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
    private readonly signaling: SignalingClient,
    private readonly log: Logger,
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
    if (!transceiver) throw new DMeetError('invalid-state', `Not sending ${source} media yet.`);
    try {
      await transceiver.sender.replaceTrack(track);
    } catch (err) {
      throw asDMeetError(err, `Could not switch the ${source}`);
    }
  }

  async startScreen(video: MediaStreamTrack, audio: MediaStreamTrack | null): Promise<void> {
    this.addTransceiver('screen', 'video', video);
    if (audio) this.addTransceiver('screen-audio', 'audio', audio);
    await this.negotiate();
  }

  async stopScreen(): Promise<void> {
    let changed = false;
    for (const source of ['screen', 'screen-audio'] as const) {
      const transceiver = this.transceivers.get(source);
      if (!transceiver) continue;
      transceiver.stop();
      this.transceivers.delete(source);
      changed = true;
    }
    if (changed && !this.closed) await this.negotiate();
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
    const transceiver = this.pc.addTransceiver(track ?? kind, { direction: 'sendonly' });
    this.transceivers.set(source, transceiver);
  }

  /** Offer → server → answer. Calls are queued so two renegotiations never overlap. */
  private negotiate(): Promise<void> {
    const run = async () => {
      if (this.closed) return;
      try {
        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);
        const { sdp } = await this.signaling.request('publish', {
          sdp: this.pc.localDescription!.sdp,
          streams: this.describeStreams(),
        });
        if (this.closed) return;
        await this.pc.setRemoteDescription({ type: 'answer', sdp });
      } catch (err) {
        throw asDMeetError(err, 'Could not start sending media');
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private describeStreams(): PublishedStream[] {
    const streams: PublishedStream[] = [];
    for (const [source, transceiver] of this.transceivers) {
      if (transceiver.mid === null) continue;
      const kind: TrackKind = source === 'microphone' || source === 'screen-audio' ? 'audio' : 'video';
      streams.push({ mid: transceiver.mid, kind, source });
    }
    return streams;
  }
}

/** Browser WebRTC errors (InvalidStateError, OperationError…) become DMeetError, so every public SDK method rejects with DMeetError. */
function asDMeetError(err: unknown, what: string): DMeetError {
  if (err instanceof DMeetError) return err;
  return new DMeetError('media-error', `${what}: ${(err as Error)?.message ?? String(err)}`, err);
}
