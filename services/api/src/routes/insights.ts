import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  listSessionsQuery,
  type IncidentDto,
  type MeetingSettings,
  type QualityPointDto,
  type QualitySummary,
  type SessionConnectionDto,
  type SessionDetailDto,
  type SessionEventDto,
  type SessionParticipantDto,
  type SessionSummaryDto,
} from '@dmeet/contracts';
import { meetingHosts, meetings, organizations, participantConnections, qualitySamples, rtcEvents, rtcSessions, sessionIncidents, sessionParticipants, type Db } from '@dmeet/db';
import type { Deps } from '../app.js';
import { requireAuth, type AuthContext } from '../lib/auth.js';
import { COMPANY_NOT_CHOSEN, INSIGHTS_NOT_IN_ROLE, SESSION_NOT_FOUND } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { cursorText, decodeCursor, keysetCursor, olderThan, toPage } from '../lib/page.js';

/** Session detail caps: the page shows at most this many raw events and chart points. */
const EVENT_LIMIT = 3000;
const QUALITY_LIMIT = 10_000;

type SessionRow = typeof rtcSessions.$inferSelect;
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/** Meetings the user organizes or co-hosts (for "own" Insights). */
const ownMeetingIds = (db: Db, userId: string) =>
  db
    .select({ id: meetings.id })
    .from(meetings)
    .where(or(eq(meetings.ownerUserId, userId), inArray(meetings.id, db.select({ id: meetingHosts.meetingId }).from(meetingHosts).where(eq(meetingHosts.userId, userId)))));

async function canView(db: Db, auth: AuthContext, s: SessionRow): Promise<boolean> {
  if (auth.permissions.includes('platform.view')) return true;
  if (!s.orgId || s.orgId !== auth.orgId) return false;
  if (auth.permissions.includes('insights.view_all')) return true;
  if (!auth.permissions.includes('insights.view_own') || !s.meetingId) return false;
  const rows = await ownMeetingIds(db, auth.user.id);
  return rows.some((r) => r.id === s.meetingId);
}

async function summaries(db: Db, rows: SessionRow[]): Promise<SessionSummaryDto[]> {
  const ids = rows.map((s) => s.id);
  const orgIds = [...new Set(rows.map((s) => s.orgId).filter((x): x is string => !!x))];
  const [incidents, orgs] = await Promise.all([
    ids.length
      ? db
          .select({ id: sessionIncidents.rtcSessionId, n: count() })
          .from(sessionIncidents)
          .where(and(inArray(sessionIncidents.rtcSessionId, ids), sql`${sessionIncidents.type} <> 'host_action'`))
          .groupBy(sessionIncidents.rtcSessionId)
      : [],
    orgIds.length ? db.select({ id: organizations.id, name: organizations.name }).from(organizations).where(inArray(organizations.id, orgIds)) : [],
  ]);
  return rows.map((s) => {
    const end = s.endedAt ?? s.lastEventAt ?? new Date();
    return {
      id: s.id,
      code: s.code,
      title: s.title ?? s.code,
      meetingId: s.meetingId,
      orgId: s.orgId,
      orgName: orgs.find((o) => o.id === s.orgId)?.name ?? null,
      startedAt: s.startedAt.toISOString(),
      endedAt: iso(s.endedAt),
      endReason: (s.endReason as SessionSummaryDto['endReason']) ?? null,
      durationSec: Math.max(0, Math.round((end.getTime() - s.startedAt.getTime()) / 1000)),
      peakParticipants: s.peakParticipants,
      totalParticipants: s.totalParticipants,
      healthScore: s.healthScore,
      incidentCount: incidents.find((i) => i.id === s.id)?.n ?? 0,
      live: !s.endedAt,
    };
  });
}

