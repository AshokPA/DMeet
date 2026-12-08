import { asc, eq } from 'drizzle-orm';
import { DETECTOR_VERSION } from '@dmeet/contracts';
import { qualitySamples, rtcEvents, rtcSessions, sessionIncidents, sessionParticipants, type Db } from '@dmeet/db';
import { analyzeSession, type DetectorSample } from './detector.js';

/** Re-runs the detector for one session and replaces its results. */
export async function runDetector(db: Db, sessionId: string): Promise<{ incidents: number; healthScore: number } | null> {
  const session = await db.query.rtcSessions.findFirst({ where: eq(rtcSessions.id, sessionId) });
  if (!session) return null;
  const [events, samples] = await Promise.all([
    db.select().from(rtcEvents).where(eq(rtcEvents.rtcSessionId, sessionId)).orderBy(asc(rtcEvents.occurredAt)),
    db.select().from(qualitySamples).where(eq(qualitySamples.rtcSessionId, sessionId)).orderBy(asc(qualitySamples.windowStart)),
  ]);
  const result = analyzeSession({
    session: { startedAt: session.startedAt.getTime(), endedAt: session.endedAt?.getTime() ?? null, endReason: session.endReason },
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      at: e.occurredAt.getTime(),
      source: e.source,
      participantId: e.participantId,
      targetParticipantId: e.targetParticipantId,
      data: e.payload,
    })),
    samples: samples.map((s): DetectorSample => ({
      participantId: s.participantId,
      at: s.windowStart.getTime(),
      windowSec: s.windowSec,
      direction: s.direction as DetectorSample['direction'],
      media: s.media as DetectorSample['media'],
      packetLossPct: s.packetLossPct,
      jitterMs: s.jitterMs,
      rttMs: s.rttMs,
      bitrateKbps: s.bitrateKbps,
      fps: s.fps,
      freezeMs: s.freezeMs,
      concealmentPct: s.concealmentPct,
      qualityLimitation: s.qualityLimitation,
    })),
    now: Date.now(),
  });

  await db.transaction(async (tx) => {
    await tx.delete(sessionIncidents).where(eq(sessionIncidents.rtcSessionId, sessionId));
    if (result.incidents.length) {
      await tx.insert(sessionIncidents).values(
        result.incidents.map((i) => ({
          rtcSessionId: sessionId,
          orgId: session.orgId,
          type: i.type,
          severity: i.severity,
          cause: i.cause,
          confidence: i.confidence,
          startedAt: new Date(i.startedAt),
          endedAt: i.endedAt ? new Date(i.endedAt) : null,
          affectedParticipantIds: i.affected.filter((id) => /^[0-9a-f-]{36}$/.test(id)),
          relatedParticipantId: i.related && /^[0-9a-f-]{36}$/.test(i.related) ? i.related : null,
          triggerEventId: i.triggerEventId && /^[0-9a-f-]{36}$/.test(i.triggerEventId) ? i.triggerEventId : null,
          summary: i.summary,
          params: i.params,
          evidence: i.evidence,
          detectorVersion: DETECTOR_VERSION,
        })),
      );
    }
    for (const p of result.participants) {
      await tx
        .update(sessionParticipants)
        .set({
          totalDurationSec: p.totalDurationSec,
          leaveReason: p.leaveReason,
          rejoinCount: p.rejoinCount,
          qualitySummary: p.quality as unknown as Record<string, unknown>,
          hadIncident: p.hadIncident,
          ...(p.lastLeftAt ? { lastLeftAt: new Date(p.lastLeftAt) } : {}),
          ...(p.finalRole ? { finalRole: p.finalRole } : {}),
        })
        .where(eq(sessionParticipants.id, p.id));
    }
    await tx
      .update(rtcSessions)
      .set({ peakParticipants: result.peakParticipants, totalParticipants: result.totalParticipants, healthScore: result.healthScore })
      .where(eq(rtcSessions.id, sessionId));
  });
  return { incidents: result.incidents.length, healthScore: result.healthScore };
}
