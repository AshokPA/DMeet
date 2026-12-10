import { sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { z, type ZodType } from 'zod';
import type { Page } from '@dmeet/contracts';
import { PAGE_LINK_INVALID } from '@dmeet/core/errors';
import { ApiError } from './errors.js';

/**
 * Cursor pagination. A cursor is opaque to clients: base64url JSON of where the last page ended.
 *
 * Keyset lists (newest first) carry the last row's timestamp, read from PostgreSQL as text so no
 * microseconds are lost (a JS Date keeps only milliseconds), and its id as a tie-break.
 */
export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeCursor<T>(raw: string | undefined, schema: ZodType<T>): T | null {
  if (!raw) return null;
  try {
    return schema.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
  } catch (err) {
    throw new ApiError(PAGE_LINK_INVALID, { cause: err });
  }
}

/** Keyset cursor for "newest first" lists: the last row's timestamp (as PostgreSQL text) and id. */
export const keysetCursor = z.object({ t: z.string().min(10).max(40), id: z.string().uuid() });
export type KeysetCursor = z.infer<typeof keysetCursor>;

/** The column as text with full precision, to put in a cursor. */
export const cursorText = (column: AnyColumn) => sql<string>`${column}::text`;

/** Rows after the cursor, for a list ordered by (time desc, id desc). Uses the (…, time) indexes. */
export function olderThan(time: AnyColumn, id: AnyColumn, cursor: KeysetCursor | null): SQL | undefined {
  return cursor ? sql`(${time}, ${id}) < (${cursor.t}::timestamptz, ${cursor.id}::uuid)` : undefined;
}

/**
 * Builds a page from `limit + 1` rows: the extra row only says whether there is a next page.
 * `cursorOf` turns the last row shown into the next cursor.
 */
export function toPage<R, T>(rows: R[], limit: number, map: (rows: R[]) => T[] | Promise<T[]>, cursorOf: (row: R) => unknown): Promise<Page<T>> {
  const more = rows.length > limit;
  const shown = more ? rows.slice(0, limit) : rows;
  const last = shown[shown.length - 1];
  return Promise.resolve(map(shown)).then((items) => ({ items, nextCursor: more && last ? encodeCursor(cursorOf(last)) : null }));
}
