/**
 * An error as it may be logged. A failed query's error carries the values it was sent with (a
 * password hash, a token, an email), in its message, its stack and its `params`; PostgreSQL's own
 * `detail` repeats them too. This keeps what helps to find the bug (the SQL with its $1 placeholders,
 * the PostgreSQL code, the constraint, where it was thrown) and drops every value.
 */
export interface SafeError {
  type: string;
  message: string;
  stack?: string;
  code?: string;
  constraint?: string;
  table?: string;
  cause?: SafeError;
}

type Fields = Partial<Record<'code' | 'query' | 'params' | 'constraint_name' | 'table_name' | 'severity', unknown>> & { cause?: unknown };

const text = (v: unknown) => (typeof v === 'string' ? v : undefined);

export function safeError(err: unknown, depth = 0): SafeError {
  if (!(err instanceof Error)) return { type: typeof err, message: typeof err === 'string' ? err : 'not an error' };
  const e = err as Error & Fields;
  const failedQuery = 'query' in e && 'params' in e;
  // PostgreSQL quotes the offending value in some messages (invalid input syntax for type uuid: "…").
  const fromPostgres = e.name === 'PostgresError' || typeof e.severity === 'string';
  const message = failedQuery ? `Failed query: ${text(e.query) ?? ''}` : fromPostgres && text(e.code)?.startsWith('22') ? e.message.replace(/"[^"]*"/g, '"…"') : e.message;
  // The stack starts with the message: keep only its frames.
  const frames = e.stack?.split('\n').filter((line) => /^\s+at /.test(line));
  const cause = e.cause !== undefined && depth < 3 ? safeError(e.cause, depth + 1) : undefined;
  // Loggers fold a cause into the message, so what PostgreSQL said is repeated at the top.
  const code = text(e.code) ?? cause?.code;
  const constraint = text(e.constraint_name) ?? cause?.constraint;
  const table = text(e.table_name) ?? cause?.table;
  return {
    type: e.name,
    message,
    ...(frames?.length ? { stack: frames.join('\n') } : {}),
    ...(code ? { code } : {}),
    ...(constraint ? { constraint } : {}),
    ...(table ? { table } : {}),
    ...(cause ? { cause } : {}),
  };
}
