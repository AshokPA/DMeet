import { useState } from 'react';
import { Crown, EllipsisVertical, Hand, Mic, MicOff, ScreenShareOff, ShieldCheck, ShieldOff, UserRoundMinus, VideoOff } from 'lucide-react';
import { useLocalParticipant, useMeeting, type ParticipantView } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Avatar, IconButton, Menu, MenuItem, MenuSeparator, Popover, Typography } from '@/components/ui';
import { AudioBars } from '../room/AudioBars';
import { TileActionItems } from '../room/TileMenu';
import { useRunAction } from '@dmeet/shared';
import { RemoveDialog } from './RemoveDialog';

/** One person in the People panel: pin (and spotlight) for everyone, host actions when you're allowed to use them. */
export function ParticipantRow({ participant: p }: { participant: ParticipantView }) {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const local = useLocalParticipant();
  const run = useRunAction();
  const canModerate = !!local?.canModerate && !p.isLocal;
  const isHost = !!local?.isHost;
  const role = p.role === 'host' ? t('people.host') : p.role === 'cohost' ? t('people.cohost') : null;
  const canRemove = isHost || p.role !== 'host';
  // A co-host can't stop the host's share (the server refuses it too).
  const canStopShare = canModerate && p.screenSharing && (isHost || p.role !== 'host');
  const [removing, setRemoving] = useState(false);

  return (
    <li className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-muted" data-testid="participant-row" data-participant={p.id}>
      <Avatar name={p.displayName} size="md" />
      <div className="min-w-0 flex-1">
        <Typography variant="body-sm" weight="medium" truncate>
          {p.isLocal ? t('common.youSuffix', { name: p.displayName }) : p.displayName}
        </Typography>
        {role && (
          <Typography variant="caption" tone="primary" className="block">
            {role}
          </Typography>
        )}
      </div>

      <div className="flex items-center gap-1 text-fg-subtle">
        {p.handRaised && <Hand aria-label={t('room.handRaised')} className="size-[18px] text-warning" />}
        {canModerate ? (
          p.micMuted ? (
            <IconButton icon={MicOff} label={t('people.askUnmute')} size="sm" className="text-danger" onClick={() => void run(() => meeting.requestUnmute(p.id))} />
          ) : (
            <IconButton icon={Mic} label={t('people.mute')} size="sm" onClick={() => void run(() => meeting.muteParticipant(p.id))} />
          )
        ) : p.micMuted ? (
          <MicOff aria-label={t('room.muted')} className="mx-1.5 size-[18px] text-danger" />
        ) : (
          p.speaking && <AudioBars className="mx-2 text-primary" />
        )}

        <Popover
          align="end"
          trigger={({ open, toggle }) => (
            <IconButton
              icon={EllipsisVertical}
              label={t('people.moreActions', { name: p.displayName })}
              tooltip={!open}
              size="sm"
              aria-expanded={open}
              aria-haspopup="menu"
              data-testid="row-menu"
              onClick={toggle}
            />
          )}
        >
          {({ close }) => {
            const act = (fn: () => Promise<unknown>) => () => {
              close();
              void run(fn);
            };
            return (
              <Menu label={t('people.moreActions', { name: p.displayName })}>
                <TileActionItems participantId={p.id} source="camera" close={close} />
                {canModerate && <MenuSeparator />}
                {canStopShare && (
                  <MenuItem icon={ScreenShareOff} label={t('people.stopShare')} data-testid="row-stop-share" onSelect={act(() => meeting.stopParticipantScreenShare(p.id))} />
                )}
                {canModerate && !p.cameraOff && <MenuItem icon={VideoOff} label={t('people.stopVideo')} onSelect={act(() => meeting.stopParticipantVideo(p.id))} />}
                {canModerate && p.handRaised && <MenuItem icon={Hand} label={t('people.lowerHand')} onSelect={act(() => meeting.lowerParticipantHand(p.id))} />}
                {canModerate && isHost && p.role === 'participant' && (
                  <MenuItem icon={ShieldCheck} label={t('people.makeCohost')} onSelect={act(() => meeting.setRole(p.id, 'cohost'))} />
                )}
                {canModerate && isHost && p.role === 'cohost' && (
                  <MenuItem icon={ShieldOff} label={t('people.removeCohost')} onSelect={act(() => meeting.setRole(p.id, 'participant'))} />
                )}
                {canModerate && isHost && <MenuItem icon={Crown} label={t('people.makeHost')} onSelect={act(() => meeting.setRole(p.id, 'host'))} />}
                {canModerate && canRemove && (
                  <>
                    <MenuSeparator />
                    <MenuItem
                      icon={UserRoundMinus}
                      tone="danger"
                      label={t('people.remove')}
                      onSelect={() => {
                        close();
                        setRemoving(true);
                      }}
                    />
                  </>
                )}
              </Menu>
            );
          }}
        </Popover>
        {removing && <RemoveDialog participant={p} onClose={() => setRemoving(false)} />}
      </div>
    </li>
  );
}
