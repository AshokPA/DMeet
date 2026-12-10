/**
 * Stores what the DMeet server reports: raw events in rtc_events, quality samples in quality_samples,
 * and the current picture in rtc_sessions, session_participants and participant_connections.
 */
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { ParticipantJoinedData, QualitySample, RtcEventRecord, SessionEndReason } from '@dmeet/contracts';
import { meetings, participantConnections, qualitySamples, rtcEvents, rtcSessions, sessionParticipants, type Db } from '@dmeet/db';

const d = (ms: number) => new Date(ms);
const str = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 400) : null);

/** Browser and OS from a user agent, enough for Insights (no extra library). */
export function parseUserAgent(ua: string | null | undefined): { browser: string | null; os: string | null } {
  if (!ua) return { browser: null, os: null };
  const browser = /Edg\/(\d+)/.exec(ua)?.[1]
    ? `Edge ${/Edg\/(\d+)/.exec(ua)![1]}`
    : /OPR\/(\d+)/.exec(ua)
      ? `Opera ${/OPR\/(\d+)/.exec(ua)![1]}`
      : /Firefox\/(\d+)/.exec(ua)
        ? `Firefox ${/Firefox\/(\d+)/.exec(ua)![1]}`
        : /Chrome\/(\d+)/.exec(ua)
          ? `Chrome ${/Chrome\/(\d+)/.exec(ua)![1]}`
          : /Version\/(\d+).*Safari/.exec(ua)
            ? `Safari ${/Version\/(\d+)/.exec(ua)![1]}`
            : /DMeet|okhttp|ReactNative/i.test(ua)
              ? 'DMeet app'
              : null;
  const os = /Windows NT 10/.test(ua)
    ? 'Windows'
    : /Android (\d+)/.exec(ua)
      ? `Android ${/Android (\d+)/.exec(ua)![1]}`
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  return { browser, os };
}

/**
 * An instant meeting's link ends with the meeting: when the host ends it or everyone has left. A server
 * restart, a lost media server or an error doesn't end it, so people can come back.
 */
export function instantEndStatus(reason: SessionEndReason | string | null): 'ended' | 'scheduled' {
  return reason === 'host_ended' || reason === 'all_left' ? 'ended' : 'scheduled';
}

/** An instant meeting whose link just ended: the caller leaves a tombstone, so the DMeet server refuses it. */
export interface EndedMeeting {
  meetingId: string;
  code: string;
}

