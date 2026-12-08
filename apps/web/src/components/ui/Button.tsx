import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export const buttonStyles = cva(
  [
    'relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-medium',
    'transition-[background-color,color,box-shadow,transform] duration-200 ease-out active:scale-[0.96]',
    'disabled:pointer-events-none disabled:opacity-50',
  ],
  {
    variants: {
      variant: {
        primary: 'sheen bg-primary text-primary-fg shadow-sm hover:-translate-y-px hover:bg-primary-hover hover:shadow-[0_6px_18px_-6px_var(--primary)]',
        secondary: 'bg-surface-muted text-fg hover:bg-surface-hover',
        outline: 'border border-border-strong bg-transparent text-fg hover:bg-surface-muted',
        ghost: 'bg-transparent text-fg hover:bg-surface-muted',
        soft: 'bg-primary-soft text-primary-soft-fg hover:brightness-95 dark:hover:brightness-125',
        danger: 'bg-danger text-danger-fg shadow-sm hover:-translate-y-px hover:bg-danger-hover',
        'danger-soft': 'bg-danger-soft text-danger-soft-fg hover:brightness-95 dark:hover:brightness-125',
        link: 'h-auto bg-transparent p-0 text-primary underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 text-sm [&_svg]:size-4',
        md: 'h-10 px-4 text-sm [&_svg]:size-[18px]',
        lg: 'h-12 px-5 text-base [&_svg]:size-5',
        xl: 'h-14 px-6 text-base [&_svg]:size-6',
      },
      shape: {
        rounded: 'rounded-xl',
        pill: 'rounded-full',
      },
      iconOnly: {
        true: 'px-0',
      },
      fullWidth: {
        true: 'w-full',
      },
    },
    compoundVariants: [
      { iconOnly: true, size: 'sm', class: 'w-8' },
      { iconOnly: true, size: 'md', class: 'w-10' },
      { iconOnly: true, size: 'lg', class: 'w-12' },
      { iconOnly: true, size: 'xl', class: 'w-14' },
    ],
    defaultVariants: { variant: 'primary', size: 'md', shape: 'rounded' },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  Omit<VariantProps<typeof buttonStyles>, 'iconOnly'> & {
    /** Icon before the label (on the left in LTR, on the right in RTL). */
    startIcon?: LucideIcon;
    /** Icon after the label. */
    endIcon?: LucideIcon;
    /** Show a spinner and disable the button. */
    loading?: boolean;
    children?: ReactNode;
  };

/**
 * <Button>Label</Button>
 * <Button startIcon={Plus}>Label with icon first</Button>
 * <Button endIcon={ArrowRight}>Label with icon last</Button>
 * For an icon on its own use <IconButton icon={Mic} label="Mute" />.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, shape, fullWidth, startIcon: StartIcon, endIcon: EndIcon, loading, disabled, className, children, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonStyles({ variant, size, shape, fullWidth }), className)}
      {...props}
    >
      {loading ? <LoaderCircle className="animate-spin" aria-hidden /> : StartIcon && <StartIcon aria-hidden />}
      {children}
      {EndIcon && <EndIcon aria-hidden className="rtl:-scale-x-100" />}
    </button>
  );
});
