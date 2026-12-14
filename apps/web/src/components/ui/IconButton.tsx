import { forwardRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { buttonStyles, type ButtonProps } from './Button';
import { Tooltip } from './Tooltip';

export type IconButtonProps = Omit<ButtonProps, 'startIcon' | 'endIcon' | 'children' | 'fullWidth'> & {
  icon: LucideIcon;
  /** Required: read by screen readers and shown as the tooltip. */
  label: string;
  /** Show the label as a tooltip on hover/focus. Default true. */
  tooltip?: boolean;
  tooltipSide?: 'top' | 'bottom';
  /** end: the tooltip opens inward from the button's end edge (buttons at a panel's edge). */
  tooltipAlign?: 'center' | 'end';
  /** Mirror the icon in right-to-left languages (arrows, send). */
  flipInRtl?: boolean;
  /** A small dot or count in the corner. */
  badge?: number | boolean;
};

/** A square button with only an icon. <IconButton icon={Mic} label="Mute" variant="secondary" /> */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    icon: Icon,
    label,
    tooltip = true,
    tooltipSide = 'top',
    tooltipAlign = 'center',
    flipInRtl,
    badge,
    variant = 'ghost',
    size,
    shape,
    loading,
    disabled,
    className,
    type = 'button',
    ...props
  },
  ref,
) {
  // A visible count is part of the name ("Chat 3"), so voice control users can say what they see.
  const name = typeof badge === 'number' && badge > 0 ? `${label} ${badge > 99 ? '99+' : badge}` : label;
  const button = (
    <button ref={ref} type={type} aria-label={name} disabled={disabled || loading} className={cn(buttonStyles({ variant, size, shape, iconOnly: true }), className)} {...props}>
      {loading ? <LoaderCircle className="animate-spin" aria-hidden /> : <Icon aria-hidden className={cn(flipInRtl && 'rtl:-scale-x-100')} />}
      {badge !== undefined && badge !== false && badge !== 0 && (
        <span
          className={cn(
            'absolute -end-1 -top-1 flex min-w-5 items-center justify-center rounded-full border-2 border-surface bg-primary px-1 text-[11px] font-semibold leading-4 text-primary-fg',
            badge === true && 'size-3.5 min-w-0 px-0',
          )}
        >
          {badge === true ? null : badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
  return tooltip ? (
    <Tooltip content={label} side={tooltipSide} align={tooltipAlign}>
      {button}
    </Tooltip>
  ) : (
    button
  );
});
