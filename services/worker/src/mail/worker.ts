import { DelayedError, Queue, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { EMAIL_QUEUE, MAIL_STATUS_KEY, MAIL_STATUS_TTL_SEC, mailWorks, type EmailJob, type MailStatus } from '@dmeet/contracts';
import { safeError, type Db } from '@dmeet/db';
import { config } from '../config.js';
import { metrics } from '../metrics.js';
import { Budget } from './budget.js';
import { resetLinks } from './password-reset.js';
import { sendEmail, type Outcome, type SendDeps } from './send.js';
import { Mailbox, type StoredState } from './status.js';
import { createMailer } from './transport.js';

/** Mailboxes also limit how fast they take email. */
const PER_MINUTE = 30;

/**
 * Sends the queued emails and keeps the mailbox's status in Valkey for the API. Finished jobs leave
 * nothing behind: their data holds links and addresses.
 */
export function startEmail({ url, redis, db, log: parent }: { url: string; redis: Redis; db: Db; log: Logger }) {
  const log = parent.child({ part: 'email' });
  const connection = { url };
  const setup = config.mail;
  const mailer = setup.state === 'on' ? createMailer(setup.settings) : null;
  const budget = setup.state === 'on' ? new Budget(redis, setup.settings.dailyLimit) : null;
  const queue = new Queue<EmailJob>(EMAIL_QUEUE, { connection });
  queue.on('error', (err) => log.warn({ err: err.message }, 'email queue error'));

  const read = async (): Promise<MailStatus | null> => {
    const raw = await redis.get(MAIL_STATUS_KEY);
    return raw ? (JSON.parse(raw) as MailStatus) : null;
  };
  const write = async ({ state, since, retryAt }: StoredState) => {
    const [waiting, sentLast24h, oldest] = await Promise.all([queue.getJobCountByTypes('wait', 'prioritized', 'delayed'), budget?.sentLast24h() ?? 0, oldestWaiting(queue)]);
    metrics.emailWaiting.set(waiting);
    metrics.emailOldestSeconds.set(oldest ? Math.max(0, (Date.now() - oldest) / 1000) : 0);
    metrics.emailsLast24h.set(sentLast24h);
    metrics.mailboxOk.set(mailWorks(state) ? 1 : 0);
    const status: MailStatus = { state, since, ...(retryAt ? { retryAt } : {}), sentLast24h, dailyLimit: budget?.dailyLimit ?? 0, waiting };
    await redis.set(MAIL_STATUS_KEY, JSON.stringify(status), 'EX', MAIL_STATUS_TTL_SEC);
  };
  const mailbox = new Mailbox({
    ...(setup.state === 'on' ? {} : { fixed: setup.state }),
    verify: async () => mailer?.verify(),
    read,
    write,
    unpause: async () => void (await queue.removeRateLimitKey()),
    log,
  });
  const deps: SendDeps = { setup, mailer, mailbox, budget, resets: resetLinks(db, config.publicWebUrl), publicWebUrl: config.publicWebUrl, log };

  const worker = new Worker<EmailJob>(
    EMAIL_QUEUE,
    async (job: Job<EmailJob>, token) => {
      const outcome = await sendEmail({ id: job.id ?? '', timestamp: job.timestamp, data: job.data }, deps).catch(
        // Valkey or the database: the error can hold a query's values, and BullMQ keeps it with the job.
        (err: unknown): Outcome => ({ do: 'retry', why: safeError(err).message.slice(0, 300) }),
      );
      const count = (result: string) => metrics.emails.inc({ template: job.data.template, result });
      switch (outcome.do) {
        case 'finish':
          count(outcome.result);
          log.info({ job: job.id, template: job.data.template, result: outcome.result }, 'email finished');
          return;
        case 'pause':
          count(outcome.reason);
          // Kept in Valkey, so it holds for every worker. It works because this worker has a limiter.
          await queue.rateLimit(outcome.ms);
          throw Worker.RateLimitError();
        case 'postpone':
          count('postponed');
          await job.moveToDelayed(Date.now() + outcome.ms, token);
          throw new DelayedError();
        case 'retry':
          count('retried');
          throw new Error(outcome.why);
      }
    },
    { connection, concurrency: 2, limiter: { max: PER_MINUTE, duration: 60_000 }, autorun: false },
  );
  worker.on('error', (err) => log.warn({ err: err.message }, 'email worker error'));
  worker.on('failed', (job, err) => {
    const gaveUp = !!job && job.attemptsMade >= (job.opts.attempts ?? 1);
    const fields = { job: job?.id, template: job?.data.template, tries: job?.attemptsMade, why: err.message };
    if (!gaveUp) return log.info(fields, 'email will be tried again');
    metrics.emails.inc({ template: job.data.template, result: 'gave_up' });
    log.error(fields, 'email gave up');
  });

  const tick = () => mailbox.tick().catch((err: Error) => log.warn({ err: err.message }, 'could not update the email status'));
  const timer = setInterval(() => void tick(), 60_000);

  let closed = false;
  const start = async () => {
    if (setup.state === 'misconfigured') log.warn({ setting: setup.setting }, 'email is off: this setting is missing or not valid');
    else if (setup.state === 'off') log.info('email is off: no mailbox is set up');
    try {
      // Jobs finished by an older release still hold links and addresses.
      const [done, failed] = await Promise.all([queue.clean(0, 0, 'completed'), queue.clean(0, 0, 'failed')]);
      if (done.length + failed.length) log.info({ jobs: done.length + failed.length }, 'removed old email jobs');
      await mailbox.check();
    } catch (err) {
      log.warn({ err: (err as Error).message }, 'the email start-up checks did not finish');
    }
    if (!closed) await worker.run();
  };
  void start().catch((err: Error) => log.error({ err: err.message }, 'the email worker stopped'));

  return {
    async close() {
      closed = true;
      clearInterval(timer);
      await Promise.allSettled([worker.close(), queue.close()]);
      mailer?.close();
    },
  };
}

/** When the oldest of the next emails to send was queued (ms). */
async function oldestWaiting(queue: Queue<EmailJob>): Promise<number | undefined> {
  const jobs = await queue.getJobs(['wait', 'prioritized', 'delayed'], 0, 99, true);
  return jobs.reduce<number | undefined>((oldest, job) => (job && (oldest === undefined || job.timestamp < oldest) ? job.timestamp : oldest), undefined);
}
