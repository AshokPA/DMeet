import type { Logger } from '../logger.js';
import type { ClientEventType, ClientInfo, ClientTelemetryEvent, QualitySample, TelemetryReport, TrackSource } from '../protocol.js';
import { VERSION } from '../version.js';

export interface TelemetryOptions {
  /** Measure every this many ms. Default 10000. */
  sampleIntervalMs?: number;
  /** Send to the server every this many ms. Default 30000. */
  sendIntervalMs?: number;
}

export interface TelemetrySources {
  publisher: () => RTCPeerConnection | null;
  subscriber: () => RTCPeerConnection | null;
  /** What a publisher m-line carries. */
  publishedSource: (mid: string) => TrackSource | undefined;
  /** Who and what a subscriber m-line carries. */
  subscribedStream: (mid: string) => { participantId: string; source: TrackSource } | undefined;
  send: (report: TelemetryReport) => Promise<unknown>;
  log: Logger;
}

type Stats = Record<string, number | string | boolean | undefined>;
const MAX_EVENTS = 100;
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** What the app runs on. No DOM is needed: works in browsers, Electron and React Native. */
function clientInfo(): ClientInfo {
  const nav = (globalThis as { navigator?: { userAgent?: string; product?: string; connection?: { type?: string; effectiveType?: string } } }).navigator;
  const ua = nav?.userAgent ?? '';
  const platform = nav?.product === 'ReactNative' ? 'react-native' : /Electron\//.test(ua) ? 'electron' : 'web';
  return { sdkVersion: VERSION, platform, userAgent: ua || undefined, networkType: nav?.connection?.type ?? undefined };
}

/**
 * Connection quality and client events for Meeting Insights. Reads `getStats()` of both peer
 * connections every sample interval and sends a batch every send interval over the meeting socket.
 * Failures never affect the meeting: a report that can't be sent is dropped.
 */
export class Telemetry {
  private readonly sampleMs: number;
  private readonly sendMs: number;
  private sampleTimer: ReturnType<typeof setInterval> | null = null;
  private sendTimer: ReturnType<typeof setInterval> | null = null;
  private previous = new Map<string, Stats>();
  private previousAt = 0;
  private samples: QualitySample[] = [];
  private events: ClientTelemetryEvent[] = [];
  private sentClientInfo = false;
  private path: { publisher?: string; subscriber?: string } = {};
  private hasTurn = false;

  constructor(
    private readonly sources: TelemetrySources,
    options: TelemetryOptions = {},
  ) {
    this.sampleMs = Math.max(1000, options.sampleIntervalMs ?? 10_000);
    this.sendMs = Math.max(this.sampleMs, options.sendIntervalMs ?? 30_000);
  }

