import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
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
  onSelect: () => void;
}

export function MenuItem({ icon: Icon, label, description, tone = 'default', onSelect }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start transition-colors',
        tone === 'danger' ? 'text-danger hover:bg-danger-soft' : 'text-fg hover:bg-surface-muted',
      )}
    >
      {Icon && <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0" />}
      <span className="min-w-0 space-y-0.5">
        <Typography variant="label" tone="inherit" className="block leading-snug">
          {label}
        </Typography>
        {description && (
          <Typography variant="caption" className="block">
            {description}
          </Typography>
        )}
      </span>
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}
