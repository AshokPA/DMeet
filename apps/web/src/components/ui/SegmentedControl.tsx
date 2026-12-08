import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface Segment<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  segments: Segment<T>[];
  /** Accessible name of the group. */
  label: string;
  className?: string;
}

/** Pick one of a few options, e.g. Light / Dark / System. */
export function SegmentedControl<T extends string>({ value, onValueChange, segments, label, className }: SegmentedControlProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-xl bg-surface-muted p-1', className)}>
      {segments.map(({ value: v, label: l, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onValueChange(v)}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
            value === v ? 'bg-surface text-fg shadow-soft' : 'text-fg-muted hover:text-fg',
          )}
        >
          {Icon && <Icon aria-hidden className="size-4" />}
          {l}
        </button>
      ))}
    </div>
  );
}
