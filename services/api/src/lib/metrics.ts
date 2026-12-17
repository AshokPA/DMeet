import { createServer } from 'node:http';
import type { Logger } from 'pino';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/** The API's metrics, served at http://127.0.0.1:<METRICS_PORT>/metrics (never through Caddy). */
export const registry = new Registry();
registry.setDefaultLabels({ service: 'api' });
collectDefaultMetrics({ register: registry });

export const metrics = {
  /** Labelled by route pattern (/meetings/:id, never the real id), method and status, so the number of series stays small. */
  requests: new Counter({ name: 'dmeet_api_requests_total', help: 'HTTP requests', labelNames: ['method', 'route', 'status'] as const, registers: [registry] }),
  requestSeconds: new Histogram({
    name: 'dmeet_api_request_seconds',
    help: 'HTTP request duration',
    labelNames: ['method', 'route'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    registers: [registry],
  }),
  /** Error answers by error id (about 60 API ids, so the number of series stays bounded). */
  errors: new Counter({ name: 'dmeet_api_errors_total', help: 'Error answers by error id', labelNames: ['error_id'] as const, registers: [registry] }),
  /** Sign-ins and password confirmations refused because of too many wrong passwords (41003). */
  passwordTriesLimited: new Counter({ name: 'dmeet_api_password_tries_limited_total', help: 'Password checks refused after too many wrong passwords', registers: [registry] }),
  /** Meeting policies or tombstones that couldn't be written to Valkey (the worker's resync repairs them). */
  policyPublishFailures: new Counter({ name: 'dmeet_api_policy_publish_failures_total', help: 'Meeting policies not written to Valkey', registers: [registry] }),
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
