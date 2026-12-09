import type { ReactNode } from 'react';
import { Check, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Typography } from './Typography';

/** A vertical list of actions, used inside a Popover. */
export function Menu({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div role="menu" aria-label={label} className={cn('flex min-w-56 flex-col', className)}>
      {children}
    </div>
  );
}

export interface MenuItemProps {
  icon?: LucideIcon;
  label: string;
  description?: string;
  tone?: 'default' | 'danger';
  /** One choice of several (a radio item): shows a check when chosen. */
  checked?: boolean;
  onSelect: () => void;
  'data-testid'?: string;
}

export function MenuItem({ icon: Icon, label, description, tone = 'default', checked, onSelect, 'data-testid': testId }: MenuItemProps) {
  const radio = checked !== undefined;
  return (
    <button
      type="button"
      role={radio ? 'menuitemradio' : 'menuitem'}
      aria-checked={radio ? checked : undefined}
      data-testid={testId}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start transition-colors',
        tone === 'danger' ? 'text-danger hover:bg-danger-soft' : 'text-fg hover:bg-surface-muted',
      )}
    >
      {Icon && <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0" />}
      <span className="min-w-0 flex-1 space-y-0.5">
        <Typography variant="label" tone="inherit" className="block leading-snug">
          {label}
        </Typography>
        {description && (
          <Typography variant="caption" className="block">
            {description}
          </Typography>
        )}
      </span>
      {radio && <Check aria-hidden className={cn('mt-0.5 size-[18px] shrink-0 text-primary', !checked && 'invisible')} />}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}
