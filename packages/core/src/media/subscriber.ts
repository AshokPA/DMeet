import { Emitter } from '../emitter.js';
import type { Logger } from '../logger.js';
import type { IceServer, SubscribedStream, TrackSource } from '../protocol.js';
import type { SignalingClient } from '../signaling.js';
import type { WebRTCImplementation } from '../webrtc.js';
import { toIceCandidate } from './ice.js';

export interface RemoteTrack {
  participantId: string;
  source: TrackSource;
  track: MediaStreamTrack;
}

interface SubscriberEvents {
  /** The set of received tracks changed; carries the full current set. */
  tracks: RemoteTrack[];
  connectionState: RTCPeerConnectionState;
}

/**
 * Receives everyone else's media on one RTCPeerConnection.
 * The server sends an offer whenever the set of streams changes; we answer it.
 */
export class Subscriber extends Emitter<SubscriberEvents> {
  private pc: RTCPeerConnection | null = null;
  private streams = new Map<string, SubscribedStream>();
  private queue: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(
    private readonly impl: WebRTCImplementation,
    private readonly iceServers: IceServer[],
    /** Requests go over whichever socket is current, so the connection survives a reconnect. */
    private readonly signaling: Pick<SignalingClient, 'request'>,
    private readonly log: Logger,
  ) {
    super();
  }

  handleOffer(sdp: string, streams: SubscribedStream[]): Promise<void> {
    const run = async () => {
      if (this.closed) return;
      const pc = this.pc ?? this.createConnection();
      this.streams = new Map(streams.map((s) => [s.mid, s]));
      await pc.setRemoteDescription({ type: 'offer', sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this.signaling.request('subscriber-answer', { sdp: pc.localDescription!.sdp });
      this.emit('tracks', this.currentTracks());
    };
    const result = this.queue.then(run);
    // A negotiation cut short by leaving (removed, ended, left) isn't an error.
    this.queue = result.catch((err) => {
      if (!this.closed) this.log.error('subscriber negotiation failed', err);
    });
    return result;
  }

  /** @internal For telemetry. */
  get connection(): RTCPeerConnection | null {
    return this.closed ? null : this.pc;
  }

  /** @internal Who and what an m-line carries. */
  streamOf(mid: string): { participantId: string; source: TrackSource } | undefined {
    const s = this.streams.get(mid);
    return s ? { participantId: s.participantId, source: s.source } : undefined;
  }

  close(): void {
    this.closed = true;
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
    }
    this.pc = null;
  }

  private createConnection(): RTCPeerConnection {
    const pc = new this.impl.RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    pc.onicecandidate = (ev) => {
      if (this.closed) return;
      this.signaling
        .request('trickle', { target: 'subscriber', candidate: ev.candidate ? toIceCandidate(ev.candidate) : null })
        .catch((err) => this.log.debug('subscriber trickle failed', err));
    };
    pc.onconnectionstatechange = () => this.emit('connectionState', pc.connectionState);
    this.pc = pc;
    return pc;
  }

  /**
   * Read tracks from the transceivers rather than relying on `ontrack`:
   * the server reuses m-lines for new participants, which doesn't always fire `ontrack`.
   */
  private currentTracks(): RemoteTrack[] {
    const result: RemoteTrack[] = [];
    if (!this.pc) return result;
    for (const transceiver of this.pc.getTransceivers()) {
      const info = transceiver.mid !== null ? this.streams.get(transceiver.mid) : undefined;
      const track = transceiver.receiver.track;
      if (!info || !info.active || !track) continue;
      result.push({ participantId: info.participantId, source: info.source, track });
    }
    return result;
  }
}
