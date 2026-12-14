import { z } from 'zod';
import type { Method } from '@dmeet/core/protocol';
import { HOST_ONLY_END, HOSTS_AND_COHOSTS_ONLY, NOT_IN_MEETING, WS_ALREADY_JOINED, WS_INVALID_PARAMS, WS_UNKNOWN_METHOD } from '@dmeet/core/errors';
import { RequestError } from '../errors.js';
import type { Meeting } from '../meetings/meeting.js';
import type { Participant } from '../meetings/participant.js';
import { lookupPolicy } from '../valkey.js';
import { admit } from './admission.js';
import type { ClientConnection } from './client-connection.js';

// ---------------------------------------------------------------- validation

const id = z.string().min(1).max(64);
const source = z.enum(['microphone', 'camera', 'screen', 'screen-audio']);
const empty = z.object({}).passthrough();
const metric = z.number().finite().min(0).max(1e7).optional();
/** A device error's id in telemetry: stored as data only, it drives no decision. */
const isErrorId = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 10000 && v <= 99999;
const clientEventTypes = ['client.media_error', 'client.ice_state', 'client.connection_state', 'client.ice_failed', 'client.selected_path', 'client.error'] as const;

const schemas = {
  join: z.object({
    meetingId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Meeting ids use letters, numbers, - and _ (max 64).'),
    displayName: z.string().trim().min(1).max(40),
    micMuted: z.boolean(),
    cameraOff: z.boolean(),
    token: z.string().max(4096).optional(),
    resumeToken: z.string().max(64).optional(),
    keepMedia: z.boolean().optional(),
  }),
  leave: empty,
  publish: z.object({
    sdp: z.string().min(1).max(200_000),
    streams: z.array(z.object({ mid: z.string().min(1).max(16), kind: z.enum(['audio', 'video']), source })).max(8),
  }),
  'subscriber-answer': z.object({ sdp: z.string().min(1).max(200_000) }),
  trickle: z.object({
    target: z.enum(['publisher', 'subscriber']),
    candidate: z
      .object({
        candidate: z.string().max(1000),
        sdpMid: z.string().max(16).nullish(),
        sdpMLineIndex: z.number().int().min(0).max(64).nullish(),
        usernameFragment: z.string().max(256).nullish(),
      })
      .nullable(),
  }),
  'set-media-state': z.object({
    micMuted: z.boolean().optional(),
    cameraOff: z.boolean().optional(),
    screenSharing: z.boolean().optional(),
  }),
  'send-chat': z.object({ text: z.string().trim().min(1).max(2000), toId: id.nullish() }),
  'set-hand': z.object({ raised: z.boolean() }),
  telemetry: z.object({
    sentAt: z.number().finite().optional(),
    client: z
      .object({ sdkVersion: z.string().max(32), platform: z.string().max(32), userAgent: z.string().max(400).optional(), networkType: z.string().max(32).optional() })
      .optional(),
    samples: z
      .array(
        z.object({
          at: z.number().finite(),
          windowSec: z.number().min(0).max(600),
          direction: z.enum(['send', 'recv']),
          media: z.enum(['audio', 'video', 'screen']),
          remoteParticipantId: z.string().max(64).nullish(),
          bitrateKbps: metric,
          packetLossPct: metric,
          jitterMs: metric,
          rttMs: metric,
          fps: metric,
          width: metric,
          height: metric,
          freezeCount: metric,
          freezeMs: metric,
          concealmentPct: metric,
          qualityLimitation: z.enum(['none', 'cpu', 'bandwidth', 'other']).optional(),
          availableOutKbps: metric,
        }),
      )
      .max(120)
      .optional(),
    events: z
      .array(
        z.object({
          type: z.enum(clientEventTypes),
          at: z.number().finite(),
          data: z
            .record(z.string().max(64), z.union([z.string().max(500), z.number(), z.boolean(), z.null()]))
            .refine((d) => d.errorId === undefined || d.errorId === null || isErrorId(d.errorId), { message: 'errorId must be a five-digit DMeet error id', path: ['errorId'] })
            .optional(),
        }),
      )
      .max(50)
      .optional(),
  }),
  'send-reaction': z.object({ emoji: z.string().min(1).max(16) }),
  'restart-ice': empty,
  'set-video-quality': z.object({ participantId: id, quality: z.enum(['low', 'medium', 'high']) }),
  'mute-participant': z.object({ participantId: id }),
  'mute-all': z.object({ selfUnmute: z.boolean().optional() }),
  'request-unmute': z.object({ participantId: id }),
  'stop-video': z.object({ participantId: id }),
  'request-video': z.object({ participantId: id }),
  'set-chat-blocked': z.object({ participantId: id, blocked: z.boolean() }),
  'lower-hand': z.object({ participantId: id }),
  'lower-all-hands': empty,
  'stop-screen-share': z.object({ participantId: id }),
  'remove-participant': z.object({ participantId: id, block: z.boolean().optional() }),
  'unblock-participant': z.object({ participantId: id }),
  'set-features': z
    .object({
      chat: z.boolean().optional(),
      reactions: z.boolean().optional(),
      screenShare: z.enum(['everyone', 'hosts']).optional(),
      selfUnmute: z.boolean().optional(),
    })
    .strict()
    .refine((f) => Object.values(f).some((v) => v !== undefined), { message: 'Change at least one feature.' }),
  'set-locked': z.object({ locked: z.boolean() }),
  'set-waiting-room': z.object({ enabled: z.boolean() }),
  admit: z.object({ participantId: id }),
  deny: z.object({ participantId: id }),
  'admit-all': empty,
  'set-spotlight': z.object({ participantId: id, on: z.boolean() }),
  'clear-spotlight': empty,
  'set-role': z.object({ participantId: id, role: z.enum(['host', 'cohost', 'participant']) }),
  'end-meeting': empty,
} satisfies Record<Method, z.ZodType>;

