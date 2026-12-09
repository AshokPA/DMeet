import { useRef } from 'react';
import { useStageLayout } from '@dmeet/shared';
import { useElementSize } from '@/hooks/use-element-size';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { GalleryLayout } from './GalleryLayout';
import { StageLayout } from './StageLayout';

const GAP = 12;

/**
 * The video area. What goes where is decided in @dmeet/shared (useStageLayout: pin, screen share,
 * spotlight, then the layout choice); this measures the area and draws it.
 */
export function VideoStage({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(ref);
  const isDesktop = useIsDesktop();
  // Portrait screens (phones) get portrait tiles.
  const aspect = height > width * 1.2 ? 3 / 4 : 16 / 9;
  const layout = useStageLayout({ width, height, gap: GAP, aspect }, isDesktop ? 25 : 9);
  return (
    <div ref={ref} className={cn('relative min-h-0 min-w-0', className)}>
      {layout.kind === 'gallery' ? <GalleryLayout layout={layout} aspect={aspect} gap={GAP} /> : <StageLayout layout={layout} />}
    </div>
  );
}
