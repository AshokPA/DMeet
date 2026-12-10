import type { ApiErrorCode, MeetingSettings, RtcRole } from '@dmeet/contracts';

/** Who the caller is to one meeting (worked out from records by the API). */
export interface MeetingRelationFacts {
  /** An active member of the meeting's company (or personal workspace). */
  member: boolean;
  host: boolean;
  cohost: boolean;
  /** A linked invitee (a colleague the organizer invited). */
  invited: boolean;
}

export const NO_RELATION: MeetingRelationFacts = { member: false, host: false, cohost: false, invited: false };

/** `lobbyBypass` from narrowest to widest: each level also lets in everyone the levels below it do. */
const BYPASS_LEVEL: Record<MeetingSettings['lobbyBypass'], number> = { organizers: 0, invited: 1, company: 2, everyone: 3 };

export interface JoinDecision {
  /** Why the caller can't join at all (before any passcode). */
  refuse: Extract<ApiErrorCode, 'sign-in-required' | 'company-only'> | null;
  /** The caller must give the meeting passcode. */
  passcodeRequired: boolean;
  role: RtcRole;
  /** Skips the waiting room. */
  bypassLobby: boolean;
}

/**
 * The join rules, as one pure function (the join ticket and the pre-join preview both use it):
 * - company members and invited colleagues skip the passcode and may join "company only" meetings;
 * - hosts and co-hosts always skip the waiting room; otherwise `lobbyBypass` decides, in the order
 *   organizers < invited < company < everyone.
 */
export function joinDecision(input: {
  signedIn: boolean;
  rel: MeetingRelationFacts;
  settings: Pick<MeetingSettings, 'whoCanJoin' | 'lobbyBypass'>;
  hasPasscode: boolean;
}): JoinDecision {
  const { rel, settings } = input;
  const insider = rel.member || rel.invited;
  let refuse: JoinDecision['refuse'] = null;
  if (settings.whoCanJoin !== 'anyone' && !input.signedIn) refuse = 'sign-in-required';
  else if (settings.whoCanJoin === 'company' && !insider) refuse = 'company-only';
  const level = BYPASS_LEVEL[settings.lobbyBypass];
  const bypassLobby = rel.host || rel.cohost || level >= BYPASS_LEVEL.everyone || (level >= BYPASS_LEVEL.invited && rel.invited) || (level >= BYPASS_LEVEL.company && rel.member);
  return {
    refuse,
    passcodeRequired: input.hasPasscode && !insider,
    role: rel.host ? 'host' : rel.cohost ? 'cohost' : 'participant',
    bypassLobby,
  };
}
