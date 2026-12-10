import type { ApiErrorCode } from '@dmeet/contracts';
import type { ZodType } from 'zod';

const STATUS: Record<ApiErrorCode, number> = {
  'invalid-request': 400,
  unauthorized: 401,
  'sign-in-required': 401,
  forbidden: 403,
  'company-only': 403,
  'passcode-required': 403,
  'passcode-wrong': 403,
  'not-found': 404,
  conflict: 409,
  'role-in-use': 409,
  'limit-reached': 409,
  'password-wrong': 403,
  'invitation-required': 403,
  'meeting-cancelled': 410,
  'meeting-ended': 410,
  'meeting-full': 409,
  'rate-limited': 429,
  'internal-error': 500,
};

/** An expected failure, sent as `{ error: { code, message } }` with the matching HTTP status. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
  get status(): number {
    return STATUS[this.code];
  }
}

export const notFound = (what = 'That item') => new ApiError('not-found', `${what} was not found.`);
export const forbidden = (message = 'You are not allowed to do this.') => new ApiError('forbidden', message);

/** Validate input with a contracts schema; the first problem becomes a 400. */
export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
  throw new ApiError('invalid-request', `${where}${issue?.message ?? 'Invalid request.'}`);
}
