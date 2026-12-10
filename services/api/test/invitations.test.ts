import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCompanySchema, ownerInvitationSchema, registerSchema } from '@dmeet/contracts';
import { config } from '../src/config.js';
import { canStaffInviteOwner, invitationExpiresAt } from '../src/lib/registration.js';

describe('canStaffInviteOwner', () => {
  it('only a company with no Super admin and nobody in it', () => {
    assert.equal(canStaffInviteOwner({ type: 'company', ownerUserId: null, memberCount: 0 }), true);
    assert.equal(canStaffInviteOwner({ type: 'company', ownerUserId: null, memberCount: 1 }), false);
    assert.equal(canStaffInviteOwner({ type: 'company', ownerUserId: 'u1', memberCount: 0 }), false);
  });

  it('never a personal workspace', () => {
    assert.equal(canStaffInviteOwner({ type: 'personal', ownerUserId: null, memberCount: 0 }), false);
  });
});

describe('invitation lifetime', () => {
  it('is exactly 48 hours after it is sent', () => {
    assert.equal(config.invitationTtlHours, 48);
    const sent = new Date('2026-12-09T08:30:00.000Z');
    assert.equal(invitationExpiresAt(sent, config.invitationTtlHours).toISOString(), '2026-12-11T08:30:00.000Z');
  });
});

describe('staff and sign-up limits', () => {
  it('a company name is 2–80 characters, trimmed; the email at most 254', () => {
    const ok = createCompanySchema.safeParse({ name: '  Acme  ', ownerEmail: ' Boss@Acme.test ' });
    assert.equal(ok.success, true);
    assert.deepEqual(ok.data, { name: 'Acme', ownerEmail: 'boss@acme.test' });
    assert.equal(createCompanySchema.safeParse({ name: 'x'.repeat(81), ownerEmail: 'a@b.test' }).success, false);
    assert.equal(createCompanySchema.safeParse({ name: 'A', ownerEmail: 'a@b.test' }).success, false);
    const long = `${'a'.repeat(245)}@acme.test`;
    assert.equal(long.length, 255);
    assert.equal(createCompanySchema.safeParse({ name: 'Acme', ownerEmail: long }).success, false);
    assert.equal(ownerInvitationSchema.safeParse({ email: long }).success, false);
    assert.equal(ownerInvitationSchema.safeParse({ email: 'not-an-email' }).success, false);
  });

  it('sign-up refuses an 81-character company name and a short token', () => {
    const base = { displayName: 'Max', email: 'max@acme.test', password: 'long-enough-1' };
    assert.equal(registerSchema.safeParse({ ...base, companyName: 'x'.repeat(81) }).success, false);
    assert.equal(registerSchema.safeParse({ ...base, companyName: 'x'.repeat(80) }).success, true);
    assert.equal(registerSchema.safeParse({ ...base, inviteToken: 'short' }).success, false);
  });
});
