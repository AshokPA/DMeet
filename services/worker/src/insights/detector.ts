/**
 * Meeting Insights detector (docs/backend/plan.md §10.6). Pure: events and quality samples in,
 * participant summaries, incidents and a health score out. Run live (a few seconds behind) and
 * again when the session ends; results replace the previous run's.
 */
import type { Confidence, IncidentCause, IncidentType, LeaveReason, QualitySummary, RtcRole, RtcSeverity } from '@dmeet/contracts';

export interface DetectorEvent {
  id: string;
  type: string;
  at: number;
  source?: string;
  participantId?: string | null;
  targetParticipantId?: string | null;
  data?: Record<string, unknown>;
}

export interface DetectorSample {
  participantId: string;
  at: number;
  windowSec: number;
  direction: 'send' | 'recv';
  media: 'audio' | 'video' | 'screen';
  packetLossPct?: number | null;
  jitterMs?: number | null;
  rttMs?: number | null;
  bitrateKbps?: number | null;
  fps?: number | null;
  freezeMs?: number | null;
  concealmentPct?: number | null;
  qualityLimitation?: string | null;
}

export interface DetectorInput {
  session: { startedAt: number; endedAt: number | null; endReason: string | null };
  events: DetectorEvent[];
  samples: DetectorSample[];
  /** Now, for sessions still running. */
  now: number;
}

export interface ParticipantResult {
  id: string;
  displayName: string;
  firstJoinedAt: number | null;
  lastLeftAt: number | null;
  totalDurationSec: number;
  leaveReason: LeaveReason | null;
  connectionCount: number;
  rejoinCount: number;
  finalRole: RtcRole | null;
  quality: QualitySummary;
  hadIncident: boolean;
}

export interface IncidentResult {
  type: IncidentType;
  severity: RtcSeverity;
  cause: IncidentCause;
  confidence: Confidence;
  startedAt: number;
  endedAt: number | null;
  affected: string[];
  related: string | null;
  triggerEventId: string | null;
  summary: string;
  params: Record<string, string | number>;
  evidence: Record<string, unknown>;
}

export interface DetectorResult {
  participants: ParticipantResult[];
  peakParticipants: number;
  totalParticipants: number;
  incidents: IncidentResult[];
  healthScore: number;
}

// Starting thresholds (plan §10.4); tune with real data.
export const POOR = { lossPct: 10, jitterMs: 30, rttMs: 500, concealmentPct: 7, minFps: 10, freezeMs: 3000, minSpanSec: 30 };
const MASS_WINDOW_MS = 10_000;
const LOOKBACK_MS = 60_000;
const LOAD_WINDOW_MS = 30_000;

const DROP_CODES_NORMAL = new Set([1000, 4001]);

function isPoor(s: DetectorSample): boolean {
  if ((s.packetLossPct ?? 0) > POOR.lossPct) return true;
  if ((s.rttMs ?? 0) > POOR.rttMs) return true;
  if (s.media === 'audio' && ((s.jitterMs ?? 0) > POOR.jitterMs || (s.concealmentPct ?? 0) > POOR.concealmentPct)) return true;
  if (s.media !== 'audio' && s.direction === 'recv' && ((s.freezeMs ?? 0) > POOR.freezeMs || (s.fps != null && s.fps > 0 && s.fps < POOR.minFps))) return true;
  return false;
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const max = (xs: number[]) => (xs.length ? Math.round(Math.max(...xs) * 10) / 10 : null);
const nums = (xs: (number | null | undefined)[]) => xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));

