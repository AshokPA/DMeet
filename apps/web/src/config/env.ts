/**
 * Runtime configuration, from Vite env files in apps/web:
 * - `.env.development`: `npm run dev:web` (local DMeet server, ws://localhost:4000)
 * - `.env.production`: `npm run build:web` and every deploy (wss://<domain>/ws; the deploy scripts read the domain from it)
 * - `.env.local`: personal overrides, never deployed
 */
function defaultServerUrl(): string {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${location.hostname}:4000`;
}

export const env = {
  /** WebSocket URL of the DMeet server. */
  serverUrl: (import.meta.env.VITE_DMEET_SERVER_URL as string | undefined) || defaultServerUrl(),
  /** Origin of the DMeet REST API (requests go to <origin>/api/v1/...). Default: this site (Vite proxy in dev, Caddy in production). */
  apiUrl: (import.meta.env.VITE_DMEET_API_URL as string | undefined) || '',
  /** VITE_DMEET_SIMULCAST=true: send the camera in three sizes (the SDK's simulcast option). Default off. */
  simulcast: import.meta.env.VITE_DMEET_SIMULCAST === 'true',
  isDev: import.meta.env.DEV,
} as const;
