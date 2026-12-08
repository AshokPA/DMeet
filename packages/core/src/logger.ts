export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

export interface Logger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

/** Logger that prefixes "[dmeet]" and drops messages below `level`. */
export function createLogger(level: LogLevel, sink: Logger = console): Logger {
  const enabled = (l: LogLevel) => ORDER[l] >= ORDER[level];
  return {
    debug: (...a) => enabled('debug') && sink.debug('[dmeet]', ...a),
    info: (...a) => enabled('info') && sink.info('[dmeet]', ...a),
    warn: (...a) => enabled('warn') && sink.warn('[dmeet]', ...a),
    error: (...a) => enabled('error') && sink.error('[dmeet]', ...a),
  };
}