export function analyzeSession(input: DetectorInput): DetectorResult {
  const events = [...input.events].sort((a, b) => a.at - b.at);
  const end = input.session.endedAt ?? input.now;
  const names = new Map<string, string>();
  const incidents: IncidentResult[] = [];
  const nameOf = (id: string | null | undefined) => (id ? (names.get(id) ?? 'Someone') : 'Someone');

  // ---------------------------------------------------------------- presence
  interface Track {
    stints: [number, number | null][];
    firstJoinedAt: number | null;
    lastLeftAt: number | null;
    lastLeave: DetectorEvent | null;
    released: boolean;
    connections: number;
    rejoins: number;
    role: RtcRole | null;
    denied: boolean;
  }
  const tracks = new Map<string, Track>();
  const track = (id: string) => {
    let t = tracks.get(id);
    if (!t) {
      t = { stints: [], firstJoinedAt: null, lastLeftAt: null, lastLeave: null, released: false, connections: 0, rejoins: 0, role: null, denied: false };
      tracks.set(id, t);
    }
    return t;
  };
  const open = (t: Track) => t.stints.at(-1)?.[1] === null;
  let present = 0;
  let peak = 0;

  for (const e of events) {
    const pid = e.participantId ?? undefined;
    if (e.type === 'participant.joined' || e.type === 'participant.waiting') {
      const name = e.data?.name;
      if (pid && typeof name === 'string') names.set(pid, name);
    }
    if (!pid && e.type !== 'participant.admitted' && e.type !== 'participant.denied') continue;
    switch (e.type) {
      case 'participant.joined':
      case 'participant.resumed': {
        const t = track(pid!);
        if (e.type === 'participant.joined' && typeof e.data?.role === 'string') t.role = e.data.role as RtcRole;
        if (t.firstJoinedAt === null) t.firstJoinedAt = e.at;
        else t.rejoins++;
        if (!open(t)) {
          t.stints.push([e.at, null]);
          present++;
        }
        t.released = false;
        t.lastLeave = null;
        peak = Math.max(peak, present);
        break;
      }
      case 'participant.left': {
        const t = track(pid!);
        if (open(t)) {
          t.stints.at(-1)![1] = e.at;
          present--;
        }
        t.lastLeftAt = e.at;
        t.lastLeave = e;
        break;
      }
      case 'participant.seat_released':
        track(pid!).released = true;
        break;
      case 'participant.role_changed':
        if (typeof e.data?.role === 'string') track(pid!).role = e.data.role as RtcRole;
        break;
      case 'connection.opened':
        track(pid!).connections++;
        break;
      case 'participant.denied':
        if (e.targetParticipantId) track(e.targetParticipantId).denied = true;
        break;
    }
  }

  // ---------------------------------------------------------------- drops and mass disconnects
  const drops = events.filter((e) => e.type === 'participant.left' && e.data?.reason === 'disconnected' && e.participantId);
  const closeCode = (e: DetectorEvent) => (typeof e.data?.closeCode === 'number' ? (e.data.closeCode as number) : null);
  const closeReason = (e: DetectorEvent) => String(e.data?.closeReason ?? '');
  const isServerClose = (e: DetectorEvent) => (closeCode(e) === 1012 || /server shutting down|restarting/i.test(closeReason(e))) && !/media server/i.test(closeReason(e));
  const presentAt = (at: number) => [...tracks.values()].filter((t) => t.stints.some(([s, f]) => s <= at && (f === null || f >= at - 1))).length;
  const handled = new Set<string>();

  for (const d of drops) {
    if (handled.has(d.id)) continue;
    const cluster = drops.filter((o) => Math.abs(o.at - d.at) <= MASS_WINDOW_MS);
    const before = Math.max(presentAt(d.at - 1), cluster.length);
    if (cluster.length >= 2 && cluster.length * 2 >= before) {
      cluster.forEach((o) => handled.add(o.id));
      const windowEvents = events.filter((e) => e.at >= d.at - 15_000 && e.at <= d.at + MASS_WINDOW_MS);
      const mediaDown = windowEvents.some((e) => e.type === 'media_server.disconnected') || windowEvents.filter((e) => e.type === 'media.session_lost').length >= 2;
      const serverDown = windowEvents.some((e) => e.type === 'realtime.node_stopping' || e.type === 'realtime.node_started') || cluster.some(isServerClose);
      const cause: IncidentCause = mediaDown ? 'media_server' : serverDown ? 'server_restart' : 'signaling_server';
      incidents.push({
        type: 'mass_disconnect',
        severity: 'error',
        cause,
        confidence: serverDown || mediaDown ? 'high' : 'medium',
        startedAt: cluster[0]!.at,
        endedAt: cluster.at(-1)!.at,
        affected: [...new Set(cluster.map((o) => o.participantId!))],
        related: null,
        triggerEventId: d.id,
        summary: `${cluster.length} of ${before} people disconnected within ${Math.round(MASS_WINDOW_MS / 1000)} seconds (${cause.replace('_', ' ')}).`,
        params: { count: cluster.length, total: before },
        evidence: { eventIds: cluster.map((o) => o.id), closeCodes: cluster.map(closeCode) },
      });
    }
  }

  for (const d of drops) {
    if (handled.has(d.id)) continue;
    const pid = d.participantId!;
    const code = closeCode(d);
    if (code === 1001 && !isServerClose(d)) continue; // tab or app closed: a normal way to leave, not a failure
    if (code !== null && DROP_CODES_NORMAL.has(code)) continue;
    const resumed = events.some((e) => e.type === 'participant.resumed' && e.participantId === pid && e.at > d.at && e.at - d.at < 60_000);
    let cause: IncidentCause = 'client_network';
    let confidence: Confidence = 'medium';
    const evidence: Record<string, unknown> = { closeCode: code, closeReason: closeReason(d) || null };
    if (code === 1011 || /media session lost/i.test(closeReason(d))) {
      cause = 'media_server';
    } else if (isServerClose(d)) {
      cause = 'server_restart';
      confidence = 'high';
    } else {
      const before = input.samples.filter((s) => s.participantId === pid && s.at >= d.at - LOOKBACK_MS && s.at <= d.at);
      const earlier = input.samples.filter((s) => s.participantId === pid && s.at < d.at - LOOKBACK_MS && s.direction === 'recv');
      const poor = before.filter(isPoor);
      const recentBitrate = avg(nums(before.filter((s) => s.direction === 'recv').map((s) => s.bitrateKbps)));
      const earlierBitrate = avg(nums(earlier.map((s) => s.bitrateKbps)));
      const bitrateDrop = recentBitrate !== null && earlierBitrate !== null && earlierBitrate > 0 && recentBitrate < earlierBitrate * 0.4;
      if (poor.length || bitrateDrop) {
        confidence = 'high';
        evidence.maxLossPct = max(nums(before.map((s) => s.packetLossPct)));
        evidence.maxRttMs = max(nums(before.map((s) => s.rttMs)));
        if (bitrateDrop) evidence.bitrateDrop = { from: earlierBitrate, to: recentBitrate };
      }
    }
    incidents.push({
      type: 'participant_drop',
      severity: resumed ? 'warning' : 'error',
      cause,
      confidence,
      startedAt: d.at,
      endedAt: resumed ? (events.find((e) => e.type === 'participant.resumed' && e.participantId === pid && e.at > d.at)?.at ?? null) : null,
      affected: [pid],
      related: null,
      triggerEventId: d.id,
      summary: `${nameOf(pid)} ${resumed ? 'dropped and reconnected' : 'lost the connection'}${code ? ` (close code ${code})` : ''}.`,
      params: { name: nameOf(pid), ...(code ? { closeCode: code } : {}), resumed: resumed ? 1 : 0 },
      evidence,
    });
  }

  // ---------------------------------------------------------------- failures reported by the server or the app
  for (const e of events) {
    const pid = e.participantId ?? null;
    if (e.type === 'participant.join_failed') {
      const code = String(e.data?.code ?? '');
      const cause: IncidentCause =
        code === 'media-server-error' ? 'media_server' : ['meeting-locked', 'forbidden', 'denied', 'meeting-ended'].includes(code) ? 'host_action' : 'unknown';
      const name = String(e.data?.name ?? 'Someone');
      incidents.push(
        simple(
          e,
          cause === 'host_action' ? 'host_action' : 'join_failure',
          cause === 'host_action' ? 'info' : 'error',
          cause,
          cause === 'unknown' ? 'low' : 'high',
          [],
          `${name} could not join: ${String(e.data?.message ?? code)}`,
          { name, code },
        ),
      );
    } else if (e.type === 'client.media_error') {
      const errName = String(e.data?.name ?? '');
      const code = String(e.data?.code ?? '');
      const cause: IncidentCause =
        errName === 'NotAllowedError' || code === 'media-permission-denied'
          ? 'permission_denied'
          : errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError'
            ? 'device_in_use'
            : errName === 'NotFoundError' || code === 'media-device-not-found'
              ? 'device_missing'
              : 'unknown';
      incidents.push(
        simple(
          e,
          'device_error',
          'warning',
          cause,
          cause === 'unknown' ? 'low' : 'high',
          pid ? [pid] : [],
          `${nameOf(pid)}'s ${String(e.data?.device ?? 'device')} could not start (${errName || code}).`,
          { name: nameOf(pid), device: String(e.data?.device ?? '') },
        ),
      );
    } else if (e.type === 'client.ice_failed') {
      const local = String(e.data?.localCandidateType ?? '');
      const hasTurn = e.data?.hasTurn !== false;
      const cause: IncidentCause = local === 'relay' ? 'turn_server' : 'firewall_needs_turn';
      incidents.push(
        simple(
          e,
          'media_failure',
          'error',
          cause,
          hasTurn && local !== 'relay' ? 'medium' : 'high',
          pid ? [pid] : [],
          `${nameOf(pid)}'s media connection failed (${String(e.data?.target ?? 'media')}).`,
          { name: nameOf(pid) },
        ),
      );
    } else if (e.type === 'media.subscribe_failed' || e.type === 'media.publish_failed') {
      incidents.push(
        simple(
          e,
          'media_failure',
          'error',
          'media_server',
          'medium',
          pid ? [pid] : [],
          `The media server could not ${e.type === 'media.publish_failed' ? 'take' : 'send'} ${nameOf(pid)}'s media.`,
          { name: nameOf(pid) },
        ),
      );
    } else if (e.type === 'participant.removed') {
      const target = e.targetParticipantId ?? null;
      incidents.push({
        ...simple(e, 'host_action', 'info', 'host_action', 'high', target ? [target] : [], `${nameOf(pid)} removed ${nameOf(target)}.`, { name: nameOf(target), by: nameOf(pid) }),
        related: pid,
      });
    }
  }

  // ---------------------------------------------------------------- poor quality lasting 30 seconds or more
  const byParticipant = new Map<string, DetectorSample[]>();
  for (const s of input.samples) byParticipant.set(s.participantId, [...(byParticipant.get(s.participantId) ?? []), s]);
  const poorSeconds = new Map<string, number>();
  for (const [pid, samples] of byParticipant) {
    const windows = [...new Map(samples.map((s) => [s.at, samples.filter((o) => o.at === s.at)])).entries()].sort((a, b) => a[0] - b[0]);
    let span: { start: number; end: number; samples: DetectorSample[] } | null = null;
    const flush = () => {
      if (!span) return;
      const seconds = (span.end - span.start) / 1000;
      poorSeconds.set(pid, (poorSeconds.get(pid) ?? 0) + seconds);
      if (seconds >= POOR.minSpanSec) incidents.push(poorQualityIncident(pid, span, events, nameOf));
      span = null;
    };
    for (const [at, group] of windows) {
      const bad = group.filter(isPoor);
      const windowSec = Math.max(...group.map((g) => g.windowSec));
      if (bad.length) {
        if (span && at - span.end <= windowSec * 1000 * 1.5) {
          span.end = at + windowSec * 1000;
          span.samples.push(...bad);
        } else {
          flush();
          span = { start: at, end: at + windowSec * 1000, samples: [...bad] };
        }
      } else flush();
    }
    flush();
  }

  // ---------------------------------------------------------------- participant results
  const affected = new Set(incidents.filter((i) => i.type !== 'host_action').flatMap((i) => i.affected));
  const relay = new Set(events.filter((e) => e.type === 'client.selected_path' && e.data?.localType === 'relay' && e.participantId).map((e) => e.participantId!));
  const participants: ParticipantResult[] = [...tracks.entries()]
    .filter(([, t]) => t.firstJoinedAt !== null || t.denied)
    .map(([id, t]) => {
      const total = t.stints.reduce((sum, [s, f]) => sum + ((f ?? end) - s), 0);
      const samples = byParticipant.get(id) ?? [];
      return {
        id,
        displayName: names.get(id) ?? 'Someone',
        firstJoinedAt: t.firstJoinedAt,
        lastLeftAt: open(t) ? (input.session.endedAt ?? null) : t.lastLeftAt,
        totalDurationSec: Math.round(total / 1000),
        leaveReason: leaveReason(t, input, events, open(t)),
        connectionCount: t.connections,
        rejoinCount: t.rejoins,
        finalRole: t.role,
        quality: {
          samples: samples.length,
          avgLossPct: avg(nums(samples.map((s) => s.packetLossPct))),
          maxLossPct: max(nums(samples.map((s) => s.packetLossPct))),
          avgRttMs: avg(nums(samples.map((s) => s.rttMs))),
          maxRttMs: max(nums(samples.map((s) => s.rttMs))),
          avgJitterMs: avg(nums(samples.map((s) => s.jitterMs))),
          poorSeconds: Math.round(poorSeconds.get(id) ?? 0),
          relayUsed: relay.has(id),
        },
        hadIncident: affected.has(id),
      };
    });

  // ---------------------------------------------------------------- health score
  let score = 100;
  for (const i of incidents) {
    if (i.type === 'host_action') continue;
    score -= i.severity === 'error' ? 15 : i.severity === 'warning' ? 7 : 0;
  }
  const attended = participants.reduce((s, p) => s + p.totalDurationSec, 0);
  const poorTotal = [...poorSeconds.values()].reduce((a, b) => a + b, 0);
  if (attended > 0) score -= Math.round(Math.min(1, poorTotal / attended) * 40);

  return {
    participants,
    peakParticipants: peak,
    totalParticipants: participants.filter((p) => p.firstJoinedAt !== null).length,
    incidents: incidents.sort((a, b) => a.startedAt - b.startedAt),
    healthScore: Math.max(0, Math.min(100, score)),
  };
}

