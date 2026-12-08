import { forwardRef } from 'react';
import { IconButton, type IconButtonProps } from '@/components/ui';
import { useIsDesktop } from '@/hooks/use-media-query';

export type ControlState = 'on' | 'off' | 'active';

const VARIANT = { on: 'secondary', off: 'danger-soft', active: 'soft' } as const;

/** A call control (mic, camera, hand…). `state` picks the look: normal, off (red) or active (highlighted). */
export const ControlButton = forwardRef<HTMLButtonElement, Omit<IconButtonProps, 'variant' | 'size'> & { state?: ControlState }>(
  function ControlButton({ state = 'on', ...props }, ref) {
    const isDesktop = useIsDesktop();
    return <IconButton ref={ref} variant={VARIANT[state]} size={isDesktop ? 'lg' : 'md'} aria-pressed={state === 'active' || undefined} {...props} />;
  },
);
