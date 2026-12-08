import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TooltipProps {
  content: ReactNode;
  side?: 'top' | 'bottom';
  /** Hide the tooltip (e.g. while a menu from the same button is open). */
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

/** A small hint shown on hover and keyboard focus. Purely visual: give the trigger its own aria-label. */
export function Tooltip({ content, side = 'top', disabled, className, children }: TooltipProps) {
  return (
    <span className={cn('group/tooltip relative inline-flex', className)}>
      {children}
      {!disabled && (
        <span
          role="presentation"
          className={cn(
            'pointer-events-none absolute start-1/2 z-50 -translate-x-1/2 rtl:translate-x-1/2',
            'whitespace-nowrap rounded-lg bg-fg px-2.5 py-1.5 text-xs font-medium text-canvas shadow-float',
            'opacity-0 transition-opacity delay-0 duration-150',
            'group-hover/tooltip:opacity-100 group-hover/tooltip:delay-300 group-has-[:focus-visible]/tooltip:opacity-100',
            side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}