function simple(
  e: DetectorEvent,
  type: IncidentType,
  severity: RtcSeverity,
  cause: IncidentCause,
  confidence: Confidence,
  affected: string[],
  summary: string,
  params: Record<string, string | number>,
): IncidentResult {
  return {
    type,
    severity,
    cause,
    confidence,
    startedAt: e.at,
    endedAt: null,
    affected,
    related: null,
    triggerEventId: e.id,
    summary,
    params,
    evidence: { eventId: e.id, data: e.data ?? {} },
  };
}

const LOAD_TRIGGERS = new Set(['participant.joined', 'media.screen_share_started', 'media.camera_on']);

function poorQualityIncident(
  pid: string,
  span: { start: number; end: number; samples: DetectorSample[] },
  events: DetectorEvent[],
  nameOf: (id: string | null | undefined) => string,
): IncidentResult {
  const cpu = span.samples.some((s) => s.qualityLimitation === 'cpu');
  const trigger = [...events]
    .reverse()
    .find((e) => LOAD_TRIGGERS.has(e.type) && e.participantId && e.participantId !== pid && e.at <= span.start && span.start - e.at <= LOAD_WINDOW_MS);
  const cause: IncidentCause = cpu ? 'client_cpu' : trigger ? 'load_after_join' : 'client_network';
  const seconds = Math.round((span.end - span.start) / 1000);
  const action = trigger?.type === 'media.screen_share_started' ? 'started sharing' : trigger?.type === 'media.camera_on' ? 'turned on their camera' : 'joined';
  return {
    type: 'poor_quality',
    severity: 'warning',
    cause,
    confidence: 'medium',
    startedAt: span.start,
    endedAt: span.end,
    affected: [pid],
    related: cause === 'load_after_join' ? trigger!.participantId! : null,
    triggerEventId: trigger?.id ?? null,
    summary:
      cause === 'load_after_join'
        ? `${nameOf(pid)} had poor quality for ${seconds}s, starting ${Math.round((span.start - trigger!.at) / 1000)}s after ${nameOf(trigger!.participantId)} ${action}.`
        : cause === 'client_cpu'
          ? `${nameOf(pid)}'s device was too busy (CPU) for ${seconds}s.`
          : `${nameOf(pid)} had poor network quality for ${seconds}s.`,
    params: { name: nameOf(pid), seconds, ...(trigger ? { related: nameOf(trigger.participantId), action: trigger.type } : {}) },
    evidence: {
      maxLossPct: max(nums(span.samples.map((s) => s.packetLossPct))),
      maxRttMs: max(nums(span.samples.map((s) => s.rttMs))),
      maxJitterMs: max(nums(span.samples.map((s) => s.jitterMs))),
      minFps: span.samples.some((s) => s.fps != null) ? Math.min(...nums(span.samples.map((s) => s.fps))) : null,
      limitation: cpu ? 'cpu' : null,
    },
  };
}

