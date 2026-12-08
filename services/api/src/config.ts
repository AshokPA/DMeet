const production = process.env.NODE_ENV === 'production';

/** Secrets have development defaults; production must set them (deploy/install.sh writes them to /etc/dmeet/dmeet.env). */
function secret(name: string, devDefault: string): string {
  const value = process.env[name];
  if (value) return value;
  if (production) throw new Error(`${name} must be set in production`);
  return devDefault;
}

export const config = {
  production,
  port: Number(process.env.API_PORT ?? 4100),
  host: process.env.API_HOST ?? (production ? '127.0.0.1' : '0.0.0.0'),
  databaseUrl: process.env.DATABASE_URL || 'postgres://dmeet:dmeet@localhost:5432/dmeet',
  valkeyUrl: process.env.VALKEY_URL || 'redis://localhost:6379',
  /** Signs access tokens (HS256). */
  jwtSecret: secret('AUTH_JWT_SECRET', 'dev-only-auth-secret-change-me-0123456789'),
  /** Signs join tickets; the DMeet server checks them with the same secret. */
  joinTicketSecret: secret('JOIN_TICKET_SECRET', 'dev-only-join-ticket-secret-0123456789'),
  /** 32-byte key (hex) for encrypting meeting passcodes. */
  dataKeyHex: secret('DATA_ENCRYPTION_KEY', '6465762d6f6e6c792d646174612d6b65792d6368616e67652d6d652d30303030'),
  /** Where the web app is served: links in invitations. */
  publicWebUrl: (process.env.PUBLIC_WEB_URL || 'http://localhost:5173').replace(/\/$/, ''),
  accessTokenTtlSec: 15 * 60,
  refreshTokenTtlDays: 30,
  invitationTtlDays: 7,
  joinTicketTtlSec: 12 * 60 * 60,
  logLevel: process.env.LOG_LEVEL ?? 'info',
};
