import { useId, type SelectHTMLAttributes } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fieldStyles } from './TextField';
import { Typography } from './Typography';

export interface SelectOption {
  value: string;
  label: string;
}

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & {
  label?: string;
  hideLabel?: boolean;
  options: SelectOption[];
  onValueChange: (value: string) => void;
  startIcon?: LucideIcon;
  containerClassName?: string;
};

/** A native select (best on mobile and for accessibility), styled to match the inputs. */
export function Select({ label, hideLabel, options, onValueChange, startIcon: StartIcon, className, containerClassName, id, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={cn('space-y-1.5', containerClassName)}>
      {label && (
        <Typography as="label" htmlFor={selectId} variant="label" className={cn('block', hideLabel && 'sr-only')}>
          {label}
        </Typography>
      )}
      <div className="relative">
        {StartIcon && (
          <StartIcon aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-fg-subtle" />
        )}
        <select
          id={selectId}
          onChange={(e) => onValueChange(e.target.value)}
          className={cn(fieldStyles, 'cursor-pointer appearance-none truncate pe-10', StartIcon && 'ps-10', className)}
          {...props}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
      </div>
    </div>
  );
}
