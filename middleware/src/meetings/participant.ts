import { randomUUID } from 'node:crypto';
import type { ParticipantInfo, PublishedStream, Role, SubscribedStream, VideoQuality } from '@dmeet/core/protocol';
import type { ParticipantKind } from '@dmeet/contracts';
import type { Jsep, MediaHandle, MediaSession, PluginData } from '../media/client.js';
import type { ClientConnection } from '../signaling/client-connection.js';

/** Media server resources of a participant who is in the meeting. */
export interface MediaResources {
  session: MediaSession;
  publisher: MediaHandle;
  subscriber: MediaHandle | null;
  feedId: number;
  privateId: number;
}

/** State of the participant's subscriber connection (what they receive). */
export interface SubscriptionState {
  /** "feedId:mid" of every stream currently subscribed. */
  current: Set<string>;
  /** Subscriber-side mid of each subscribed stream, by "feedId:mid" (to pick a simulcast layer). */
  mids: Map<string, string>;
  /** The media server's last list of subscribed streams (an ICE-restart offer doesn't repeat it). */
  lastStreams: PluginData[];
  /** The offer sent to the client and not answered yet: sent again if their socket drops and comes back. */
  offered: { sdp: string; streams: SubscribedStream[] } | null;
  /** The client asked for an ICE restart while a renegotiation was running: do it next. */
  restart: boolean;
  /** A renegotiation is running (waiting for the media server or for the client's answer). */
  busy: boolean;
  /** Something changed while busy: sync again afterwards. */
  dirty: boolean;
  /** An offer the media server sent on its own while we were busy. */
  queuedOffer: { jsep: Jsep; streams: PluginData[] } | null;
  /** Failed sync attempts in a row. */
  retries: number;
}

/** Who the participant is, from their join ticket (or 'anonymous' for open meetings without one). */
export interface Identity {
  kind: ParticipantKind;
  userId: string | null;
  orgId: string | null;
  joinMethod: 'ticket' | 'link';
  /** Skips the waiting room. */
  bypassLobby: boolean;
  /** Role granted by the ticket (organizer = host, co-host = cohost). */
  ticketRole: Role | null;
}

export const ANONYMOUS: Identity = { kind: 'anonymous', userId: null, orgId: null, joinMethod: 'link', bypassLobby: false, ticketRole: null };

export class Participant {
  /** participant_id: stays the same when the same user rejoins this session. */
  readonly id: string;
  readonly resumeToken = randomUUID();
  readonly joinedAt = Date.now();
  role: Role = 'participant';
  micMuted = false;
  cameraOff = false;
  screenSharing = false;
  handRaised = false;
  streams: PublishedStream[] = [];
  /** The publisher connection is up on the media server; only then can others subscribe to it. */
  mediaUp = false;
  /**
   * Muted or stopped by a host on the media server; lifted when the participant turns it back on (or, for
   * the screen, shares again). A moderated screen isn't forwarded to anyone (Meeting.syncSubscriptions).
   */
  moderated = { audio: false, video: false, screen: false };
  /** While self-unmute is off: a host asked this person to unmute, so they may (see moderation.mayUnmute). */
  unmuteAllowed = false;
  /** A host or co-host turned off this person's chat (see Meeting.setChatBlocked). Never true for hosts and co-hosts. */
  chatBlocked = false;
  /** When a host last asked them to turn their camera on: repeat asks inside the cooldown are dropped. */
  lastVideoAskAt = 0;
  /** When a host last asked them to unmute: repeat prompts inside the cooldown are dropped. */
  lastUnmuteAskAt = 0;

  client: ClientConnection | null = null;
  media: MediaResources | null = null;
  sub: SubscriptionState = Participant.freshSubscription();
  /** Their socket dropped and their seat and media are kept until this timer fires (see Meeting.markAway). */
  away: NodeJS.Timeout | null = null;
  /** Their camera is sent in several sizes (their app turned on simulcast; seen in the offer). */
  simulcast = false;
  /** Camera quality this participant asked to receive from others (simulcast), by their participant id. */
  videoQuality = new Map<string, VideoQuality>();
  /** Camera quality for everyone not in videoQuality (set-video-quality '*'); null = the media server's default (the top layer). */
  defaultQuality: VideoQuality | null = null;

  /** The socket currently carrying this participant (connection_id in Insights). */
  connectionId: string | null = null;
  /** Throttles media.slow_link events. */
  lastSlowLinkAt = 0;
  /** Client info was recorded for this connection. */
  clientInfoSent = false;

  constructor(
    public displayName: string,
    readonly identity: Identity = ANONYMOUS,
    id?: string,
  ) {
    this.id = id ?? randomUUID();
  }

  static freshSubscription(): SubscriptionState {
    return { current: new Set(), mids: new Map(), lastStreams: [], offered: null, restart: false, busy: false, dirty: false, queuedOffer: null, retries: 0 };
  }

  info(): ParticipantInfo {
    return {
      id: this.id,
      displayName: this.displayName,
      role: this.role,
      joinedAt: this.joinedAt,
      micMuted: this.micMuted,
      cameraOff: this.cameraOff,
      screenSharing: this.screenSharing,
      handRaised: this.handRaised,
      reconnecting: this.away !== null,
      streams: this.streams,
      // Only when true, to keep messages small: absent means false.
      ...(this.unmuteAllowed ? { unmuteAllowed: true } : {}),
      ...(this.chatBlocked ? { chatBlocked: true } : {}),
    };
  }

  streamMid(source: PublishedStream['source']): string | undefined {
    return this.streams.find((s) => s.source === source)?.mid;
  }
}
