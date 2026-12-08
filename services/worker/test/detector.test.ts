import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeSession, type DetectorEvent, type DetectorSample } from '../src/insights/detector.js';

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const s = (sec: number) => T0 + sec * 1000;
let n = 0;
const ev = (sec: number, type: string, participantId: string | null, data: Record<string, unknown> = {}, targetParticipantId?: string): DetectorEvent => ({
  id: `e${++n}`,
  type,
  at: s(sec),
  participantId,
  targetParticipantId: targetParticipantId ?? null,
  data,
});
const join = (sec: number, id: string, name: string, role = 'participant') => [ev(sec, 'participant.joined', id, { name, role }), ev(sec, 'connection.opened', id)];
const sample = (sec: number, participantId: string, m: Partial<DetectorSample> = {}): DetectorSample => ({
  participantId,
  at: s(sec),
  windowSec: 10,
  direction: 'recv',
  media: 'video',
  packetLossPct: 0.5,
  rttMs: 60,
  jitterMs: 5,
  bitrateKbps: 1200,
  fps: 25,
  ...m,
});
const analyze = (events: DetectorEvent[], samples: DetectorSample[] = [], endedAtSec: number | null = 600, endReason: string | null = 'all_left') =>
  analyzeSession({ session: { startedAt: T0, endedAt: endedAtSec === null ? null : s(endedAtSec), endReason }, events, samples, now: s(600) });

