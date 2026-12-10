import { jwtVerify } from 'jose';
import type { JoinTicketClaims } from '@dmeet/contracts';
import { config } from '../config.js';
import { JOIN_TICKET_INVALID, JOIN_TICKET_OTHER_MEETING, JOIN_TICKETS_NOT_CONFIGURED } from '@dmeet/core/errors';
import { RequestError } from '../errors.js';

const key = new TextEncoder().encode(config.joinTicketSecret);

/** Checks a join ticket from the DMeet API: signature, expiry, and that it is for this meeting. */
export async function verifyTicket(token: string, meetingCode: string): Promise<JoinTicketClaims> {
  if (!config.joinTicketSecret) throw new RequestError(JOIN_TICKETS_NOT_CONFIGURED, { cause: 'JOIN_TICKET_SECRET is not set' });
  let claims: JoinTicketClaims;
  try {
    const { payload } = await jwtVerify(token, key, { issuer: 'dmeet-api', audience: 'dmeet-realtime' });
    claims = payload as unknown as JoinTicketClaims;
  } catch (err) {
    // Forged and expired are one answer on purpose; the log line keeps which it was.
    throw new RequestError(JOIN_TICKET_INVALID, { cause: (err as Error).message });
  }
  if (claims.v !== 1) throw new RequestError(JOIN_TICKET_INVALID, { cause: `ticket version ${String(claims.v)}` });
  if (claims.code !== meetingCode) throw new RequestError(JOIN_TICKET_OTHER_MEETING);
  return claims;
}
