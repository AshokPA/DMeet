import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MeetingSettings } from '@dmeet/contracts';
import { joinDecision, NO_RELATION, type MeetingRelationFacts } from '../src/lib/join-decision.js';

const rel = (r: Partial<MeetingRelationFacts>): MeetingRelationFacts => ({ ...NO_RELATION, ...r });
const settings = (s: Partial<Pick<MeetingSettings, 'whoCanJoin' | 'lobbyBypass'>> = {}) => ({ whoCanJoin: 'anyone' as const, lobbyBypass: 'organizers' as const, ...s });
const decide = (r: Partial<MeetingRelationFacts>, s: Partial<Pick<MeetingSettings, 'whoCanJoin' | 'lobbyBypass'>> = {}, hasPasscode = false, signedIn = true) =>
  joinDecision({ signedIn, rel: rel(r), settings: settings(s), hasPasscode });

describe('joinDecision', () => {
  it('an invited colleague skips the passcode; an outsider is asked for it', () => {
    assert.equal(decide({ invited: true }, {}, true).passcodeRequired, false);
    assert.equal(decide({ member: true }, {}, true).passcodeRequired, false);
    assert.equal(decide({}, {}, true).passcodeRequired, true);
    assert.equal(decide({}, {}, false).passcodeRequired, false);
  });

  it('"company only" admits members and invited colleagues', () => {
    assert.equal(decide({ invited: true }, { whoCanJoin: 'company' }).refuse, null);
    assert.equal(decide({ member: true }, { whoCanJoin: 'company' }).refuse, null);
    assert.equal(decide({}, { whoCanJoin: 'company' }).refuse, 'company-only');
    assert.equal(decide({}, { whoCanJoin: 'signed_in' }, false, false).refuse, 'sign-in-required');
  });

  it('lobbyBypass, narrowest to widest: organizers < invited < company < everyone', () => {
    const bypass = (r: Partial<MeetingRelationFacts>, lobbyBypass: MeetingSettings['lobbyBypass']) => decide(r, { lobbyBypass }).bypassLobby;
    // organizers: only hosts and co-hosts
    assert.deepEqual(
      [bypass({ host: true }, 'organizers'), bypass({ cohost: true }, 'organizers'), bypass({ invited: true }, 'organizers'), bypass({ member: true }, 'organizers')],
      [true, true, false, false],
    );
    // invited: also invitees
    assert.deepEqual([bypass({ invited: true }, 'invited'), bypass({ member: true }, 'invited'), bypass({}, 'invited')], [true, false, false]);
    // company: also members
    assert.deepEqual([bypass({ invited: true }, 'company'), bypass({ member: true }, 'company'), bypass({}, 'company')], [true, true, false]);
    // everyone
    assert.equal(bypass({}, 'everyone'), true);
  });

  it('the role comes from the records', () => {
    assert.equal(decide({ member: true, host: true }).role, 'host');
    assert.equal(decide({ member: true, cohost: true }).role, 'cohost');
    assert.equal(decide({ invited: true }).role, 'participant');
  });
});
