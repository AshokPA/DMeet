import { createHmac } from 'node:crypto';
import type { IceServer } from '@dmeet/core/protocol';
import { config } from '../config.js';

/**
 * ICE servers for one participant. With TURN_SECRET set, each join gets its own TURN credential that
 * stops working after TURN_TTL_SEC (coturn's "use-auth-secret": username = "<expiry>:<id>",
 * credential = base64(HMAC-SHA1(secret, username))). Nobody can keep using the relay after the
 * credential expires, and there is no fixed password to leak.
 */
export function iceServersFor(participantId: string, now = Date.now()): IceServer[] {
  if (!config.turn) return config.iceServers;
  const expiry = Math.floor(now / 1000) + config.turn.ttlSec;
  const username = `${expiry}:${participantId}`;
  const credential = createHmac('sha1', config.turn.secret).update(username).digest('base64');
  return [...config.iceServers, { urls: config.turn.urls, username, credential }];
}