describe('meeting insights detector', () => {
  it('a clean meeting has no incidents, full health, and correct attendance', () => {
    const r = analyze([
      ...join(0, 'a', 'Ashok', 'host'),
      ...join(10, 'b', 'Priya'),
      ev(300, 'participant.left', 'b', { reason: 'left' }),
      ev(400, 'participant.left', 'a', { reason: 'left' }),
    ]);
    assert.equal(r.incidents.length, 0);
    assert.equal(r.healthScore, 100);
    assert.equal(r.peakParticipants, 2);
    assert.equal(r.totalParticipants, 2);
    const b = r.participants.find((p) => p.id === 'b')!;
    assert.equal(b.totalDurationSec, 290);
    assert.equal(b.leaveReason, 'left');
  });

  it('one person drops after their quality degraded: client network, high confidence', () => {
    const samples = [sample(100, 'b'), sample(110, 'b'), sample(250, 'b', { packetLossPct: 22, rttMs: 700 }), sample(260, 'b', { packetLossPct: 30 })];
    const r = analyze(
      [
        ...join(0, 'a', 'Ashok', 'host'),
        ...join(10, 'b', 'Ravi'),
        ...join(12, 'c', 'Sam'),
        ev(275, 'participant.left', 'b', { reason: 'disconnected', closeCode: 1006 }),
        ev(305, 'participant.seat_released', 'b'),
      ],
      samples,
    );
    const drop = r.incidents.find((i) => i.type === 'participant_drop')!;
    assert.equal(drop.cause, 'client_network');
    assert.equal(drop.confidence, 'high');
    assert.equal(drop.severity, 'error');
    assert.deepEqual(drop.affected, ['b']);
    assert.equal(r.participants.find((p) => p.id === 'b')!.leaveReason, 'network_lost');
    assert.ok(r.healthScore < 100);
  });

  it('a drop followed by a resume is a warning, not an error', () => {
    const r = analyze([
      ...join(0, 'a', 'Ashok'),
      ...join(5, 'b', 'Ravi'),
      ...join(6, 'c', 'Sam'),
      ev(100, 'participant.left', 'b', { reason: 'disconnected', closeCode: 1006 }),
      ev(104, 'participant.resumed', 'b'),
      ev(104, 'connection.opened', 'b'),
    ]);
    const drop = r.incidents.find((i) => i.type === 'participant_drop')!;
    assert.equal(drop.severity, 'warning');
    assert.equal(r.participants.find((p) => p.id === 'b')!.rejoinCount, 1);
    assert.equal(r.participants.find((p) => p.id === 'b')!.connectionCount, 2);
  });

  it('everyone drops when the media server goes away: one mass-disconnect incident blaming the media server', () => {
    const r = analyze([
      ...join(0, 'a', 'A'),
      ...join(1, 'b', 'B'),
      ...join(2, 'c', 'C'),
      ev(200, 'media_server.disconnected', null),
      ev(200, 'participant.left', 'a', { reason: 'disconnected', closeCode: 1012, closeReason: 'media server restarting' }),
      ev(201, 'participant.left', 'b', { reason: 'disconnected', closeCode: 1012, closeReason: 'media server restarting' }),
      ev(201, 'participant.left', 'c', { reason: 'disconnected', closeCode: 1012, closeReason: 'media server restarting' }),
    ]);
    const mass = r.incidents.filter((i) => i.type === 'mass_disconnect');
    assert.equal(mass.length, 1);
    assert.equal(r.incidents.filter((i) => i.type === 'participant_drop').length, 0);
    assert.deepEqual(new Set(mass[0]!.affected), new Set(['a', 'b', 'c']));
    assert.equal(mass[0]!.cause, 'media_server');
    assert.equal(mass[0]!.confidence, 'high');
    assert.ok(r.participants.every((p) => p.leaveReason === 'media_server_failure'));
  });

  it('a DMeet server restart is blamed on the server, not the people', () => {
    const r = analyze(
      [
        ...join(0, 'a', 'A'),
        ...join(1, 'b', 'B'),
        ev(300, 'participant.left', 'a', { reason: 'disconnected', closeCode: 1001, closeReason: 'server shutting down' }),
        ev(300, 'participant.left', 'b', { reason: 'disconnected', closeCode: 1001, closeReason: 'server shutting down' }),
      ],
      [],
      300,
      'server_restart',
    );
    assert.equal(r.incidents[0]!.cause, 'server_restart');
    assert.equal(r.participants[0]!.leaveReason, 'server_restart');
  });

  it('closing the tab is a normal way to leave', () => {
    const r = analyze([
      ...join(0, 'a', 'A'),
      ...join(1, 'b', 'B'),
      ...join(2, 'c', 'C'),
      ev(100, 'participant.left', 'b', { reason: 'disconnected', closeCode: 1001 }),
      ev(130, 'participant.seat_released', 'b'),
    ]);
    assert.equal(r.incidents.length, 0);
    assert.equal(r.participants.find((p) => p.id === 'b')!.leaveReason, 'app_closed');
  });

  it('device errors name the cause', () => {
    const r = analyze([
      ...join(0, 'a', 'A'),
      ev(1, 'client.media_error', 'a', { name: 'NotReadableError', device: 'camera' }),
      ev(2, 'client.media_error', 'a', { code: 'media-permission-denied', name: 'NotAllowedError', device: 'microphone' }),
    ]);
    assert.deepEqual(
      r.incidents.map((i) => i.cause),
      ['device_in_use', 'permission_denied'],
    );
  });

  it('poor quality starting right after someone shares their screen points at that person', () => {
    const samples = [0, 10, 20, 30, 40].map((x) => sample(100 + x, 'b', { packetLossPct: 15 }));
    const r = analyze([...join(0, 'a', 'Priya'), ...join(5, 'b', 'Ravi'), ev(96, 'media.screen_share_started', 'a')], samples);
    const poor = r.incidents.find((i) => i.type === 'poor_quality')!;
    assert.equal(poor.cause, 'load_after_join');
    assert.equal(poor.related, 'a');
    assert.ok((r.participants.find((p) => p.id === 'b')!.quality.poorSeconds ?? 0) >= 30);
  });

  it('a busy CPU is reported as the device, not the network', () => {
    const samples = [0, 10, 20, 30].map((x) => sample(200 + x, 'b', { direction: 'send', fps: 4, packetLossPct: 12, qualityLimitation: 'cpu' }));
    const r = analyze([...join(0, 'b', 'Ravi')], samples);
    assert.equal(r.incidents.find((i) => i.type === 'poor_quality')!.cause, 'client_cpu');
  });

  it('short blips under 30 seconds are not incidents', () => {
    const r = analyze([...join(0, 'b', 'Ravi')], [sample(100, 'b', { packetLossPct: 40 }), sample(110, 'b')]);
    assert.equal(r.incidents.length, 0);
  });

  it('ICE failing without a relay asks for TURN', () => {
    const r = analyze([...join(0, 'a', 'A'), ev(3, 'client.ice_failed', 'a', { target: 'publisher', hasTurn: false })]);
    assert.equal(r.incidents[0]!.cause, 'firewall_needs_turn');
    assert.equal(r.incidents[0]!.confidence, 'high');
  });

  it('host actions are recorded but do not lower the health score', () => {
    const r = analyze([
      ...join(0, 'a', 'Ashok', 'host'),
      ...join(5, 'b', 'Guest'),
      ev(50, 'participant.removed', 'a', {}, 'b'),
      ev(50, 'participant.left', 'b', { reason: 'removed' }),
    ]);
    assert.equal(r.incidents[0]!.type, 'host_action');
    assert.equal(r.healthScore, 100);
    assert.equal(r.participants.find((p) => p.id === 'b')!.leaveReason, 'removed_by_host');
  });

  it('people still in when the host ends the meeting left because the host ended it', () => {
    const r = analyze([...join(0, 'a', 'A', 'host'), ...join(5, 'b', 'B')], [], 120, 'host_ended');
    assert.ok(r.participants.every((p) => p.leaveReason === 'host_ended'));
    assert.equal(r.participants.find((p) => p.id === 'b')!.totalDurationSec, 115);
  });

  it('a running session reports people as still in the meeting', () => {
    const r = analyze([...join(0, 'a', 'A')], [], null, null);
    assert.equal(r.participants[0]!.leaveReason, 'still_in_meeting');
  });
});
