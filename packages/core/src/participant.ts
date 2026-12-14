import { Emitter } from './emitter.js';
import type { ParticipantInfo, Role, TrackSource } from './protocol.js';
import { canModerate } from './protocol.js';

export interface ParticipantEvents {
  /** Any field changed (name, role, mic/camera/screen/hand state, speaking, tracks). */
  updated: Participant;
}

type StreamFactory = (tracks: MediaStreamTrack[]) => MediaStream;

/**
 * Someone in the meeting, including you (`isLocal`).
 *
 * Rendering:
 * - `stream`: camera video, plus microphone audio for remote participants.
 *   For the local participant it holds video only, so it never echoes.
 * - `screenStream`: the shared screen (and its audio, if any).
 *
 * A new MediaStream object is created whenever the tracks change, so UI
 * frameworks can compare by reference. On React Native use
 * `<RTCView streamURL={participant.stream.toURL()} />`.
 */
export class Participant extends Emitter<ParticipantEvents> {
  readonly id: string;
  readonly isLocal: boolean;
  displayName: string;
  role: Role;
  joinedAt: number;
  micMuted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  /** Their connection dropped; they're expected back within a few seconds, in place. */
  reconnecting: boolean;
  /** True while this person is talking (needs audio-level detection on the server). */
  speaking = false;
  /**
   * While a host has turned off self-unmute: a host asked this person to unmute, so they may. False
   * otherwise (and on older servers).
   */
  unmuteAllowed: boolean;
  /**
   * A host or co-host turned off this person's chat: they can still read, but not send. Never true for
   * hosts and co-hosts. False on older servers.
   */
  chatBlocked: boolean;

  private readonly tracks = new Map<TrackSource, MediaStreamTrack>();
  private cachedStream: MediaStream | null = null;
  private cachedScreenStream: MediaStream | null = null;

  /** @internal */
  constructor(
    info: ParticipantInfo,
    isLocal: boolean,
    private readonly makeStream: StreamFactory,
  ) {
    super();
    this.id = info.id;
    this.isLocal = isLocal;
    this.displayName = info.displayName;
    this.role = info.role;
    this.joinedAt = info.joinedAt;
    this.micMuted = info.micMuted;
    this.cameraOff = info.cameraOff;
    this.screenSharing = info.screenSharing;
    this.handRaised = info.handRaised;
    this.reconnecting = info.reconnecting === true; // older servers don't send it
    this.unmuteAllowed = info.unmuteAllowed === true; // sent only when true
    this.chatBlocked = info.chatBlocked === true; // sent only when true
  }

  get isHost(): boolean {
    return this.role === 'host';
  }

  /** Host or co-host. */
  get canModerate(): boolean {
    return canModerate(this.role);
  }

  get audioTrack(): MediaStreamTrack | null {
    return this.tracks.get('microphone') ?? null;
  }

  get videoTrack(): MediaStreamTrack | null {
    return this.tracks.get('camera') ?? null;
  }

  get screenTrack(): MediaStreamTrack | null {
    return this.tracks.get('screen') ?? null;
  }

  get screenAudioTrack(): MediaStreamTrack | null {
    return this.tracks.get('screen-audio') ?? null;
  }

  /** Camera video (+ microphone audio for remote participants). null when there are no tracks. */
  get stream(): MediaStream | null {
    if (!this.cachedStream) {
      const tracks = [this.videoTrack, this.isLocal ? null : this.audioTrack].filter((t): t is MediaStreamTrack => t !== null);
      if (tracks.length) this.cachedStream = this.makeStream(tracks);
    }
    return this.cachedStream;
  }

  /** The shared screen (+ its audio for remote participants). null when not sharing. */
  get screenStream(): MediaStream | null {
    if (!this.cachedScreenStream) {
      const tracks = [this.screenTrack, this.isLocal ? null : this.screenAudioTrack].filter((t): t is MediaStreamTrack => t !== null);
      if (tracks.length) this.cachedScreenStream = this.makeStream(tracks);
    }
    return this.cachedScreenStream;
  }

  /** @internal Apply a server update. Returns true if anything changed. */
  _applyInfo(info: ParticipantInfo): boolean {
    const changed =
      this.displayName !== info.displayName ||
      this.role !== info.role ||
      this.micMuted !== info.micMuted ||
      this.cameraOff !== info.cameraOff ||
      this.screenSharing !== info.screenSharing ||
      this.handRaised !== info.handRaised ||
      this.reconnecting !== (info.reconnecting === true) ||
      this.unmuteAllowed !== (info.unmuteAllowed === true) ||
      this.chatBlocked !== (info.chatBlocked === true);
    this.displayName = info.displayName;
    this.role = info.role;
    this.micMuted = info.micMuted;
    this.cameraOff = info.cameraOff;
    this.screenSharing = info.screenSharing;
    this.handRaised = info.handRaised;
    this.reconnecting = info.reconnecting === true;
    this.unmuteAllowed = info.unmuteAllowed === true;
    this.chatBlocked = info.chatBlocked === true;
    if (changed) this._notify();
    return changed;
  }

  /** @internal Apply one change sent for several people at once ('participants-changed'). Returns true if anything changed. */
  _applyChanges(changes: Partial<Pick<ParticipantInfo, 'micMuted' | 'handRaised' | 'unmuteAllowed'>>): boolean {
    let changed = false;
    if (changes.micMuted !== undefined && changes.micMuted !== this.micMuted) {
      this.micMuted = changes.micMuted;
      changed = true;
    }
    if (changes.handRaised !== undefined && changes.handRaised !== this.handRaised) {
      this.handRaised = changes.handRaised;
      changed = true;
    }
    if (changes.unmuteAllowed !== undefined && changes.unmuteAllowed !== this.unmuteAllowed) {
      this.unmuteAllowed = changes.unmuteAllowed;
      changed = true;
    }
    if (changed) this._notify();
    return changed;
  }

  /** @internal */
  _setLocalState(state: Partial<Pick<Participant, 'micMuted' | 'cameraOff' | 'screenSharing' | 'handRaised'>>): void {
    Object.assign(this, state);
    this._notify();
  }

  /** @internal A host turned your chat off or on ('chat-block-changed'). Returns true if it changed. */
  _setChatBlocked(blocked: boolean): boolean {
    if (this.chatBlocked === blocked) return false;
    this.chatBlocked = blocked;
    this._notify();
    return true;
  }

  /** @internal */
  _setSpeaking(speaking: boolean): void {
    if (this.speaking === speaking) return;
    this.speaking = speaking;
    this._notify();
  }

  /** @internal Replace all tracks at once. Returns true if anything changed. */
  _setTracks(next: Map<TrackSource, MediaStreamTrack>): boolean {
    let changed = next.size !== this.tracks.size;
    for (const [source, track] of next) {
      if (this.tracks.get(source) !== track) changed = true;
    }
    if (!changed) return false;
    this.tracks.clear();
    for (const [source, track] of next) this.tracks.set(source, track);
    this.cachedStream = null;
    this.cachedScreenStream = null;
    this._notify();
    return true;
  }

  /** @internal Set or clear one track (used for local media). */
  _setTrack(source: TrackSource, track: MediaStreamTrack | null): void {
    const next = new Map(this.tracks);
    if (track) next.set(source, track);
    else next.delete(source);
    this._setTracks(next);
  }

  /** @internal */
  _notify(): void {
    this.emit('updated', this);
  }
}
