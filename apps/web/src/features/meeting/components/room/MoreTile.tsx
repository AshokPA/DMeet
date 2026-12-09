import type { CSSProperties } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRoomUi } from '@dmeet/shared';
import { cn } from '@/lib/cn';

/** "+N more": people without a tile. Opens the People panel, where everyone is listed. */
export function MoreTile({ count, className, style }: { count: number; className?: string; style?: CSSProperties }) {
  const { t } = useTranslation();
  const open = () => {
    if (useRoomUi.getState().panel !== 'people') useRoomUi.getState().togglePanel('people');
  };
  return (
    <button
      type="button"
      style={style}
      data-testid="strip-more"
      onClick={open}
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-tile text-tile-fg ring-1 ring-white/5 transition-colors hover:bg-tile/80 focus-visible:outline-2 focus-visible:outline-primary',
        className,
      )}
    >
      <Users aria-hidden className="size-5 opacity-80" />
      <span className="text-sm font-semibold tabular-nums">{t('room.more', { count })}</span>
    </button>
  );
}
