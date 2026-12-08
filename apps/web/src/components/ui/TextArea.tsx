import { forwardRef, useId, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { fieldStyles } from './TextField';
import { Typography } from './Typography';

export type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: ReactNode;
  error?: ReactNode;
  containerClassName?: string;
};

/** Multi-line text field, same look as TextField. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea({ label, hint, error, className, containerClassName, id, rows = 3, ...props }, ref) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn('space-y-1.5', containerClassName)}>
      {label && (
        <Typography as="label" htmlFor={inputId} variant="label" className="block">
          {label}
        </Typography>
      )}
      <textarea
        ref={ref}
        id={inputId}
        rows={rows}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
        className={cn(fieldStyles, 'h-auto resize-y py-2.5', error && 'border-danger focus:ring-danger/15', className)}
        {...props}
      />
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
