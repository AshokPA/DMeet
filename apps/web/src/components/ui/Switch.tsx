import { useId } from 'react';
import { cn } from '@/lib/cn';
import { Typography } from './Typography';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
}

/** An on/off toggle, optionally with a label and description. */
export function Switch({ checked, onCheckedChange, label, description, disabled, className, 'data-testid': testId }: SwitchProps) {
  const id = useId();
  const control = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      data-testid={testId}
      aria-describedby={description ? `${id}-desc` : undefined}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn('relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors disabled:opacity-50', checked ? 'bg-primary' : 'bg-border-strong')}
    >
      <span className={cn('absolute start-0.5 size-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4 rtl:-translate-x-4')} />
    </button>
  );
  if (!label) return control;
  return (
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <div className="min-w-0 space-y-1">
        <Typography as="label" htmlFor={id} variant="label" className="block cursor-pointer">
          {label}
        </Typography>
        {description && (
          <Typography id={`${id}-desc`} variant="caption">
            {description}
          </Typography>
        )}
      </div>
      {control}
    </div>
  );
}
