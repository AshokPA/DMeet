import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';

/** A mail server on this machine. It delivers nothing; tests choose what it refuses. */
export async function fakeMailServer(options: { host?: string; password?: string } = {}) {
  const received: { to: string[]; raw: string }[] = [];
  /** Answers for the next recipients, e.g. `[451, 'Try later']`; after them, everything is accepted. */
  const refuseNext: [code: number, text: string][] = [];
  const server = new SMTPServer({
    authOptional: !options.password,
    disabledCommands: ['STARTTLS'],
    allowInsecureAuth: true,
    logger: false,
    onAuth: (auth, _session, done) =>
      auth.password === options.password ? done(null, { user: auth.username }) : done(Object.assign(new Error('5.7.8 Username and Password not accepted'), { responseCode: 535 })),
    onRcptTo: (_address, _session, done) => {
      const refusal = refuseNext.shift();
      done(refusal ? Object.assign(new Error(refusal[1]), { responseCode: refusal[0] }) : null);
    },
    onData(stream, session, done) {
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', () => {
        received.push({ to: session.envelope.rcptTo.map((r) => r.address), raw: Buffer.concat(chunks).toString('utf8') });
        done();
      });
    },
  });
  server.on('error', () => {});
  await new Promise<void>((resolve) => server.listen(0, options.host ?? '127.0.0.1', () => resolve()));
  return {
    port: (server.server.address() as AddressInfo).port,
    received,
    refuseNext,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
