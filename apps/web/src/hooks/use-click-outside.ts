import { useEffect, type RefObject } from 'react';

type Refs = RefObject<HTMLElement | null> | RefObject<HTMLElement | null>[];

/** Calls `onOutside` on a pointer press outside every given element, or on Escape, while `active`. */
export function useClickOutside(refs: Refs, onOutside: () => void, active = true): void {
  useEffect(() => {
    if (!active) return;
    const list = Array.isArray(refs) ? refs : [refs];
    const onPointer = (e: PointerEvent) => {
      if (list.every((r) => !r.current?.contains(e.target as Node))) onOutside();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOutside();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [refs, onOutside, active]);
}
