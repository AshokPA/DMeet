import { jwtVerify } from 'jose';
import type { JoinTicketClaims } from '@dmeet/contracts';
import { config } from '../config.js';
import { RequestError } from '../errors.js';

const key = new TextEncoder().encode(config.joinTicketSecret);

/** Checks a join ticket from the DMeet API: signature, expiry, and that it is for this meeting. */
export async function verifyTicket(token: string, meetingCode: string): Promise<JoinTicketClaims> {
  if (!config.joinTicketSecret) throw new RequestError('ticket-invalid', 'This server cannot check join tickets (JOIN_TICKET_SECRET is not set).');
  let claims: JoinTicketClaims;
  try {
    const { payload } = await jwtVerify(token, key, { issuer: 'dmeet-api', audience: 'dmeet-realtime' });
    claims = payload as unknown as JoinTicketClaims;
  } catch {
    throw new RequestError('ticket-invalid', 'Your join ticket is not valid any more. Reload the page to get a new one.');
  }
  if (claims.v !== 1 || claims.code !== meetingCode) throw new RequestError('ticket-invalid', 'This join ticket is for another meeting.');
  return claims;
}
