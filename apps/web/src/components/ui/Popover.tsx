import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { useClickOutside } from '@/hooks/use-click-outside';

export interface PopoverRenderProps {
  open: boolean;
  toggle: () => void;
  close: () => void;
}

export interface PopoverProps {
  /** The button that opens the popover. Gets { open, toggle, close }. */
  trigger: (props: PopoverRenderProps) => ReactNode;
  /** Popover content. A function gets { close } to close it from inside. */
  children: ReactNode | ((props: PopoverRenderProps) => ReactNode);
  /** Preferred side; flips when there isn't room. */
  side?: 'top' | 'bottom';
  /** start/end follow the reading direction (RTL-aware). */
  align?: 'start' | 'center' | 'end';
  className?: string;
}

const GAP = 8;
const MARGIN = 8;

/**
 * Floating content anchored to a trigger. Rendered in a portal with fixed
 * positioning, so scrolling or overflow-hidden parents never clip it.
 * Closes on outside click and Escape.
 */
export function Popover({ trigger, children, side = 'bottom', align = 'center', className }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const refs = useMemo(() => [triggerRef, contentRef], []);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  useClickOutside(refs, close, open);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const update = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      const c = contentRef.current?.getBoundingClientRect();
      if (!t || !c) return;
      const above = t.top - c.height - GAP;
      const below = t.bottom + GAP;
      let top = side === 'top' ? above : below;
      if (side === 'top' && top < MARGIN) top = below;
      if (side === 'bottom' && top + c.height > innerHeight - MARGIN && above >= MARGIN) top = above;
      const rtl = document.documentElement.dir === 'rtl';
      const physical = align === 'center' ? 'center' : (align === 'start') !== rtl ? 'left' : 'right';
      let left = physical === 'left' ? t.left : physical === 'right' ? t.right - c.width : t.left + t.width / 2 - c.width / 2;
      left = Math.min(Math.max(left, MARGIN), innerWidth - c.width - MARGIN);
      setPos({ top, left });
    };
    update();
    addEventListener('resize', update);
    addEventListener('scroll', update, true);
    return () => {
      removeEventListener('resize', update);
      removeEventListener('scroll', update, true);
    };
  }, [open, side, align]);

  // Closed with Escape or by choosing an item: focus would be lost with the content, so it goes back to the trigger.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      const active = document.activeElement;
      if (!active || active === document.body) triggerRef.current?.querySelector<HTMLElement>('button, [tabindex]')?.focus();
    }
  }, [open]);

  const api = { open, toggle, close };
  return (
    <div ref={triggerRef} className="inline-flex">
      {trigger(api)}
      {open &&
        createPortal(
          <div
            ref={contentRef}
            style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
            className={cn('fixed z-50 animate-pop-in rounded-2xl border border-border bg-surface p-1.5 text-fg shadow-float', className)}
          >
            {typeof children === 'function' ? children(api) : children}
          </div>,
          document.body,
        )}
    </div>
  );
}
