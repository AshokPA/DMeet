import { Ellipsis, FlashlightOff, Pin, PinOff, ScreenShareOff, Sparkles, Spotlight } from 'lucide-react';
import { useMeeting, useMeetingStore } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useRoomUi, useRunAction, type StageSource } from '@dmeet/shared';
import { IconButton, Menu, MenuItem, Popover } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useVideoEffectsSupport } from '../../effects/use-video-effects';

interface TileActionsProps {
  participantId: string;
  source: StageSource;
  close: () => void;
}

/**
 * Pin or unpin for yourself, and (hosts and co-hosts, cameras only) spotlight for everyone. Used in the
 * tile menu and the People panel. Spotlight shows only when the server supports it (info.spotlight is set).
 */
export function TileActionItems({ participantId, source, close }: TileActionsProps) {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const run = useRunAction();
  const pinned = useRoomUi((s) => s.pins.some((p) => p.participantId === participantId && p.source === source));
  const canSpotlight = useMeetingStore((s) => s.canModerate && s.info?.spotlight !== undefined) && source === 'camera';
  const spotlighted = useMeetingStore((s) => !!s.info?.spotlight?.includes(participantId));
  // Hosts and co-hosts stop someone else's share from its tile; a co-host can't stop the host's.
  const canStopShare = useMeetingStore((s) => {
    const target = s.participants[participantId];
    const me = s.localId ? s.participants[s.localId] : undefined;
    return source === 'screen' && s.canModerate && !!target && !target.isLocal && (me?.isHost === true || target.role !== 'host');
  });
  // Your own camera tile: backgrounds.
  const isMine = useMeetingStore((s) => s.localId === participantId) && source === 'camera';
  const effectsSupport = useVideoEffectsSupport();
  const canBackgrounds = isMine && !!effectsSupport.data && effectsSupport.data.reason !== 'no-engine';
  const act = (fn: () => void) => () => {
    close();
    fn();
  };

  return (
    <>
      {pinned ? (
        <MenuItem icon={PinOff} label={t('room.unpin')} data-testid="tile-unpin" onSelect={act(() => useRoomUi.getState().unpin(participantId))} />
      ) : (
        <MenuItem icon={Pin} label={t('room.pin')} data-testid="tile-pin" onSelect={act(() => useRoomUi.getState().pin({ participantId, source }))} />
      )}
      {canSpotlight &&
        (spotlighted ? (
          <MenuItem
            icon={FlashlightOff}
            label={t('room.removeSpotlight')}
            data-testid="tile-remove-spotlight"
            onSelect={act(() => void run(() => meeting.removeSpotlight(participantId)))}
          />
        ) : (
          <MenuItem icon={Spotlight} label={t('room.spotlight')} data-testid="tile-spotlight" onSelect={act(() => void run(() => meeting.spotlightParticipant(participantId)))} />
        ))}
      {canBackgrounds && (
        <MenuItem icon={Sparkles} label={t('controls.backgrounds')} data-testid="tile-backgrounds" onSelect={act(() => useRoomUi.setState({ panel: 'backgrounds' }))} />
      )}
      {canStopShare && (
        <MenuItem
          icon={ScreenShareOff}
          label={t('people.stopShare')}
          data-testid="tile-stop-share"
          onSelect={act(() => void run(() => meeting.stopParticipantScreenShare(participantId)))}
        />
      )}
    </>
  );
}

/** The ⋯ button at the top end of a tile. Shows on hover and keyboard focus, always on touch screens. */
export function TileMenu({ participantId, source, name }: { participantId: string; source: StageSource; name: string }) {
  const { t } = useTranslation();
  const label = t('room.tileActions', { name });
  return (
    <Popover
      align="end"
      trigger={({ open, toggle }) => (
        <IconButton
          icon={Ellipsis}
          label={label}
          tooltip={false}
          size="sm"
          aria-expanded={open}
          aria-haspopup="menu"
          data-testid="tile-menu"
          onClick={toggle}
          className={cn(
            'bg-black/45 text-tile-fg backdrop-blur-sm hover:bg-black/65',
            open ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100',
          )}
        />
      )}
    >
      {({ close }) => (
        <Menu label={label}>
          <TileActionItems participantId={participantId} source={source} close={close} />
        </Menu>
      )}
    </Popover>
  );
}
