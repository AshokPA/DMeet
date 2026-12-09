import { useMemo } from 'react';
import type { StageLayout } from '@dmeet/shared';
import { AloneCard } from './AloneCard';
import { MoreTile } from './MoreTile';
import { ParticipantTile } from './ParticipantTile';

/** Everyone the same size, as large as the area allows (sizes from galleryLayout()). */
export function GalleryLayout({ layout, aspect, gap }: { layout: StageLayout; aspect: number; gap: number }) {
  // One style object, so memoized tiles don't re-render for a new one.
  const tileStyle = useMemo(() => ({ aspectRatio: String(aspect) }), [aspect]);
  if (layout.tileWidth <= 0) return null;
  return (
    <div className="absolute inset-0">
      <div className="grid size-full content-center justify-center" style={{ gridTemplateColumns: `repeat(${layout.columns}, ${layout.tileWidth}px)`, gap }}>
        {layout.tiles.map((item) => (
          <ParticipantTile key={item.participantId} participantId={item.participantId} style={tileStyle} />
        ))}
        {layout.more > 0 && <MoreTile count={layout.more} style={tileStyle} />}
        {layout.alone && <AloneCard style={tileStyle} />}
      </div>
    </div>
  );
}
