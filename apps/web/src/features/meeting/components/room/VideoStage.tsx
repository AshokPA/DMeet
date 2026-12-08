import { useRef } from 'react';
import { useParticipants } from '@dmeet/react';
import { useElementSize } from '@/hooks/use-element-size';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { galleryLayout } from '@dmeet/shared';
import { AloneCard } from './AloneCard';
import { ParticipantTile } from './ParticipantTile';
import { ScreenShareTile } from './ScreenShareTile';

const GAP = 12;

/** The video area: a gallery grid, or a presentation layout while someone shares their screen. */
export function VideoStage({ className }: { className?: string }) {
  const participants = useParticipants();
  const presenters = participants.filter((p) => p.screenStream);
  return (
    <div className={cn('relative min-h-0 min-w-0', className)}>
      {presenters.length ? <PresentationLayout /> : <GalleryLayout />}
    </div>
  );
}

function GalleryLayout() {
  const participants = useParticipants();
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(ref);
  const alone = participants.length === 1;
  const count = participants.length + (alone ? 1 : 0);
  // Portrait screens (phones) get portrait tiles.
  const aspect = height > width * 1.2 ? 3 / 4 : 16 / 9;
  const { columns, tileWidth } = galleryLayout(count, width, height, GAP, aspect);
  const tileStyle = { aspectRatio: String(aspect) };

  return (
    <div ref={ref} className="absolute inset-0">
      {tileWidth > 0 && (
        <div
          className="grid size-full content-center justify-center"
          style={{ gridTemplateColumns: `repeat(${columns}, ${tileWidth}px)`, gap: GAP }}
        >
          {participants.map((p) => (
            <ParticipantTile key={p.id} participant={p} style={tileStyle} />
          ))}
          {alone && <AloneCard style={tileStyle} />}
        </div>
      )}
    </div>
  );
}

function PresentationLayout() {
  const participants = useParticipants();
  const isDesktop = useIsDesktop();
  const [main, ...otherScreens] = participants.filter((p) => p.screenStream);
  if (!main) return null;
  return (
    <div className={cn('absolute inset-0 flex gap-3', isDesktop ? 'flex-row' : 'flex-col')}>
      <ScreenShareTile participant={main} className="min-h-0 min-w-0 flex-1" />
      <div
        className={cn(
          'scrollbar-thin flex shrink-0 gap-3',
          isDesktop ? 'w-56 flex-col overflow-y-auto xl:w-64' : 'h-28 flex-row overflow-x-auto',
        )}
      >
        {otherScreens.map((p) => (
          <ScreenShareTile key={`${p.id}:screen`} participant={p} compact className={cn('aspect-video shrink-0', !isDesktop && 'h-full')} />
        ))}
        {participants.map((p) => (
          <ParticipantTile key={p.id} participant={p} compact className={cn('aspect-video shrink-0', !isDesktop && 'h-full')} />
        ))}
      </div>
    </div>
  );
}