  /** Record a client event (sent with the next report; kept while not connected). */
  event(type: ClientEventType, data: Record<string, string | number | boolean | null> = {}): void {
    this.events.push({ type, at: Date.now(), data });
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  /** Start (or restart after a reconnect: a new connection sends its client info again). */
  start(iceServers: { urls: string | string[] }[]): void {
    this.stop();
    this.hasTurn = iceServers.some((s) => [s.urls].flat().some((u) => /^turns?:/.test(u)));
    this.previous.clear();
    this.previousAt = 0;
    this.sentClientInfo = false;
    this.path = {};
    this.sampleTimer = setInterval(() => void this.sample(), this.sampleMs);
    this.sendTimer = setInterval(() => void this.flush(), this.sendMs);
    void this.sample();
    // Send client info and anything recorded before joining (device errors) right away.
    setTimeout(() => void this.flush(), 1000);
  }

  stop(): void {
    if (this.sampleTimer) clearInterval(this.sampleTimer);
    if (this.sendTimer) clearInterval(this.sendTimer);
    this.sampleTimer = this.sendTimer = null;
  }

  onConnectionState(target: 'publisher' | 'subscriber', state: string): void {
    if (state === 'failed') this.event('client.ice_failed', { target, localCandidateType: this.path[target] ?? null, hasTurn: this.hasTurn });
    else this.event('client.connection_state', { target, state });
  }

  /** Send what's pending now (e.g. before leaving). */
  async flush(): Promise<void> {
    if (!this.samples.length && !this.events.length && this.sentClientInfo) return;
    const report: TelemetryReport = { sentAt: Date.now() };
    if (!this.sentClientInfo) report.client = clientInfo();
    if (this.samples.length) report.samples = this.samples.splice(0, 120);
    if (this.events.length) report.events = this.events.splice(0, 50);
    try {
      await this.sources.send(report);
      this.sentClientInfo = true;
    } catch (err) {
      // Keep events for the next try; quality samples are only useful while fresh.
      if (report.events) this.events.unshift(...report.events);
      this.sources.log.debug('telemetry not sent', err);
    }
  }

  private async sample(): Promise<void> {
    const now = Date.now();
    const windowSec = this.previousAt ? (now - this.previousAt) / 1000 : 0;
    const start = this.previousAt;
    const current = new Map<string, Stats>();
    try {
      for (const target of ['publisher', 'subscriber'] as const) {
        const pc = target === 'publisher' ? this.sources.publisher() : this.sources.subscriber();
        if (!pc) continue;
        const report = await pc.getStats();
        const all = new Map<string, Stats>();
        report.forEach((s: Stats & { id: string }) => all.set(s.id, s));
        for (const [id, s] of all) current.set(`${target}:${id}`, s);
        this.readPath(target, all);
        if (windowSec > 0) this.collect(target, all, start, windowSec);
      }
    } catch (err) {
      this.sources.log.debug('getStats failed', err);
      return;
    }
    this.previous = current;
    this.previousAt = now;
  }

  private readPath(target: 'publisher' | 'subscriber', all: Map<string, Stats>): void {
    const transport = [...all.values()].find((s) => s.type === 'transport');
    const pair =
      (transport?.selectedCandidatePairId ? all.get(String(transport.selectedCandidatePairId)) : undefined) ??
      [...all.values()].find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
    if (!pair) return;
    const local = all.get(String(pair.localCandidateId));
    const remote = all.get(String(pair.remoteCandidateId));
    const localType = String(local?.candidateType ?? '');
    if (!localType || this.path[target] === localType) return;
    this.path[target] = localType;
    this.event('client.selected_path', {
      target,
      localType,
      remoteType: String(remote?.candidateType ?? ''),
      protocol: String(local?.protocol ?? ''),
      relayProtocol: local?.relayProtocol ? String(local.relayProtocol) : null,
    });
  }

  private collect(target: 'publisher' | 'subscriber', all: Map<string, Stats>, at: number, windowSec: number): void {
    const prev = (id: string) => this.previous.get(`${target}:${id}`);
    const delta = (s: Stats, key: string) => {
      const before = num(prev(String(s.id))?.[key]);
      const now = num(s[key]);
      return before !== undefined && now !== undefined ? Math.max(0, now - before) : undefined;
    };
    const pair = [...all.values()].find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
    const pairRtt = num(pair?.currentRoundTripTime);
    const availableOut = num(pair?.availableOutgoingBitrate);

    for (const s of all.values()) {
      if (s.type === 'outbound-rtp' && target === 'publisher') {
        const bytes = delta(s, 'bytesSent');
        if (!bytes) continue; // not sending (muted, camera off)
        const mid = String(s.mid ?? '');
        const source = this.sources.publishedSource(mid);
        const remote = [...all.values()].find((r) => r.type === 'remote-inbound-rtp' && r.localId === s.id);
        const lost = num(remote?.fractionLost);
        this.samples.push({
          at,
          windowSec: round(windowSec),
          direction: 'send',
          media: source === 'screen' ? 'screen' : (s.kind as 'audio' | 'video'),
          bitrateKbps: round((bytes * 8) / windowSec / 1000),
          packetLossPct: lost !== undefined ? round(lost * 100) : undefined,
          rttMs: num(remote?.roundTripTime) !== undefined ? round(num(remote?.roundTripTime)! * 1000) : pairRtt !== undefined ? round(pairRtt * 1000) : undefined,
          jitterMs: num(remote?.jitter) !== undefined ? round(num(remote?.jitter)! * 1000) : undefined,
          fps: num(s.framesPerSecond),
          width: num(s.frameWidth),
          height: num(s.frameHeight),
          qualityLimitation: s.kind === 'video' ? ((s.qualityLimitationReason as QualitySample['qualityLimitation']) ?? 'none') : undefined,
          availableOutKbps: availableOut !== undefined ? round(availableOut / 1000) : undefined,
        });
      } else if (s.type === 'inbound-rtp' && target === 'subscriber') {
        const bytes = delta(s, 'bytesReceived');
        if (!bytes) continue;
        const stream = this.sources.subscribedStream(String(s.mid ?? ''));
        const received = delta(s, 'packetsReceived') ?? 0;
        const lost = delta(s, 'packetsLost') ?? 0;
        const samples = delta(s, 'totalSamplesReceived');
        const concealed = delta(s, 'concealedSamples');
        this.samples.push({
          at,
          windowSec: round(windowSec),
          direction: 'recv',
          media: stream?.source === 'screen' ? 'screen' : (s.kind as 'audio' | 'video'),
          remoteParticipantId: stream?.participantId ?? null,
          bitrateKbps: round((bytes * 8) / windowSec / 1000),
          packetLossPct: received + lost > 0 ? round((lost / (received + lost)) * 100) : 0,
          jitterMs: num(s.jitter) !== undefined ? round(num(s.jitter)! * 1000) : undefined,
          rttMs: pairRtt !== undefined ? round(pairRtt * 1000) : undefined,
          fps: num(s.framesPerSecond),
          width: num(s.frameWidth),
          height: num(s.frameHeight),
          freezeCount: delta(s, 'freezeCount'),
          freezeMs: delta(s, 'totalFreezesDuration') !== undefined ? Math.round(delta(s, 'totalFreezesDuration')! * 1000) : undefined,
          concealmentPct: s.kind === 'audio' && samples ? round(((concealed ?? 0) / samples) * 100) : undefined,
        });
      }
    }
  }
}
