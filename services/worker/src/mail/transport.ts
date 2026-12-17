import { createTransport } from 'nodemailer';
import { isLocalHost, type MailSettings } from './settings.js';
import type { RenderedEmail } from './render.js';

export interface Mailer {
  /** Sends one message. Rejects with Nodemailer's error (see classify.ts). */
  send: (message: RenderedEmail & { to: string; messageId: string }) => Promise<void>;
  /** Signs in without sending anything. */
  verify: () => Promise<void>;
  close: () => void;
}

/**
 * Plain SMTP with Nodemailer, from settings only. Port 465 is encrypted from the start; any other port
 * must upgrade with STARTTLS or nothing is sent. Only a mail catcher on this machine may be unencrypted.
 */
export function createMailer(settings: MailSettings): Mailer {
  const local = isLocalHost(settings.host);
  const transport = createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.port === 465,
    requireTLS: !local,
    ignoreTLS: local,
    tls: { minVersion: 'TLSv1.2' },
    ...(settings.user ? { auth: { user: settings.user, pass: settings.password } } : {}),
    // Nodemailer's defaults wait minutes.
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    // Our messages never load a file or a URL.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    async send({ to, messageId, subject, html, text }) {
      await transport.sendMail({
        from: { name: settings.fromName, address: settings.from },
        ...(settings.replyTo ? { replyTo: settings.replyTo } : {}),
        // As an object, so nothing in it can be read as a second recipient.
        to: { name: '', address: to },
        subject,
        html,
        text,
        messageId: `<${messageId}@${settings.from.split('@')[1]}>`,
        // Asks out-of-office replies not to answer.
        headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
      });
    },
    async verify() {
      await transport.verify();
    },
    close: () => transport.close(),
  };
}
