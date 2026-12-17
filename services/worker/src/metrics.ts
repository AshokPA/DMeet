import { createServer } from 'node:http';
import type { Logger } from 'pino';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/** The worker's metrics, served at http://127.0.0.1:<METRICS_PORT>/metrics (never public). */
export const registry = new Registry();
registry.setDefaultLabels({ service: 'worker' });
collectDefaultMetrics({ register: registry });

export const metrics = {
  eventsIngested: new Counter({ name: 'dmeet_worker_events_ingested_total', help: 'Live-session events stored', registers: [registry] }),
  ingestFailures: new Counter({ name: 'dmeet_worker_ingest_failures_total', help: 'Event batches that failed to store (they are retried)', registers: [registry] }),
  ingestSeconds: new Histogram({ name: 'dmeet_worker_ingest_seconds', help: 'Time to store one batch', buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5], registers: [registry] }),
  queueLength: new Gauge({ name: 'dmeet_worker_event_queue_length', help: 'Event batches waiting in Valkey', registers: [registry] }),
  jobsFailed: new Counter({ name: 'dmeet_worker_jobs_failed_total', help: 'Background jobs that failed', labelNames: ['queue'] as const, registers: [registry] }),
  /** `result`: sent, printed, off, no_account, expired, address, message, rejected, limited, postponed, retried, gave_up. */
  emails: new Counter({ name: 'dmeet_worker_emails_total', help: 'Emails by what happened to them', labelNames: ['template', 'result'] as const, registers: [registry] }),
  emailWaiting: new Gauge({ name: 'dmeet_worker_email_queue_waiting', help: 'Emails waiting to be sent', registers: [registry] }),
  emailOldestSeconds: new Gauge({ name: 'dmeet_worker_email_oldest_seconds', help: 'Age of the oldest email waiting to be sent', registers: [registry] }),
  mailboxOk: new Gauge({ name: 'dmeet_worker_mailbox_ok', help: '1 while email can be sent, 0 while it cannot', registers: [registry] }),
  emailsLast24h: new Gauge({ name: 'dmeet_worker_emails_last_24h', help: 'Emails sent in the last 24 hours (they count against MAIL_DAILY_LIMIT)', registers: [registry] }),
  policySyncs: new Counter({
    name: 'dmeet_worker_policy_sync_total',
    help: 'Meeting policy resyncs to Valkey (full after a wipe, else incremental)',
    labelNames: ['mode'] as const,
    registers: [registry],
  }),
  rowsDeleted: new Counter({ name: 'dmeet_worker_retention_rows_deleted_total', help: 'Rows removed by the retention job', labelNames: ['table'] as const, registers: [registry] }),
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