type Params<M extends Method> = z.infer<(typeof schemas)[M]>;

/** Whether a name is a method of the protocol. */
export const isMethod = (name: string): name is Method => Object.hasOwn(schemas, name);

// ---------------------------------------------------------------- handlers

interface Ctx {
  conn: ClientConnection;
  meeting: Meeting;
  me: Participant;
}

type Handler<M extends Method> = (ctx: Ctx, params: Params<M>) => unknown;

const ok = {};

/** Methods that need you to be in the meeting. `moderator: true` = host or co-host only. */
const handlers: { [M in Exclude<Method, 'join'>]: { moderator?: boolean; run: Handler<M> } } = {
  leave: {
    run: async ({ conn, meeting, me }) => {
      conn.detach();
      await meeting.leave(me);
      return ok;
    },
  },
  publish: { run: ({ meeting, me }, p) => meeting.publish(me, p.sdp, p.streams) },
  'subscriber-answer': {
    run: async ({ meeting, me }, p) => {
      await meeting.subscriberAnswer(me, p.sdp);
      return ok;
    },
  },
  trickle: {
    run: async ({ meeting, me }, p) => {
      await meeting.trickle(me, p.target, p.candidate);
      return ok;
    },
  },
  'set-media-state': {
    run: async ({ meeting, me }, p) => {
      await meeting.setMediaState(me, p);
      return ok;
    },
  },
  'send-chat': { run: ({ meeting, me }, p) => ({ message: meeting.sendChat(me, p.text, p.toId ?? null) }) },
  'set-hand': { run: ({ meeting, me }, p) => (meeting.setHand(me, p.raised), ok) },
  'send-reaction': { run: ({ meeting, me }, p) => (meeting.sendReaction(me, p.emoji), ok) },
  'restart-ice': { run: ({ meeting, me }) => (meeting.restartSubscriberIce(me), ok) },
  'set-video-quality': { run: async ({ meeting, me }, p) => (await meeting.setVideoQuality(me, p.participantId, p.quality), ok) },
  telemetry: { run: ({ meeting, me }, p) => (meeting.recordTelemetry(me, p), ok) },

  'mute-participant': {
    moderator: true,
    run: async ({ meeting, me }, p) => (await meeting.muteParticipant(me, p.participantId), ok),
  },
  'mute-all': { moderator: true, run: async ({ meeting, me }, p) => (await meeting.muteAll(me, p.selfUnmute), ok) },
  'request-unmute': {
    moderator: true,
    run: ({ meeting, me }, p) => (meeting.requestUnmute(me, p.participantId), ok),
  },
  'stop-video': {
    moderator: true,
    run: async ({ meeting, me }, p) => (await meeting.stopVideo(me, p.participantId), ok),
  },
  'request-video': { moderator: true, run: ({ meeting, me }, p) => (meeting.requestVideo(me, p.participantId), ok) },
  'set-chat-blocked': { moderator: true, run: ({ meeting, me }, p) => (meeting.setChatBlocked(me, p.participantId, p.blocked), ok) },
  'lower-hand': { moderator: true, run: ({ meeting, me }, p) => (meeting.lowerHand(me, p.participantId), ok) },
  'lower-all-hands': { moderator: true, run: ({ meeting, me }) => (meeting.lowerAllHands(me), ok) },
  'stop-screen-share': {
    moderator: true,
    run: async ({ meeting, me }, p) => (await meeting.stopScreenShare(me, p.participantId), ok),
  },
  'remove-participant': {
    moderator: true,
    run: ({ meeting, me }, p) => meeting.removeByHost(me, p.participantId, p.block ?? true),
  },
  'unblock-participant': { moderator: true, run: ({ meeting, me }, p) => (meeting.unblock(me, p.participantId), ok) },
  'set-features': { moderator: true, run: async ({ meeting, me }, p) => (await meeting.setFeatures(me, p), ok) },
  'set-locked': { moderator: true, run: ({ meeting }, p) => (meeting.setLocked(p.locked), ok) },
  'set-waiting-room': { moderator: true, run: ({ meeting }, p) => (meeting.setWaitingRoom(p.enabled), ok) },
  admit: { moderator: true, run: async ({ meeting, me }, p) => (await meeting.admit(me, p.participantId), ok) },
  deny: { moderator: true, run: ({ meeting, me }, p) => (meeting.deny(me, p.participantId), ok) },
  'admit-all': { moderator: true, run: async ({ meeting, me }) => (await meeting.admitAll(me), ok) },
  'set-spotlight': { moderator: true, run: ({ meeting, me }, p) => (meeting.setSpotlight(me, p.participantId, p.on), ok) },
  'clear-spotlight': { moderator: true, run: ({ meeting, me }) => (meeting.clearSpotlight(me), ok) },

  'set-role': { run: ({ meeting, me }, p) => (meeting.setRole(me, p.participantId, p.role), ok) },
  'end-meeting': {
    run: async ({ conn, meeting, me }) => {
      if (me.role !== 'host') throw new RequestError(HOST_ONLY_END);
      conn.detach();
      await meeting.end(me);
      return ok;
    },
  },
};

