import { formatErrorMessage, API_INVALID_INPUT, type ErrorDef, type ErrorParams } from '@dmeet/core/errors';
import type { ApiErrorCode } from '@dmeet/contracts';
import type { ZodType } from 'zod';

/**
 * A registry entry the API may send: it has an HTTP status, and its REST code (`apiCode`, or `code`
 * when they're the same) is one of API_ERROR_CODES. A WebSocket-only entry fails to typecheck here.
 */
export type ApiErrorDef = ErrorDef & { readonly status: number } & ({ readonly code: ApiErrorCode; readonly apiCode?: undefined } | { readonly apiCode: ApiErrorCode });

/** An expected failure, sent as `{ error: { code, message, errorId, ref, params? } }` with the entry's HTTP status. */
export class ApiError extends Error {
  readonly params?: ErrorParams;
  override readonly cause?: unknown;
  /** Set for framework errors whose status isn't the entry's (a 4xx the framework chose). */
  private readonly statusOverride?: number;

  constructor(
    readonly def: ApiErrorDef,
    opts: { params?: ErrorParams; cause?: unknown; status?: number } = {},
  ) {
    super(formatErrorMessage(def, opts.params));
    this.params = opts.params;
    this.cause = opts.cause;
    this.statusOverride = opts.status;
  }

  /** The REST code: `apiCode` when the entry has one. */
  get code(): ApiErrorCode {
    const d = this.def;
    return d.apiCode !== undefined ? d.apiCode : d.code;
  }
  get errorId(): number {
    return this.def.id;
  }
  get status(): number {
    return this.statusOverride ?? this.def.status;
  }
}

/** Validate input with a contracts schema; the first problem becomes 90001 with `field` and `issue`. */
export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ApiError(API_INVALID_INPUT, { params: { field: issue?.path.length ? issue.path.join('.') : 'body', issue: issue?.message ?? 'Invalid request.' } });
}