export async function ingestBatch(db: Db, log: Logger, batch: RtcEventRecord[]): Promise<{ sessions: Set<string>; ended: Set<string>; endedMeetings: EndedMeeting[] }> {
  const sessions = new Set<string>();
  const ended = new Set<string>();
  const endedMeetings: EndedMeeting[] = [];
  const known = new Set<string>();

  /** Rows that reference a session need it to exist (session.started may have been lost). */
  const ensureSession = async (e: RtcEventRecord) => {
    if (!e.sessionId || known.has(e.sessionId)) return;
    await db
      .insert(rtcSessions)
      .values({ id: e.sessionId, code: e.code ?? '', startedAt: d(e.at), realtimeNode: e.node })
      .onConflictDoNothing();
    known.add(e.sessionId);
  };

  const quality: (typeof qualitySamples.$inferInsert)[] = [];
  const raw: (typeof rtcEvents.$inferInsert)[] = [];

  for (const e of batch) {
    try {
      if (e.sessionId) sessions.add(e.sessionId);
      const data = e.data ?? {};
      if (e.type === 'quality.sample') {
        const q = data as unknown as QualitySample;
        if (e.sessionId && e.participantId) {
          quality.push({
            rtcSessionId: e.sessionId,
            participantId: e.participantId,
            connectionId: e.connectionId ?? null,
            remoteParticipantId: q.remoteParticipantId && /^[0-9a-f-]{36}$/.test(q.remoteParticipantId) ? q.remoteParticipantId : null,
            windowStart: d(q.at || e.at),
            windowSec: q.windowSec || 10,
            direction: q.direction,
            media: q.media,
            bitrateKbps: q.bitrateKbps ?? null,
            packetLossPct: q.packetLossPct ?? null,
            jitterMs: q.jitterMs ?? null,
            rttMs: q.rttMs ?? null,
            fps: q.fps ?? null,
            width: q.width ?? null,
            height: q.height ?? null,
            freezeCount: q.freezeCount ?? null,
            freezeMs: q.freezeMs ?? null,
            concealmentPct: q.concealmentPct ?? null,
            qualityLimitation: q.qualityLimitation ?? null,
            availableOutKbps: q.availableOutKbps ?? null,
          });
        }
        continue;
      }

      raw.push({
        id: e.id,
        rtcSessionId: e.sessionId,
        orgId: typeof data.orgId === 'string' ? data.orgId : null,
        occurredAt: d(e.at),
        clientAt: e.clientAt ? d(e.clientAt) : null,
        source: e.source,
        type: e.type,
        severity: e.severity,
        participantId: e.participantId ?? null,
        connectionId: e.connectionId ?? null,
        targetParticipantId: e.targetParticipantId ?? null,
        node: e.node,
        payload: data,
      });

      switch (e.type) {
        case 'session.started': {
          await db
            .insert(rtcSessions)
            .values({
              id: e.sessionId!,
              orgId: str(data.orgId),
              meetingId: str(data.meetingId),
              code: e.code ?? String(data.code ?? ''),
              title: str(data.title),
              realtimeNode: e.node,
              mediaRoom: data.mediaRoom != null ? String(data.mediaRoom) : null,
              startedAt: d(e.at),
              effectiveSettings: (data.settings as Record<string, unknown>) ?? null,
            })
            .onConflictDoUpdate({
              target: rtcSessions.id,
              set: {
                orgId: str(data.orgId),
                meetingId: str(data.meetingId),
                title: str(data.title),
                mediaRoom: data.mediaRoom != null ? String(data.mediaRoom) : null,
                startedAt: d(e.at),
              },
            });
          known.add(e.sessionId!);
          if (typeof data.meetingId === 'string')
            await db
              .update(meetings)
              .set({ status: 'live' })
              // An instant meeting that ended stays ended (a join in the second before its tombstone can't revive it).
              .where(and(eq(meetings.id, data.meetingId), sql`${meetings.status} <> 'cancelled'`, sql`not (${meetings.type} = 'instant' and ${meetings.status} = 'ended')`));
          break;
        }
        case 'session.ended': {
          await ensureSession(e);
          const [row] = await db
            .update(rtcSessions)
            .set({ endedAt: d(e.at), endReason: str(data.reason) })
            .where(eq(rtcSessions.id, e.sessionId!))
            .returning();
          if (row?.meetingId) {
            const m = await db.query.meetings.findFirst({ where: eq(meetings.id, row.meetingId), columns: { type: true, status: true, code: true } });
            if (m && m.status !== 'cancelled') {
              const status = m.type === 'instant' ? instantEndStatus(row.endReason) : 'scheduled';
              // updated_at moves only when the link ends, so the incremental policy resync can repair a lost tombstone.
              await db
                .update(meetings)
                .set(status === 'ended' ? { status, updatedAt: new Date() } : { status })
                .where(eq(meetings.id, row.meetingId));
              if (status === 'ended') endedMeetings.push({ meetingId: row.meetingId, code: m.code });
            }
          }
          ended.add(e.sessionId!);
          break;
        }
        case 'participant.waiting':
        case 'participant.joined': {
          await ensureSession(e);
          const j = data as unknown as ParticipantJoinedData;
          const base = {
            id: e.participantId!,
            rtcSessionId: e.sessionId!,
            orgId: j.orgId ?? null,
            kind: j.kind ?? 'anonymous',
            userId: j.userId ?? null,
            displayName: (j.name ?? 'Someone').slice(0, 80),
            roleAtJoin: j.role ?? 'participant',
            finalRole: j.role ?? 'participant',
            joinMethod: j.joinMethod ?? null,
          };
          if (e.type === 'participant.waiting') {
            await db
              .insert(sessionParticipants)
              .values({ ...base, waitingSince: d(e.at) })
              .onConflictDoUpdate({ target: sessionParticipants.id, set: { waitingSince: d(e.at) } });
          } else {
            await db
              .insert(sessionParticipants)
              .values({ ...base, firstJoinedAt: d(e.at) })
              .onConflictDoUpdate({
                target: sessionParticipants.id,
                set: {
                  displayName: base.displayName,
                  finalRole: base.finalRole,
                  firstJoinedAt: sql`coalesce(${sessionParticipants.firstJoinedAt}, ${d(e.at).toISOString()}::timestamptz)`,
                  rejoinCount: sql`case when ${sessionParticipants.firstJoinedAt} is null then ${sessionParticipants.rejoinCount} else ${sessionParticipants.rejoinCount} + 1 end`,
                },
              });
          }
          break;
        }
        case 'participant.admitted':
          if (e.targetParticipantId)
            await db
              .update(sessionParticipants)
              .set({ admittedAt: d(e.at) })
              .where(eq(sessionParticipants.id, e.targetParticipantId));
          break;
        case 'participant.denied':
          if (e.targetParticipantId)
            await db
              .update(sessionParticipants)
              .set({ leaveReason: 'denied_entry', lastLeftAt: d(e.at) })
              .where(eq(sessionParticipants.id, e.targetParticipantId));
          break;
        case 'participant.left':
          if (e.participantId)
            await db
              .update(sessionParticipants)
              .set({ lastLeftAt: d(e.at) })
              .where(eq(sessionParticipants.id, e.participantId));
          break;
        case 'participant.role_changed':
          if (e.participantId && typeof data.role === 'string')
            await db.update(sessionParticipants).set({ finalRole: data.role }).where(eq(sessionParticipants.id, e.participantId));
          break;
        case 'connection.opened': {
          if (!e.connectionId || !e.participantId) break;
          await ensureSession(e);
          const ua = str(data.userAgent);
          const { browser, os } = parseUserAgent(ua);
          await db
            .insert(participantConnections)
            .values({
              id: e.connectionId,
              participantId: e.participantId,
              rtcSessionId: e.sessionId!,
              realtimeNode: e.node,
              openedAt: d(e.at),
              userAgent: ua,
              browser,
              os,
              ipHash: str(data.ipHash),
            })
            .onConflictDoNothing();
          await db
            .update(sessionParticipants)
            .set({ connectionCount: sql`${sessionParticipants.connectionCount} + 1` })
            .where(eq(sessionParticipants.id, e.participantId));
          break;
        }
        case 'connection.closed':
          if (e.connectionId)
            await db
              .update(participantConnections)
              .set({ closedAt: d(e.at), closeCode: typeof data.code === 'number' ? data.code : null, closeReason: str(data.reason) })
              .where(eq(participantConnections.id, e.connectionId));
          break;
        case 'connection.client_info':
          if (e.connectionId)
            await db
              .update(participantConnections)
              .set({
                sdkVersion: str(data.sdkVersion),
                platform: str(data.platform),
                networkType: str(data.networkType),
                ...(str(data.userAgent) ? parseUserAgent(str(data.userAgent)) : {}),
              })
              .where(eq(participantConnections.id, e.connectionId));
          break;
        case 'client.selected_path':
          if (e.connectionId)
            await db
              .update(participantConnections)
              .set({ iceLocalType: str(data.localType), iceRemoteType: str(data.remoteType), iceProtocol: str(data.protocol), relayProtocol: str(data.relayProtocol) })
              .where(eq(participantConnections.id, e.connectionId));
          break;
        case 'realtime.node_started': {
          // The node restarted (or crashed): sessions it still had open are over.
          const open = await db
            .update(rtcSessions)
            .set({ endedAt: d(e.at), endReason: 'server_restart' })
            .where(and(eq(rtcSessions.realtimeNode, e.node), isNull(rtcSessions.endedAt), lt(rtcSessions.startedAt, d(e.at))))
            .returning({ id: rtcSessions.id });
          for (const s of open) ended.add(s.id);
          break;
        }
      }
    } catch (err) {
      log.error({ err, type: e.type, session: e.sessionId }, 'could not store an event');
    }
  }

  // Bulk inserts last: projection rows above may be needed by foreign keys.
  for (const e of batch) if (e.sessionId && e.type !== 'quality.sample') await ensureSession(e);
  if (raw.length) await db.insert(rtcEvents).values(raw).onConflictDoNothing();
  if (quality.length) await db.insert(qualitySamples).values(quality);
  for (const id of sessions) await db.update(rtcSessions).set({ lastEventAt: new Date() }).where(eq(rtcSessions.id, id));
  return { sessions, ended, endedMeetings };
}
