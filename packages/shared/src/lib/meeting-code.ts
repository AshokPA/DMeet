/** Meeting ids the server accepts. */
const MEETING_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const REACTIONS = ['👍', '❤️', '😂', '🎉', '👏', '😮'] as const;

export function isValidMeetingCode(code: string): boolean {
  return MEETING_ID.test(code);
}

/** A friendly random code like "kdr-wpxa-mte". */
export function generateMeetingCode(): string {
  const letters = 'abcdefghijkmnopqrstuvwxyz';
  const part = (n: number) =>
    Array.from({ length: n }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  return `${part(3)}-${part(4)}-${part(3)}`;
}

/** Accepts a bare code or a full meeting link and returns the code ('' if none). */
export function parseMeetingCode(input: string): string {
  const value = input.trim();
  if (!value) return '';
  const match = /^[a-z][a-z0-9+.-]*:\/\/[^/]+\/([^?#]*)/i.exec(value);
  if (!match) return value;
  return decodeURIComponent(match[1]?.split('/').filter(Boolean).pop() ?? '');
}

/** The shareable link for a meeting. `baseUrl` is the web app's origin, e.g. https://meet.example.com. */
export function meetingLink(code: string, baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(code)}`;
}
