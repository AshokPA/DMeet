import type { ComponentPropsWithoutRef, ElementType } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const typography = cva('', {
  variants: {
    variant: {
      display: 'text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl',
      h1: 'text-3xl font-semibold leading-tight tracking-tight',
      h2: 'text-2xl font-semibold leading-tight tracking-tight',
      h3: 'text-xl font-semibold leading-snug',
      h4: 'text-lg font-semibold leading-snug',
      title: 'text-base font-semibold leading-snug',
      'body-lg': 'text-lg leading-relaxed',
      body: 'text-base leading-relaxed',
      'body-sm': 'text-sm leading-relaxed',
      description: 'text-sm leading-relaxed text-fg-muted',
      label: 'text-sm font-medium leading-none',
      caption: 'text-xs leading-normal text-fg-muted',
      overline: 'text-[11px] font-semibold uppercase leading-none tracking-[0.08em] text-fg-subtle',
    },
    tone: {
      default: 'text-fg',
      muted: 'text-fg-muted',
      subtle: 'text-fg-subtle',
      primary: 'text-primary',
      danger: 'text-danger',
      success: 'text-success',
      inverse: 'text-tile-fg',
      inherit: 'text-inherit',
    },
    weight: {
      regular: 'font-normal',
      medium: 'font-medium',
      semibold: 'font-semibold',
      bold: 'font-bold',
    },
    align: {
      start: 'text-start',
      center: 'text-center',
      end: 'text-end',
    },
    truncate: {
      true: 'truncate',
    },
  },
  defaultVariants: { variant: 'body' },
});

type Variant = NonNullable<VariantProps<typeof typography>['variant']>;

/** The HTML element each variant renders by default. */
const defaultElement: Record<Variant, ElementType> = {
  display: 'h1',
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  h4: 'h4',
  title: 'p',
  'body-lg': 'p',
  body: 'p',
  'body-sm': 'p',
  description: 'p',
  label: 'span',
  caption: 'span',
  overline: 'span',
};

export type TypographyProps = Omit<ComponentPropsWithoutRef<'p'>, 'color'> &
  VariantProps<typeof typography> & {
    /** Render as another element, e.g. as="label" or as="h2". */
    as?: ElementType;
    htmlFor?: string;
  };

/**
 * All text in the app goes through this component.
 *
 * <Typography variant="h2">Settings</Typography>
 * <Typography variant="description">Helper text</Typography>
 * <Typography variant="caption" tone="danger">Error</Typography>
 */
export function Typography({ variant, tone, weight, align, truncate, as, className, ...props }: TypographyProps) {
  const Component = as ?? defaultElement[variant ?? 'body'];
  // Variants that set their own color keep it unless a tone is given.
  return <Component className={cn(typography({ variant, tone, weight, align, truncate }), className)} {...props} />;
}

/** Shorthands for the most common variants. */
export const Heading = ({ level = 2, ...props }: Omit<TypographyProps, 'variant'> & { level?: 1 | 2 | 3 | 4 }) => (
  <Typography variant={`h${level}`} {...props} />
);
export const Text = (props: Omit<TypographyProps, 'variant'> & { size?: 'lg' | 'md' | 'sm' }) => {
  const { size = 'md', ...rest } = props;
  return <Typography variant={size === 'lg' ? 'body-lg' : size === 'sm' ? 'body-sm' : 'body'} {...rest} />;
};
export const Description = (props: Omit<TypographyProps, 'variant'>) => <Typography variant="description" {...props} />;
export const Caption = (props: Omit<TypographyProps, 'variant'>) => <Typography variant="caption" {...props} />;
