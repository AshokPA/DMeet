import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Typography } from './Typography';

export const fieldStyles =
  'h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-fg placeholder:text-fg-subtle transition-shadow focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15 disabled:opacity-60';

export type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  /** Visually hide the label (still read by screen readers). */
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  startIcon?: LucideIcon;
  containerClassName?: string;
};

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hideLabel, hint, error, startIcon: StartIcon, className, containerClassName, id, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className={cn('space-y-1.5', containerClassName)}>
      {label && (
        <Typography as="label" htmlFor={inputId} variant="label" className={cn('block', hideLabel && 'sr-only')}>
          {label}
        </Typography>
      )}
      <div className="relative">
        {StartIcon && (
          <StartIcon aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-fg-subtle" />
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={cn(fieldStyles, StartIcon && 'ps-10', error && 'border-danger focus:ring-danger/15', className)}
          {...props}
        />
      </div>
      {error ? (
        <Typography id={`${inputId}-error`} variant="caption" tone="danger" role="alert">
          {error}
        </Typography>
      ) : (
        hint && (
          <Typography id={`${inputId}-hint`} variant="caption">
            {hint}
          </Typography>
        )
      )}
    </div>
  );
});
