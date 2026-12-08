import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** A raised surface: panels, dialogs, settings groups. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-border bg-surface shadow-soft transition-colors', className)} {...props} />;
}
