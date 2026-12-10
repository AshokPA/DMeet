import { useCallback, useMemo } from 'react';
import { usePreferences } from '../stores/preferences';

type DateInput = Date | number | string;
const toDate = (v: DateInput) => (v instanceof Date ? v : new Date(v));

/** Locale-aware formatters for the current language. */
export function useFormat() {
  const language = usePreferences((s) => s.language);
  const formats = useMemo(
    () => ({
      time: new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }),
      date: new Intl.DateTimeFormat(language, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
      dateTime: new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
      number: new Intl.NumberFormat(language),
      relative: new Intl.RelativeTimeFormat(language, { numeric: 'auto' }),
    }),
    [language],
  );
  const time = useCallback((value: DateInput) => formats.time.format(toDate(value)), [formats]);
  const date = useCallback((value: DateInput) => formats.date.format(toDate(value)), [formats]);
  const dateTime = useCallback((value: DateInput) => formats.dateTime.format(toDate(value)), [formats]);
  const number = useCallback((value: number) => formats.number.format(value), [formats]);
  /** 1:05:09 or 5:09 */
  const duration = useCallback((seconds: number) => {
    const s = Math.max(0, Math.round(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  }, []);
  /** "in 2 days", "in 5 hours", "3 minutes ago": the largest whole unit, from now. */
  const relative = useCallback(
    (value: DateInput, now: number = Date.now()) => {
      const seconds = (toDate(value).getTime() - now) / 1000;
      const abs = Math.abs(seconds);
      const [n, unit]: [number, Intl.RelativeTimeFormatUnit] = abs < 3600 ? [seconds / 60, 'minute'] : abs < 86_400 ? [seconds / 3600, 'hour'] : [seconds / 86_400, 'day'];
      return formats.relative.format(Math.trunc(n) || Math.sign(seconds), unit);
    },
    [formats],
  );
  return { time, date, dateTime, number, duration, relative };
}
