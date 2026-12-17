/**
 * Sends one test email with the worker's mail settings and says what the mail server answered, never
 * the password.
 *   npm run mail-test -w @dmeet/worker -- <address> [ar]      (settings: services/worker/.env.local)
 * On the server: sudo dmeet-mail-test <address> [ar]
 */
import { config } from '../src/config.js';
import { classify, refusalCodes, type Refusal } from '../src/mail/classify.js';
import { formatUtc, renderEmail } from '../src/mail/render.js';
import { createMailer } from '../src/mail/transport.js';

const [address, language] = process.argv.slice(2);
if (!address?.includes('@')) {
  console.error('Usage: mail-test <address> [ar]');
  process.exit(1);
}

const ADVICE: Record<Refusal, string> = {
  rejected: 'The mailbox refused the sign-in or the sender. Check SMTP_USER, SMTP_PASSWORD (a Google app password) and MAIL_FROM, and look for a security alert in the mailbox.',
  limited: 'The mailbox has used up its sending limit for today.',
  unreachable: 'No secure connection to the mail server. Check SMTP_HOST and SMTP_PORT.',
  temporary: 'The mail server refused it for now. Try again in a few minutes.',
  address: 'The mail server refused this address.',
  message: 'The mail server refused the message.',
};

const { mail } = config;
if (mail.state === 'misconfigured') {
  console.error(`Email is off: ${mail.setting} is missing or not valid.`);
  process.exitCode = 1;
} else if (mail.state !== 'on') {
  console.error('Email is off: SMTP_USER and SMTP_PASSWORD are empty.');
  process.exitCode = 1;
} else {
  const { host, port, from } = mail.settings;
  const locale = language === 'ar' ? 'ar' : 'en';
  console.log(`Sending through ${host}:${port} as ${from}...`);
  const mailer = createMailer(mail.settings);
  try {
    const message = renderEmail({ message: 'test', locale, link: config.publicWebUrl, params: { at: formatUtc(new Date().toISOString(), locale) } });
    await mailer.send({ ...message, to: address, messageId: `test.${Date.now()}` });
    console.log('Accepted by the mail server. Look in the inbox, and in spam.');
  } catch (err) {
    const { code, smtp } = refusalCodes(err);
    console.error(`Not sent (${[code, smtp].filter(Boolean).join(', ') || 'unknown error'}). ${ADVICE[classify(err)]}`);
    process.exitCode = 1;
  } finally {
    mailer.close();
  }
}