function leaveReason(
  t: { lastLeave: DetectorEvent | null; released: boolean; denied: boolean; firstJoinedAt: number | null },
  input: DetectorInput,
  events: DetectorEvent[],
  stillIn: boolean,
): LeaveReason | null {
  if (t.denied && t.firstJoinedAt === null) return 'denied_entry';
  if (stillIn) {
    if (input.session.endedAt === null) return 'still_in_meeting';
    if (input.session.endReason === 'host_ended') return 'host_ended';
    if (input.session.endReason === 'server_restart') return 'server_restart';
    if (input.session.endReason === 'media_server_lost') return 'media_server_failure';
    return 'unknown';
  }
  const e = t.lastLeave;
  if (!e) return null;
  const reason = e.data?.reason;
  if (reason === 'left') return 'left';
  if (reason === 'removed') return 'removed_by_host';
  const code = typeof e.data?.closeCode === 'number' ? e.data.closeCode : null;
  const why = String(e.data?.closeReason ?? '');
  if (code === 1011 || /media session lost|media server/i.test(why) || events.some((o) => o.type === 'media_server.disconnected' && Math.abs(o.at - e.at) < 15_000))
    return 'media_server_failure';
  if (code === 1012 || /server shutting down|restarting/i.test(why)) return 'server_restart';
  if (code === 1001) return 'app_closed';
  if (code === 1000 && input.session.endReason === 'host_ended') return 'host_ended';
  return 'network_lost';
}
