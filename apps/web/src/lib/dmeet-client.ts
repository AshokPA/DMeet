import { DMeet } from '@dmeet/core';
import { env } from '@/config/env';

const debug = new URLSearchParams(location.search).get('debug') === 'true';

/** The one DMeet client for the whole app (provided via <DMeetProvider>). */
export const dmeet = new DMeet({
  serverUrl: env.serverUrl,
  logLevel: debug ? 'debug' : 'warn',
  simulcast: env.simulcast,
});