export async function insightsRoutes(app: FastifyInstance, { db }: Deps) {
  app.get<{ Querystring: Record<string, string> }>('/insights/sessions', async (req) => {
    const auth = requireAuth(req);
    const q = parse(listSessionsQuery, req.query);
    const platform = auth.permissions.includes('platform.view');
    let scope;
    if (platform && (q.all || !auth.orgId)) scope = undefined;
    else if (!auth.orgId) throw new ApiError(COMPANY_NOT_CHOSEN);
    else if (auth.permissions.includes('insights.view_all')) scope = eq(rtcSessions.orgId, auth.orgId);
    else if (auth.permissions.includes('insights.view_own')) scope = and(eq(rtcSessions.orgId, auth.orgId), inArray(rtcSessions.meetingId, ownMeetingIds(db, auth.user.id)));
    else throw new ApiError(INSIGHTS_NOT_IN_ROLE);
    const cursor = decodeCursor(q.cursor, keysetCursor);
    const rows = await db
      .select({ s: rtcSessions, t: cursorText(rtcSessions.startedAt) })
      .from(rtcSessions)
      .where(and(scope, q.meetingId ? eq(rtcSessions.meetingId, q.meetingId) : undefined, olderThan(rtcSessions.startedAt, rtcSessions.id, cursor)))
      .orderBy(desc(rtcSessions.startedAt), desc(rtcSessions.id))
      .limit(q.limit + 1);
    return toPage(
      rows,
      q.limit,
      (shown) =>
        summaries(
          db,
          shown.map((r) => r.s),
        ),
      (r) => ({ t: r.t, id: r.s.id }),
    );
  });

  async function loadSession(req: FastifyRequest<{ Params: { id: string } }>) {
    const auth = requireAuth(req);
    if (!/^[0-9a-f-]{36}$/.test(req.params.id)) throw new ApiError(SESSION_NOT_FOUND);
    const s = await db.query.rtcSessions.findFirst({ where: eq(rtcSessions.id, req.params.id) });
    // Missing and not yours are one answer, so a guessed id doesn't reveal that a session exists.
    if (!s || !(await canView(db, auth, s))) throw new ApiError(SESSION_NOT_FOUND, { cause: s ? 'not visible' : 'missing' });
    return s;
  }

  app.get<{ Params: { id: string } }>('/insights/sessions/:id', async (req) => {
    const s = await loadSession(req);
    const [[summary], participants, connections, incidents, events, quality] = await Promise.all([
      summaries(db, [s]),
      db.select().from(sessionParticipants).where(eq(sessionParticipants.rtcSessionId, s.id)).orderBy(asc(sessionParticipants.firstJoinedAt)),
      db.select().from(participantConnections).where(eq(participantConnections.rtcSessionId, s.id)).orderBy(asc(participantConnections.openedAt)),
      db.select().from(sessionIncidents).where(eq(sessionIncidents.rtcSessionId, s.id)).orderBy(asc(sessionIncidents.startedAt)),
      db
        .select()
        .from(rtcEvents)
        .where(eq(rtcEvents.rtcSessionId, s.id))
        .orderBy(asc(rtcEvents.occurredAt))
        .limit(EVENT_LIMIT + 1),
      db
        .select({
          participantId: qualitySamples.participantId,
          direction: qualitySamples.direction,
          media: qualitySamples.media,
          at: sql<Date>`date_bin('30 seconds', ${qualitySamples.windowStart}, timestamptz '2000-01-01')`.as('at'),
          lossPct: sql<number | null>`avg(${qualitySamples.packetLossPct})::real`,
          rttMs: sql<number | null>`avg(${qualitySamples.rttMs})::real`,
          jitterMs: sql<number | null>`avg(${qualitySamples.jitterMs})::real`,
          bitrateKbps: sql<number | null>`avg(${qualitySamples.bitrateKbps})::real`,
          fps: sql<number | null>`avg(${qualitySamples.fps})::real`,
        })
        .from(qualitySamples)
        .where(eq(qualitySamples.rtcSessionId, s.id))
        .groupBy(qualitySamples.participantId, qualitySamples.direction, qualitySamples.media, sql`4`)
        .orderBy(sql`4`)
        .limit(QUALITY_LIMIT + 1),
    ]);

    const detail: SessionDetailDto = {
      session: { ...summary!, node: s.realtimeNode, mediaRoom: s.mediaRoom, settings: (s.effectiveSettings as MeetingSettings | null) ?? null },
      participants: participants.map((p): SessionParticipantDto => ({
        id: p.id,
        kind: p.kind as SessionParticipantDto['kind'],
        userId: p.userId,
        displayName: p.displayName,
        roleAtJoin: p.roleAtJoin as SessionParticipantDto['roleAtJoin'],
        finalRole: p.finalRole as SessionParticipantDto['finalRole'],
        firstJoinedAt: iso(p.firstJoinedAt),
        lastLeftAt: iso(p.lastLeftAt),
        durationSec: p.totalDurationSec,
        leaveReason: (p.leaveReason as SessionParticipantDto['leaveReason']) ?? null,
        connectionCount: p.connectionCount,
        rejoinCount: p.rejoinCount,
        waitedSec: p.waitingSince && p.admittedAt ? Math.round((p.admittedAt.getTime() - p.waitingSince.getTime()) / 1000) : null,
        quality: (p.qualitySummary as QualitySummary | null) ?? null,
        hadIncident: p.hadIncident,
      })),
      connections: connections.map((c): SessionConnectionDto => ({
        id: c.id,
        participantId: c.participantId,
        openedAt: c.openedAt.toISOString(),
        closedAt: iso(c.closedAt),
        closeCode: c.closeCode,
        closeReason: c.closeReason,
        browser: c.browser,
        os: c.os,
        platform: c.platform,
        sdkVersion: c.sdkVersion,
        networkType: c.networkType,
        iceLocalType: c.iceLocalType,
        iceProtocol: c.iceProtocol,
      })),
      incidents: incidents.map((i): IncidentDto => ({
        id: i.id,
        type: i.type as IncidentDto['type'],
        severity: i.severity as IncidentDto['severity'],
        cause: i.cause as IncidentDto['cause'],
        confidence: i.confidence as IncidentDto['confidence'],
        startedAt: i.startedAt.toISOString(),
        endedAt: iso(i.endedAt),
        affectedParticipantIds: i.affectedParticipantIds,
        relatedParticipantId: i.relatedParticipantId,
        summary: i.summary,
        params: i.params,
        evidence: i.evidence,
      })),
      truncated: { events: events.length > EVENT_LIMIT, quality: quality.length > QUALITY_LIMIT },
      events: events.slice(0, EVENT_LIMIT).map((e): SessionEventDto => ({
        id: e.id,
        at: e.occurredAt.toISOString(),
        type: e.type as SessionEventDto['type'],
        source: e.source as SessionEventDto['source'],
        severity: e.severity as SessionEventDto['severity'],
        participantId: e.participantId,
        targetParticipantId: e.targetParticipantId,
        data: e.payload,
      })),
      quality: quality.slice(0, QUALITY_LIMIT).map((q): QualityPointDto => ({
        participantId: q.participantId,
        at: new Date(q.at).toISOString(),
        direction: q.direction as QualityPointDto['direction'],
        media: q.media as QualityPointDto['media'],
        lossPct: q.lossPct,
        rttMs: q.rttMs,
        jitterMs: q.jitterMs,
        bitrateKbps: q.bitrateKbps,
        fps: q.fps,
      })),
    };
    return detail;
  });

  /** Attendance report (like Teams'), for the organizer. */
  app.get<{ Params: { id: string } }>('/insights/sessions/:id/attendance.csv', async (req, reply) => {
    const s = await loadSession(req);
    const rows = await db.select().from(sessionParticipants).where(eq(sessionParticipants.rtcSessionId, s.id)).orderBy(asc(sessionParticipants.firstJoinedAt));
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Name', 'Kind', 'Role', 'First joined', 'Last left', 'Minutes', 'Leave reason', 'Connections'].map(cell).join(','),
      ...rows.map((p) =>
        [p.displayName, p.kind, p.finalRole, iso(p.firstJoinedAt), iso(p.lastLeftAt), Math.round(p.totalDurationSec / 60), p.leaveReason, p.connectionCount].map(cell).join(','),
      ),
    ];
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="attendance-${s.code}.csv"`).send(lines.join('\r\n'));
  });
}
