import { createServer } from 'node:http';
import type { Logger } from 'pino';
import { Counter, Gauge, Registry, collectDefaultMetrics } from 'prom-client';

/** The DMeet server's metrics, served at http://127.0.0.1:<METRICS_PORT>/metrics (never public). */
export const registry = new Registry();
registry.setDefaultLabels({ service: 'realtime' });
collectDefaultMetrics({ register: registry });

/** Live numbers read when /metrics is scraped. index.ts fills these in. */
export const live = {
  connections: () => 0,
  meetings: () => 0,
  participants: () => 0,
  mediaServerUp: () => false,
};

new Gauge({
  name: 'dmeet_realtime_connections',
  help: 'Open client WebSockets',
  registers: [registry],
  collect() {
    this.set(live.connections());
  },
});
new Gauge({
  name: 'dmeet_realtime_meetings',
  help: 'Live meetings',
  registers: [registry],
  collect() {
    this.set(live.meetings());
  },
});
new Gauge({
  name: 'dmeet_realtime_participants',
  help: 'People in live meetings',
  registers: [registry],
  collect() {
    this.set(live.participants());
  },
});
new Gauge({
  name: 'dmeet_realtime_media_server_up',
  help: '1 when connected to the media server',
  registers: [registry],
  collect() {
    this.set(live.mediaServerUp() ? 1 : 0);
  },
});

export const metrics = {
  /** Requests by method and outcome (ok, or the error code). */
  requests: new Counter({ name: 'dmeet_realtime_requests_total', help: 'Client requests', labelNames: ['method', 'outcome'] as const, registers: [registry] }),
  /** Requests refused by the per-connection rate limit. */
  rateLimited: new Counter({ name: 'dmeet_realtime_rate_limited_total', help: 'Requests refused by the rate limit', labelNames: ['method'] as const, registers: [registry] }),
  /** Error answers by error id (about 50 values, so the number of series stays bounded). */
  errors: new Counter({ name: 'dmeet_realtime_errors_total', help: 'Error answers by error id', labelNames: ['error_id'] as const, registers: [registry] }),
  /** Connections closed for ignoring the rate limit. */
  abusiveClosed: new Counter({ name: 'dmeet_realtime_abusive_connections_closed_total', help: 'Connections closed for flooding', registers: [registry] }),
  /** Media server moderate requests that failed, by track source: a hard mute or a stopped share may leak until the next one. */
  moderateFailures: new Counter({
    name: 'dmeet_media_moderate_failures_total',
    help: 'Failed moderate requests to the media server',
    labelNames: ['source'] as const,
    registers: [registry],
  }),
};

/** Serves /metrics on 127.0.0.1 only. Returns a close function. */
export function startMetricsServer(port: number, log: Logger): () => void {
  if (!port) return () => undefined;
  const server = createServer((req, res) => {
    if (req.url !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    registry
      .metrics()
      .then((body) => res.writeHead(200, { 'content-type': registry.contentType }).end(body))
      .catch((err: Error) => res.writeHead(500).end(err.message));
  });
  server.on('error', (err) => log.warn({ err: err.message, port }, 'metrics server could not start'));
  server.listen(port, '127.0.0.1');
  return () => server.close();
}
