import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { invitationStatus, registrationDecision, type InvitationFacts } from '../src/lib/registration.js';

const now = new Date('2026-12-09T12:00:00.000Z');
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const invite = (i: Partial<InvitationFacts> = {}): InvitationFacts => ({ status: 'pending', email: 'Max@Acme.test', expiresAt: hours(24), grantsOwner: false, ...i });
const decide = (input: Partial<Parameters<typeof registrationDecision>[0]>) =>
  registrationDecision({ mode: 'invite', hasToken: true, invitation: invite(), email: 'max@acme.test', now, ...input });
/** 'ok', or the refusal's legacy code and error id ("not-found 11302"). */
const code = (d: ReturnType<typeof registrationDecision>) => (d.ok ? 'ok' : `${d.error.apiCode ?? d.error.code} ${d.error.id}`);

describe('registrationDecision', () => {
  it('invite mode refuses an account without a token; open mode allows one (personal workspace only)', () => {
    assert.equal(code(decide({ hasToken: false, invitation: null })), 'invitation-required 10102');
    assert.equal(code(decide({ mode: 'open', hasToken: false, invitation: null })), 'ok');
    assert.equal(code(decide({ mode: 'open', hasToken: false, invitation: null, companyName: 'Acme' })), 'invalid-request 10103');
  });

  it('an unknown, revoked, accepted or expired token is not-found (11302)', () => {
    assert.equal(code(decide({ invitation: null })), 'not-found 11302');
    assert.equal(code(decide({ invitation: invite({ status: 'revoked' }) })), 'not-found 11302');
    assert.equal(code(decide({ invitation: invite({ status: 'accepted' }) })), 'not-found 11302');
    assert.equal(code(decide({ invitation: invite({ expiresAt: hours(-1) }) })), 'not-found 11302');
  });

  it('an invitation exactly at expiresAt is already expired', () => {
    assert.equal(code(decide({ invitation: invite({ expiresAt: now }) })), 'not-found 11302');
    assert.equal(code(decide({ invitation: invite({ expiresAt: new Date(now.getTime() + 1) }) })), 'ok');
  });

  it('the email must match, ignoring case', () => {
    assert.equal(code(decide({ email: 'MAX@acme.TEST' })), 'ok');
    assert.equal(code(decide({ email: 'someone@acme.test' })), 'forbidden 11303');
    const other = decide({ email: 'someone@acme.test' });
    assert.deepEqual(other.ok ? null : other.params, { email: 'Max@Acme.test' });
  });

  it('companyName only with a Super admin invitation', () => {
    assert.equal(code(decide({ companyName: 'Acme' })), 'invalid-request 10103');
    assert.equal(code(decide({ invitation: invite({ grantsOwner: true }), companyName: 'Acme' })), 'ok');
    assert.equal(code(decide({ invitation: invite({ grantsOwner: true }) })), 'ok');
  });
});

describe('invitationStatus', () => {
  const sent = now;
  it('is pending at 47 h 59 m and expired at 48 h', () => {
    const i = { status: 'pending', expiresAt: hours(48) };
    assert.equal(invitationStatus(i, new Date(sent.getTime() + (47 * 60 + 59) * 60_000)), 'pending');
    assert.equal(invitationStatus(i, hours(48)), 'expired');
  });

  it('keeps accepted and revoked as they are', () => {
    assert.equal(invitationStatus({ status: 'accepted', expiresAt: hours(-100) }, now), 'accepted');
    assert.equal(invitationStatus({ status: 'revoked', expiresAt: hours(10) }, now), 'revoked');
  });
});
