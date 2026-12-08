import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QualityPointDto } from '@dmeet/contracts';
import { useFormat } from '@dmeet/shared';
import { Typography } from '@/components/ui';
import { useElementSize } from '@/hooks/use-element-size';

const MAX_SERIES = 8;
const HEIGHT = 220;
const M = { top: 12, right: 16, bottom: 28, left: 40 };

interface Series {
  id: string;
  name: string;
  color: string;
  /** at (ms) → worst packet loss of that person in the bucket */
  values: Map<number, number>;
}

/**
 * Packet loss per person over the session (30 s buckets, worst stream of each person).
 * One measure on one axis; series colors follow the person in a fixed order. The participants
 * table next to it is the table view of the same numbers.
 */
export function QualityChart({ points, names }: { points: QualityPointDto[]; names: Map<string, string> }) {
  const { t } = useTranslation();
  const { time, number } = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(ref);
  const [hover, setHover] = useState<number | null>(null);

  const { series, times, maxY } = useMemo(() => {
    const byPerson = new Map<string, Map<number, number>>();
    const count = new Map<string, number>();
    for (const p of points) {
      if (p.lossPct === null) continue;
      const at = Date.parse(p.at);
      const m = byPerson.get(p.participantId) ?? new Map<number, number>();
      m.set(at, Math.max(m.get(at) ?? 0, p.lossPct));
      byPerson.set(p.participantId, m);
      count.set(p.participantId, (count.get(p.participantId) ?? 0) + 1);
    }
    // Keep the order people first appear in, so a person keeps their color.
    const ids = [...byPerson.keys()];
    const keep = ids.length > MAX_SERIES ? ids.slice(0, MAX_SERIES - 1) : ids;
    const list: Series[] = keep.map((id, i) => ({ id, name: names.get(id) ?? id.slice(0, 6), color: `var(--series-${i + 1})`, values: byPerson.get(id)! }));
    if (ids.length > MAX_SERIES) {
      const other = new Map<number, number>();
      for (const id of ids.slice(MAX_SERIES - 1)) for (const [at, v] of byPerson.get(id)!) other.set(at, Math.max(other.get(at) ?? 0, v));
      list.push({ id: 'other', name: `+${ids.length - MAX_SERIES + 1}`, color: 'var(--fg-subtle)', values: other });
    }
    const all = [...new Set(points.map((p) => Date.parse(p.at)))].sort((a, b) => a - b);
    const top = Math.max(5, ...list.flatMap((s) => [...s.values.values()]));
    return { series: list, times: all, maxY: Math.ceil(top / 5) * 5 };
  }, [points, names]);

  if (!series.length || times.length < 2) {
    return <Typography variant="description">{t('insights.noQuality')}</Typography>;
  }

  const w = Math.max(width, 280);
  const x0 = times[0]!;
  const x1 = times[times.length - 1]!;
  const x = (at: number) => M.left + ((at - x0) / (x1 - x0)) * (w - M.left - M.right);
  const y = (v: number) => M.top + (1 - v / maxY) * (HEIGHT - M.top - M.bottom);
  const yTicks = [0, maxY / 2, maxY];
  const xTicks = [x0, x0 + (x1 - x0) / 2, x1];
  const path = (s: Series) => {
    let d = '';
    let pen = false;
    for (const at of times) {
      const v = s.values.get(at);
      if (v === undefined) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${x(at).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const nearest = (clientX: number) => {
    const rect = ref.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = times[0]!;
    for (const at of times) if (Math.abs(x(at) - px) < Math.abs(x(best) - px)) best = at;
    return best;
  };
  const tooltipLeft = hover !== null ? Math.min(Math.max(x(hover) + 12, 0), w - 180) : 0;

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label={t('insights.lossSeries')}>
        {series.map((s) => (
          <li key={s.id} className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
            <span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} aria-hidden />
            <span dir="auto">{s.name}</span>
          </li>
        ))}
      </ul>
      <div ref={ref} className="relative" dir="ltr">
        <svg
          width={w}
          height={HEIGHT}
          role="img"
          aria-label={t('insights.chartLabel')}
          onMouseMove={(e) => setHover(nearest(e.clientX))}
          onMouseLeave={() => setHover(null)}
          className="block max-w-full overflow-visible"
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={w - M.right} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
              <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-fg-subtle text-[11px] tabular-nums">
                {number(v)}%
              </text>
            </g>
          ))}
          {xTicks.map((at, i) => (
            <text key={at} x={x(at)} y={HEIGHT - 8} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} className="fill-fg-subtle text-[11px] tabular-nums">
              {time(at)}
            </text>
          ))}
          {series.map((s) => (
            <path key={s.id} d={path(s)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={HEIGHT - M.bottom} className="stroke-fg-subtle" strokeWidth={1} strokeDasharray="3 3" />
              {series.map((s) => {
                const v = s.values.get(hover);
                return v === undefined ? null : <circle key={s.id} cx={x(hover)} cy={y(v)} r={4} fill={s.color} className="stroke-surface" strokeWidth={2} />;
              })}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-2 z-10 w-44 rounded-xl border border-border bg-surface p-2.5 text-xs shadow-float" style={{ left: tooltipLeft }}>
            <div className="mb-1 font-semibold text-fg">{time(hover)}</div>
            {series.map((s) => {
              const v = s.values.get(hover);
              if (v === undefined) return null;
              return (
                <div key={s.id} className="flex items-center gap-1.5 text-fg-muted">
                  <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {s.name}
                  </span>
                  <span className="tabular-nums text-fg">{number(v)}%</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
