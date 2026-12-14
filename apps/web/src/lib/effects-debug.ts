// Test hooks for background effects, with ?debug=true only. Everything they use is loaded on call, so
// the main bundle gains only these few lines.

declare global {
  interface Window {
    /** Fails every running effect, as a lost GPU would (the camera goes off). */
    __dmeetEffectsFail?: () => Promise<void>;
    /** Loads the engine and runs blur on a drawn test track; resolves with what happened (npm run test:prod). */
    __dmeetEffectsSelfTest?: () => Promise<{ supported: boolean; reason?: string; frames: number; error?: string }>;
  }
}

if (new URLSearchParams(location.search).get('debug') === 'true') {
  window.__dmeetEffectsFail = () => import('./dmeet-client').then((m) => m.loadEffectsEngine()).then((engine) => engine.simulateFailure());
  window.__dmeetEffectsSelfTest = () => import('./dmeet-client').then((m) => m.effectsSelfTest());
}

export {};
