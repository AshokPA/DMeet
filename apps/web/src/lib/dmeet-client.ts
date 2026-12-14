import { DMeet } from '@dmeet/core';
import { env } from '@/config/env';

const params = new URLSearchParams(location.search);
const debug = params.get('debug') === 'true';
// Background-effects test switches, with ?debug=true only (see features/meeting/effects/engine.ts).
const effectsTestMode = debug && ['allow-software', 'unsupported'].includes(params.get('effects') ?? '') ? (params.get('effects') as 'allow-software' | 'unsupported') : null;
// The effects code is its own chunk, loaded on first use.
const effects = () => import('@/features/meeting/effects/engine');

/** The one DMeet client for the whole app (provided via <DMeetProvider>). */
export const dmeet = new DMeet({
  serverUrl: env.serverUrl,
  logLevel: debug ? 'debug' : 'warn',
  simulcast: env.simulcast,
  videoEffects: () => effects().then((m) => m.loadEffectsEngine(effectsTestMode)),
});

/** The background-effects engine the meeting uses (the pre-join preview shares it). */
export const loadEffectsEngine = () => effects().then((m) => m.loadEffectsEngine(effectsTestMode));

/** Debug only (lib/effects-debug.ts): runs blur on a drawn test track. */
export const effectsSelfTest = () => effects().then((m) => m.selfTest(effectsTestMode));
