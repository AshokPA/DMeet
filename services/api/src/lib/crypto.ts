import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { config } from '../config.js';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** 32 random bytes, URL-safe. Stored only as sha256. */
export const randomToken = () => randomBytes(32).toString('base64url');

/** IPs are never stored raw. */
export const hashIp = (ip: string | undefined) => (ip ? sha256(`ip:${config.jwtSecret}:${ip}`).slice(0, 32) : null);

// argon2id (the library default) with its default cost (memory 19 MiB, 2 passes), as OWASP recommends.
export const hashPassword = (password: string) => hash(password);
export const verifyPassword = (passwordHash: string, password: string) => verify(passwordHash, password).catch(() => false);
/** Spends the same time as a real check when the account doesn't exist. */
const DUMMY = hash('dmeet-dummy-password');
export const fakeVerify = async () => {
  await verify(await DUMMY, 'not-the-password').catch(() => false);
  return false;
};

const key = () => Buffer.from(config.dataKeyHex, 'hex');

/** AES-256-GCM for values hosts must read back (meeting passcodes). */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function decrypt(blob: string): string {
  const raw = Buffer.from(blob, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

const LETTERS = 'abcdefghijkmnopqrstuvwxyz';
/** Meeting code like Google Meet's: abc-defg-hij. */
/** Compares two secrets in constant time, so the time taken does not reveal how much of a guess was right. */
export function sameSecret(a: string, b: string): boolean {
  // Hash first: timingSafeEqual needs equal lengths, and this hides the length too.
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function meetingCode(): string {
  const part = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return `${part(3)}-${part(4)}-${part(3)}`;
}

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'org'}-${randomBytes(3).toString('hex')}`;
}
