// A mail server on this machine that delivers nothing: it keeps every email it gets.
// The portal test uses it. `npm run dev:mail` prints what the worker sends (docs/start-locally.md, "Email").
import { pathToFileURL } from 'node:url';
import { SMTPServer } from 'smtp-server';

const decode = (text, encoding) => {
  if (/base64/i.test(encoding)) return Buffer.from(text, 'base64').toString('utf8');
  if (/quoted-printable/i.test(encoding)) {
    const bytes = text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  }
  return text;
};
const header = (block, name) => new RegExp(`^${name}:[ \\t]*((?:.*(?:\\r?\\n[ \\t].*)*))`, 'im').exec(block)?.[1].replace(/\r?\n[ \t]+/g, ' ') ?? '';
const words = (value) =>
  value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?utf-8\?([qb])\?(.*?)\?=/gi, (_, kind, text) => decode(/q/i.test(kind) ? text.replace(/_/g, ' ') : text, /q/i.test(kind) ? 'quoted-printable' : 'base64'));

/** The parts of an email the tests look at. */
function parse(raw, to) {
  const [head] = raw.split(/\r?\n\r?\n/);
  const boundary = /boundary="?([^";\r\n]+)"?/i.exec(head)?.[1];
  const part = (type) => {
    for (const piece of raw.split(`--${boundary}`)) {
      const at = piece.search(/\r?\n\r?\n/);
      if (at < 0 || !header(piece.slice(0, at), 'Content-Type').startsWith(type)) continue;
      return decode(piece.slice(at).trim(), header(piece.slice(0, at), 'Content-Transfer-Encoding'));
    }
    return '';
  };
  const text = part('text/plain');
  return { to, subject: words(header(head, 'Subject')), messageId: header(head, 'Message-ID'), text, html: part('text/html'), link: /https?:\/\/\S+/.exec(text)?.[0] ?? '' };
}

/** Starts it on localhost. `waitFor(address, n)` resolves with the nth email to that address. */
export async function startMailCatcher({ port = 0, onMail } = {}) {
  const mails = [];
  const server = new SMTPServer({
    authOptional: true,
    allowInsecureAuth: true,
    disabledCommands: ['STARTTLS'],
    logger: false,
    onData(stream, session, done) {
      const chunks = [];
      stream.on('data', (c) => chunks.push(c));
      stream.on('end', () => {
        const mail = parse(Buffer.concat(chunks).toString('utf8'), session.envelope.rcptTo.map((r) => r.address).join(', '));
        mails.push(mail);
        onMail?.(mail);
        done();
      });
    },
  });
  server.on('error', (err) => console.error(`mail catcher: ${err.message}`));
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const to = (address) => mails.filter((m) => m.to === address);
  return {
    port: server.server.address().port,
    mails,
    to,
    async waitFor(address, n = 1, ms = 20_000) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (to(address).length >= n) return to(address)[n - 1];
      throw new Error(`no email number ${n} to ${address}`);
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await startMailCatcher({ port: 1025, onMail: (m) => console.log(`\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}`) });
  console.log(`Mail catcher on localhost:${port}. Emails are shown here and delivered nowhere.`);
}
