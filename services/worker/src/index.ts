/**
 * DMeet worker:
 * - reads live-session events from the Valkey list the DMeet server writes (dmeet:rtc-events) and stores them;
 * - runs the Meeting Insights detector a few seconds behind, and again when a session ends (queue "insights");
 * - sends email (queue "email"). Without an email provider it logs the message instead.
 */
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { RTC_EVENTS_QUEUE, type RtcEventRecord } from '@dmeet/contracts';
import { createDb } from '@dmeet/db';
import { ingestBatch } from './ingest.js';
import { runDetector } from './insights/run.js';

const production = process.env.NODE_ENV === 'production';
const valkeyUrl = process.env.VALKEY_URL || 'redis://localhost:6379';
const log = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: 'worker' },
  ...(production ? {} : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname,service' } } }),
});

const { db, close: closeDb } = createDb(process.env.DATABASE_URL, { max: 5 });
const connection = { url: valkeyUrl };
const insightsQueue = new Queue<{ sessionId: string }>('insights', { connection, defaultJobOptions: { removeOnComplete: true, removeOnFail: 500, attempts: 3, backoff: { type: 'fixed', delay: 5000 } } });
const LIVE_DELAY_MS = 5_000;

async function scheduleDetection(sessionId: string, final: boolean) {
  const bucket = final ? 'final' : String(Math.floor(Date.now() / LIVE_DELAY_MS));
  await insightsQueue.add('detect', { sessionId }, { jobId: `${sessionId}-${bucket}`, delay: final ? 2_000 : LIVE_DELAY_MS });
}

// ---------------------------------------------------------------- event stream from the DMeet server
let running = true;
const reader = new Redis(valkeyUrl, { maxRetriesPerRequest: null });
reader.on('error', (err) => log.warn({ err: err.message }, 'valkey error'));

async function readEvents() {
  while (running) {
    try {
      const item = await reader.blpop(RTC_EVENTS_QUEUE, 2);
      if (!item) continue;
      const batch: RtcEventRecord[] = [];
      for (const raw of [item[1], ...((await reader.lpop(RTC_EVENTS_QUEUE, 50)) ?? [])]) {
        try {
          batch.push(...(JSON.parse(raw) as RtcEventRecord[]));
        } catch {
          log.warn('dropped an event batch that is not JSON');
        }
      }
      const { sessions, ended } = await ingestBatch(db, log, batch);
      for (const id of sessions) if (!ended.has(id)) await scheduleDetection(id, false);
      for (const id of ended) await scheduleDetection(id, true);
      log.debug({ events: batch.length, sessions: sessions.size }, 'stored events');
    } catch (err) {
      if (!running) break;
      log.error({ err }, 'event ingest failed; retrying');
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

// ---------------------------------------------------------------- jobs
const insightsWorker = new Worker<{ sessionId: string }>(
  'insights',
  async (job) => {
    const result = await runDetector(db, job.data.sessionId);
    if (result) log.info({ session: job.data.sessionId, ...result, final: job.id?.endsWith('-final') }, 'insights updated');
  },
  { connection, concurrency: 4 },
);

interface EmailJob {
  to: string;
  template: string;
  params: Record<string, string>;
}
const emailWorker = new Worker<EmailJob>(
  'email',
  async (job) => {
    // No email provider is configured yet (docs/backend/plan.md §5): log what would be sent.
    log.info({ to: job.data.to, template: job.data.template, link: job.data.params.link }, 'email (not sent: no provider configured)');
  },
  { connection },
);
for (const w of [insightsWorker, emailWorker]) w.on('failed', (job, err) => log.error({ job: job?.id, queue: w.name, err: err.message }, 'job failed'));

void readEvents();
log.info('DMeet worker running');

async function stop() {
  running = false;
  log.info('shutting down');
  setTimeout(() => process.exit(0), 5000).unref();
  await Promise.allSettled([insightsWorker.close(), emailWorker.close(), insightsQueue.close()]);
  reader.disconnect();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
