import { DMeetError, type DMeetErrorCode } from '@dmeet/core';
import { formatErrorMessage, type ErrorDef, type ErrorParams } from '@dmeet/core/errors';

/** A DMeetError from a registry entry (304xx), the same shape the SDK's own errors have. */
export function effectError(def: ErrorDef, opts: { params?: ErrorParams; cause?: unknown } = {}): DMeetError {
  return new DMeetError(def.code as DMeetErrorCode, formatErrorMessage(def, opts.params), opts.cause, { errorId: def.id, params: opts.params });
}