export async function handleRequest(conn: ClientConnection, method: string, rawParams: unknown): Promise<unknown> {
  // The method name is in the log line (ClientConnection), not in the answer.
  if (!isMethod(method)) throw new RequestError(WS_UNKNOWN_METHOD);
  const parsed = schemas[method as Method].safeParse(rawParams);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new RequestError(WS_INVALID_PARAMS, { params: { field: (issue?.path.join('.') || 'params').slice(0, 100) }, cause: issue?.message });
  }

  if (method === 'join') {
    if (conn.meeting || conn.waitingIn) throw new RequestError(WS_ALREADY_JOINED);
    const params = parsed.data as Params<'join'>;
    const { identity, policy } = await admit(conn.registry.get(params.meetingId), params, lookupPolicy);
    const meeting = conn.registry.getOrCreate(params.meetingId);
    if (policy) meeting.applyPolicy(policy);
    return meeting.join(conn, params, identity);
  }

  const { meeting, participant: me } = conn;
  if (!meeting || !me) throw new RequestError(NOT_IN_MEETING);
  const handler = handlers[method as Exclude<Method, 'join'>] as { moderator?: boolean; run: Handler<Method> };
  if (handler.moderator && me.role !== 'host' && me.role !== 'cohost') {
    throw new RequestError(HOSTS_AND_COHOSTS_ONLY);
  }
  return handler.run({ conn, meeting, me }, parsed.data as never);
}
