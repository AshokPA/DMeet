/**
 * DMeet worker:
 * - reads live-session events from the Valkey list the DMeet server writes (dmeet:rtc-events) and stores them;
 * - runs the Meeting Insights detector a few seconds behind, and again when a session ends (queue "insights");
 * - sends email (queue "email"). Without an email provider it logs the message instead;
 * - deletes data past its retention period once a day (queue "maintenance", see retention.ts);
 * - keeps the meeting policies in Valkey in step with the database every 5 minutes (see policy-sync.ts).
 */
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { RTC_EVENTS_QUEUE, type RtcEventRecord } from '@dmeet/contracts';
import { createDb } from '@dmeet/db';
import { config } from './config.js';
import { ingestBatch } from './ingest.js';
import { runDetector } from './insights/run.js';
import { metrics, startMetricsServer } from './metrics.js';
import { syncPolicies, writeTombstone } from './policy-sync.js';
import { runRetention } from './retention.js';

const valkeyUrl = config.valkeyUrl;
const log = pino({
  level: config.logLevel,
  base: { service: 'worker' },
  ...(config.production ? {} : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname,service' } } }),
});

const { db, close: closeDb } = createDb(config.databaseUrl, { max: 5 });
const stopMetrics = startMetricsServer(config.metricsPort, log);
const connection = { url: valkeyUrl };
const insightsQueue = new Queue<{ sessionId: string }>('insights', {
  connection,
  defaultJobOptions: { removeOnComplete: true, removeOnFail: 500, attempts: 3, backoff: { type: 'fixed', delay: 5000 } },
});
const LIVE_DELAY_MS = 5_000;

async function scheduleDetection(sessionId: string, final: boolean) {
  const bucket = final ? 'final' : String(Math.floor(Date.now() / LIVE_DELAY_MS));
  await insightsQueue.add('detect', { sessionId }, { jobId: `${sessionId}-${bucket}`, delay: final ? 2_000 : LIVE_DELAY_MS });
}

// ---------------------------------------------------------------- event stream from the DMeet server
//
// Reliable queue: batches are moved (not popped) from the shared list to this worker's own
// "processing" list, and removed from it only after they are stored. If the database is down, or the
// worker crashes or restarts, the batches are still there and are stored on the next try.
// At-least-once: a batch stored just before a crash is stored again; ingest is idempotent except that
// quality samples and a rejoin count can be doubled for that one batch.
let running = true;
const reader = new Redis(valkeyUrl, { maxRetriesPerRequest: null });
reader.on('error', (err) => log.warn({ err: err.message }, 'valkey error'));
// A second connection for writes: `reader` spends its time blocked waiting for events.
const writer = new Redis(valkeyUrl, { maxRetriesPerRequest: 2 });
writer.on('error', (err) => log.warn({ err: err.message }, 'valkey error'));
const PROCESSING = `${RTC_EVENTS_QUEUE}:processing:${config.workerName}`;
/** Batches that failed this many times in a row are set aside, so one bad batch can't block the rest. */
const MAX_ATTEMPTS = 5;
const DEAD_LETTER = `${RTC_EVENTS_QUEUE}:failed`;
let attempts = 0;

/** Batches to store now: what is left in this worker's processing list, or up to 51 new ones. */
async function take(): Promise<string[]> {
  const pending = await reader.lrange(PROCESSING, 0, -1);
  if (pending.length) return pending;
  const first = await reader.blmove(RTC_EVENTS_QUEUE, PROCESSING, 'LEFT', 'RIGHT', 2);
  if (!first) return [];
  const more = reader.pipeline();
  for (let i = 0; i < 50; i++) more.lmove(RTC_EVENTS_QUEUE, PROCESSING, 'LEFT', 'RIGHT');
  const moved = ((await more.exec()) ?? []).map(([, v]) => v).filter((v): v is string => typeof v === 'string');
  return [first, ...moved];
}

async function readEvents() {
  while (running) {
    let items: string[] = [];
    try {
      items = await take();
      metrics.queueLength.set(await reader.llen(RTC_EVENTS_QUEUE));
      if (!items.length) continue;
      const batch: RtcEventRecord[] = [];
      for (const raw of items) {
        try {
          batch.push(...(JSON.parse(raw) as RtcEventRecord[]));
        } catch {
          log.warn('dropped an event batch that is not JSON');
        }
      }
      const timer = metrics.ingestSeconds.startTimer();
      const { sessions, ended, endedMeetings } = await ingestBatch(db, log, batch);
      timer();
      // Stored: now the batches can leave the processing list.
      await reader.del(PROCESSING);
      attempts = 0;
      metrics.eventsIngested.inc(batch.length);
      for (const id of sessions) if (!ended.has(id)) await scheduleDetection(id, false);
      for (const id of ended) await scheduleDetection(id, true);
      // The link of an instant meeting that just ended stops working (a lost write is repaired by the resync).
      for (const m of endedMeetings)
        await writeTombstone(writer, m.code, 'ended', m.meetingId).catch((err: Error) =>
          log.warn({ err: err.message, meeting: m.meetingId }, 'could not close an ended meeting link'),
        );
      log.debug({ events: batch.length, sessions: sessions.size }, 'stored events');
    } catch (err) {
      if (!running) break;
      metrics.ingestFailures.inc();
      attempts += 1;
      if (attempts >= MAX_ATTEMPTS && items.length) {
        // Keep the batches for a person to look at (LRANGE dmeet:rtc-events:failed) and move on.
        await reader
          .multi()
          .rpush(DEAD_LETTER, ...items)
          .del(PROCESSING)
          .exec()
          .catch(() => undefined);
        log.error({ err, batches: items.length, list: DEAD_LETTER }, 'event batches kept failing; set aside');
        attempts = 0;
      } else {
        log.error({ err, attempt: attempts }, 'event ingest failed; the batches stay queued and are retried');
      }
      await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** (attempts - 1), 15_000)));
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
// Data retention, once a day at 03:17 server time.
const maintenanceQueue = new Queue('maintenance', {
  connection,
  defaultJobOptions: { removeOnComplete: 50, removeOnFail: 50, attempts: 2, backoff: { type: 'fixed', delay: 60_000 } },
});
void maintenanceQueue
  .upsertJobScheduler('retention-daily', { pattern: '17 3 * * *' }, { name: 'retention' })
  .catch((err: Error) => log.error({ err: err.message }, 'could not schedule the retention job'));
// Meeting policies in Valkey, every 5 minutes (the job id keeps one schedule however many workers run).
void maintenanceQueue
  .upsertJobScheduler('policy-sync', { every: 5 * 60_000 }, { name: 'policy-sync' })
  .catch((err: Error) => log.error({ err: err.message }, 'could not schedule the policy sync'));
const maintenanceWorker = new Worker(
  'maintenance',
  async (job) => {
    if (job.name !== 'policy-sync') return runRetention(db, log, config.retention);
    const result = await syncPolicies(db, writer, log);
    metrics.policySyncs.inc({ mode: result.mode });
    return result;
  },
  { connection },
);

for (const w of [insightsWorker, emailWorker, maintenanceWorker]) {
  w.on('failed', (job, err) => {
    metrics.jobsFailed.inc({ queue: w.name });
    log.error({ job: job?.id, queue: w.name, err: err.message }, 'job failed');
  });
}

void readEvents();
log.info({ name: config.workerName }, 'DMeet worker running');

async function stop() {
  running = false;
  log.info('shutting down');
  setTimeout(() => process.exit(0), 5000).unref();
  await Promise.allSettled([insightsWorker.close(), emailWorker.close(), maintenanceWorker.close(), insightsQueue.close(), maintenanceQueue.close()]);
  stopMetrics();
  reader.disconnect();
  writer.disconnect();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
