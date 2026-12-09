import type { StageLayout as Layout } from '@dmeet/shared';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { MoreTile } from './MoreTile';
import { ParticipantTile } from './ParticipantTile';
import { ScreenShareTile } from './ScreenShareTile';

/**
 * One big tile (pinned, shared screen, spotlight or speaker) and a filmstrip: a column at the side on
 * desktop, a strip below on phones.
 */
export function StageLayout({ layout }: { layout: Layout }) {
  const isDesktop = useIsDesktop();
  const { main } = layout;
  if (!main) return null;
  const stripTile = cn('aspect-video shrink-0', !isDesktop && 'h-full');
  return (
    <div className={cn('absolute inset-0 flex gap-3', isDesktop ? 'flex-row' : 'flex-col')}>
      <div data-testid="stage-main" data-participant={main.participantId} data-reason={main.reason} className="relative min-h-0 min-w-0 flex-1">
        {main.source === 'screen' ? (
          <ScreenShareTile key={`${main.participantId}:screen`} participantId={main.participantId} className="absolute inset-0" />
        ) : (
          <ParticipantTile key={main.participantId} participantId={main.participantId} className="absolute inset-0" />
        )}
      </div>
      {(layout.tiles.length > 0 || layout.more > 0) && (
        <div data-testid="stage-strip" className={cn('scrollbar-thin flex shrink-0 gap-3', isDesktop ? 'w-56 flex-col overflow-y-auto xl:w-64' : 'h-28 flex-row overflow-x-auto')}>
          {layout.tiles.map((item) =>
            item.source === 'screen' ? (
              <ScreenShareTile key={`${item.participantId}:screen`} participantId={item.participantId} compact className={stripTile} />
            ) : (
              <ParticipantTile key={item.participantId} participantId={item.participantId} compact className={stripTile} />
            ),
          )}
          {layout.more > 0 && <MoreTile count={layout.more} className={stripTile} />}
        </div>
      )}
    </div>
  );
}
