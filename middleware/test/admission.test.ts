import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SignJWT } from 'jose';
import { PLATFORM_MEETING_DEFAULTS, type JoinTicketClaims, type MeetingPolicy, type PolicyRecord } from '@dmeet/contracts';
import { config } from '../src/config.js';
import { RequestError } from '../src/errors.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';
import { handleRequest } from '../src/signaling/handlers.js';
import { admit, type LiveMeeting, type PolicyLookup } from '../src/signaling/admission.js';
import { parsePolicyRecord } from '../src/valkey.js';

const CODE = 'abc-defg-hij';
const POLICY: MeetingPolicy = { meetingId: 'm-1', orgId: 'o-1', title: 'Standup', ticketRequired: false, settings: PLATFORM_MEETING_DEFAULTS };

/** Valkey answers: a value, null (unknown code) or undefined (Valkey down). */
const valkey =
  (value: PolicyRecord | null | undefined): PolicyLookup =>
  async () =>
    value;
const down = valkey(undefined);
const live = (policy: MeetingPolicy | null, tokens: string[] = []): LiveMeeting => ({ policy, knowsResumeToken: (t) => tokens.includes(t) });
const join = (extra: { token?: string; resumeToken?: string } = {}) => ({ meetingId: CODE, displayName: 'Ana', ...extra });

async function ticket(): Promise<string> {
  const claims: JoinTicketClaims = {
    v: 1,
    code: CODE,
    meetingId: 'm-1',
    orgId: 'o-1',
    title: 'Standup',
    kind: 'member',
    userId: 'u-1',
    name: 'Ana Account',
    role: 'host',
    bypassLobby: true,
    settings: PLATFORM_MEETING_DEFAULTS,
  };
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('dmeet-api')
    .setAudience('dmeet-realtime')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(config.joinTicketSecret));
}

const refused = (p: Promise<unknown>, code: string, errorId: number) =>
  assert.rejects(p, (err: unknown) => err instanceof RequestError && err.code === code && err.errorId === errorId);

describe('admission: only meetings the DMeet API made', () => {
  it('refuses a made-up code', async () => {
    await refused(admit(undefined, join(), valkey(null)), 'meeting-not-found', 20001);
  });

  it('a refused join creates nothing on the server', async () => {
    let created = false;
    const conn = { meeting: null, waitingIn: null, registry: { get: () => undefined, getOrCreate: () => (created = true) } } as unknown as ClientConnection;
    // Unknown here and in Valkey (or Valkey not reachable from the test): refused either way.
    await assert.rejects(
      handleRequest(conn, 'join', { meetingId: 'zzz-zzzz-zzz', displayName: 'Eve', micMuted: true, cameraOff: true }),
      (err: unknown) => err instanceof RequestError && ['meeting-not-found', 'service-unavailable'].includes(err.code),
    );
    assert.equal(created, false);
  });

  it('fails closed when Valkey is down and the meeting is not live here', async () => {
    await refused(admit(undefined, join(), down), 'service-unavailable', 50003);
  });

  it('a meeting live here survives a Valkey outage or wipe', async () => {
    assert.deepEqual((await admit(live(POLICY), join(), down)).policy, POLICY);
    assert.deepEqual((await admit(live(POLICY), join(), valkey(null))).policy, POLICY);
  });

  it('admits a known open meeting without a ticket, anonymously', async () => {
    const { identity, policy } = await admit(undefined, join(), valkey(POLICY));
    assert.equal(identity.kind, 'anonymous');
    assert.equal(identity.orgId, 'o-1');
    assert.deepEqual(policy, POLICY);
  });

  it('a ticket is enough, even with Valkey down', async () => {
    const params = join({ token: await ticket() });
    const { identity, policy } = await admit(undefined, params, down);
    assert.equal(identity.ticketRole, 'host');
    assert.equal(policy?.meetingId, 'm-1');
    assert.equal(params.displayName, 'Ana Account');
  });

  it('a closed code beats a valid ticket', async () => {
    const token = await ticket();
    await refused(admit(undefined, join({ token }), valkey({ gone: 'ended', meetingId: 'm-1' })), 'meeting-ended', 20002);
    await refused(admit(undefined, join({ token }), valkey({ gone: 'cancelled', meetingId: 'm-1' })), 'meeting-ended', 20003);
    await refused(admit(live(POLICY), join({ token }), valkey({ gone: 'revoked', meetingId: 'm-1' })), 'meeting-not-found', 20001);
  });

  it('someone holding a seat comes back, even after the code closed', async () => {
    const { policy } = await admit(live(POLICY, ['seat-1']), join({ resumeToken: 'seat-1' }), valkey({ gone: 'revoked', meetingId: 'm-1' }));
    assert.deepEqual(policy, POLICY);
    // An unknown resume token is a new admission.
    await refused(admit(live(POLICY, ['seat-1']), join({ resumeToken: 'other' }), valkey({ gone: 'revoked', meetingId: 'm-1' })), 'meeting-not-found', 20001);
  });

  it('reads the old cancelled policy as a tombstone', async () => {
    const record = parsePolicyRecord(JSON.stringify({ ...POLICY, cancelled: true }));
    assert.deepEqual(record, { gone: 'cancelled', meetingId: 'm-1' });
    await refused(admit(undefined, join(), valkey(record)), 'meeting-ended', 20003);
    assert.deepEqual(parsePolicyRecord(JSON.stringify({ ...POLICY, cancelled: false })), { ...POLICY, cancelled: false });
  });

  it('still asks for a ticket when the meeting needs one', async () => {
    await refused(admit(undefined, join(), valkey({ ...POLICY, ticketRequired: true })), 'ticket-required', 20101);
  });

  it('refuses a ticket for another meeting, and a forged one, with their own ids', async () => {
    const token = await ticket();
    await refused(admit(undefined, { ...join({ token }), meetingId: 'xyz-wxyz-xyz' }, valkey(POLICY)), 'ticket-invalid', 20103);
    await refused(admit(undefined, join({ token: `${token}x` }), valkey(POLICY)), 'ticket-invalid', 20102);
  });
});
