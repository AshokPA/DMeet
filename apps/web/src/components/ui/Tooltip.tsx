import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TooltipProps {
  content: ReactNode;
  side?: 'top' | 'bottom';
  /** center (default) or end: line the tooltip up with the trigger's end edge, for triggers at a panel's edge. */
  align?: 'center' | 'end';
  /** Hide the tooltip (e.g. while a menu from the same button is open). */
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

/** A small hint shown on hover and keyboard focus. Purely visual: give the trigger its own aria-label. */
export function Tooltip({ content, side = 'top', align = 'center', disabled, className, children }: TooltipProps) {
  return (
    <span className={cn('group/tooltip relative inline-flex', className)}>
      {children}
      {!disabled && (
        <span
          role="presentation"
          className={cn(
            'pointer-events-none absolute z-50',
            align === 'end' ? 'end-0' : 'start-1/2 -translate-x-1/2 rtl:translate-x-1/2',
            'whitespace-nowrap rounded-lg bg-fg px-2.5 py-1.5 text-xs font-medium text-canvas shadow-float',
            // Not rendered until shown: a hidden tooltip that still took space widened scrolling panels
            // (a horizontal scrollbar in the People panel). It fades in from @starting-style.
            'hidden transition-opacity delay-0 duration-150 starting:opacity-0',
            'group-hover/tooltip:block group-hover/tooltip:delay-300 group-has-[:focus-visible]/tooltip:block',
            side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}
