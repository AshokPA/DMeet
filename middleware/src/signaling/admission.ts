import { isTombstone, type MeetingPolicy, type PolicyRecord } from '@dmeet/contracts';
import { RequestError } from '../errors.js';
import { ANONYMOUS, type Identity } from '../meetings/participant.js';
import { verifyTicket } from './ticket.js';

/** Reads the policy the API published for a code: null = unknown code, undefined = couldn't ask. */
export type PolicyLookup = (code: string) => Promise<PolicyRecord | null | undefined>;

/** What admission needs from a meeting that is live on this server. */
export interface LiveMeeting {
  policy: MeetingPolicy | null;
  knowsResumeToken(token: string): boolean;
}

/** The parts of a join request admission reads (the display name is replaced by a ticket's). */
export interface JoinRequest {
  meetingId: string;
  displayName: string;
  token?: string;
  resumeToken?: string;
}

export interface Admitted {
  identity: Identity;
  policy: MeetingPolicy | null;
}

/**
 * Whether this join may go ahead, and as whom. Only meetings the DMeet API made exist: a code is
 * valid with a join ticket the API signed, or, without one, when the API's policy for it is in
 * Valkey. Runs before the meeting is created, so a refused join leaves nothing behind.
 */
export async function admit(live: LiveMeeting | undefined, params: JoinRequest, lookup: PolicyLookup): Promise<Admitted> {
  // 1. Someone already let in comes back (their seat is held for a while): not a new admission.
  if (live && params.resumeToken && live.knowsResumeToken(params.resumeToken)) {
    if (params.token) return fromTicket(params);
    return anonymous(live.policy);
  }

  const stored = await lookup(params.meetingId);
  // 2. A closed code is refused, even with a ticket.
  if (stored && isTombstone(stored)) {
    if (stored.gone === 'revoked') throw notFound();
    throw new RequestError('meeting-ended', stored.gone === 'cancelled' ? 'This meeting was cancelled.' : 'This meeting has ended.');
  }
  // 3. A ticket proves the API made this meeting (it was signed at most 12 hours ago), even if Valkey is down or empty.
  if (params.token) return fromTicket(params);

  // 4. Without a ticket the code must be known. A meeting live here survives a Valkey outage or wipe.
  const policy = stored ?? live?.policy ?? null;
  if (!policy && stored === undefined) throw new RequestError('service-unavailable', 'Can’t check this meeting right now. Try again in a moment.');
  if (!policy) throw notFound();
  return anonymous(policy);
}

const notFound = () => new RequestError('meeting-not-found', 'There is no meeting with this code. Check the link.');

async function fromTicket(params: JoinRequest): Promise<Admitted> {
  const claims = await verifyTicket(params.token!, params.meetingId);
  params.displayName = claims.name; // signed-in people appear with their account name
  const identity: Identity = {
    kind: claims.kind,
    userId: claims.userId,
    orgId: claims.orgId,
    joinMethod: 'ticket',
    bypassLobby: claims.bypassLobby,
    ticketRole: claims.role === 'participant' ? null : claims.role,
  };
  const policy: MeetingPolicy = {
    meetingId: claims.meetingId,
    orgId: claims.orgId,
    title: claims.title,
    ticketRequired: claims.settings.whoCanJoin !== 'anyone',
    settings: claims.settings,
  };
  return { identity, policy };
}

/** Without a ticket: anyone, if the meeting allows it. */
function anonymous(policy: MeetingPolicy | null): Admitted {
  if (policy?.ticketRequired) throw new RequestError('ticket-required', 'Sign in or enter the passcode to join this meeting.');
  const identity: Identity = policy ? { ...ANONYMOUS, orgId: policy.orgId, bypassLobby: policy.settings.lobbyBypass === 'everyone' } : ANONYMOUS;
  return { identity, policy };
}
