import { Ellipsis, Hand, Lock, MessageSquareText, Mic, MicOff, ScreenShare, ScreenShareOff, Settings, Sparkles, Users, Video, VideoOff } from 'lucide-react';
import { useLocalMedia, useLocalParticipant, useMeeting, useMeetingStore } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Button, IconButton, Menu, MenuItem, MenuSeparator, Popover, Tooltip, Typography } from '@/components/ui';
import { useIsDesktop } from '@/hooks/use-media-query';
import { useRunAction } from '@dmeet/shared';
import { useRoomUi } from '@dmeet/shared';
import { useVideoEffectsSupport } from '../../effects/use-video-effects';
import { ControlButton } from './ControlButton';
import { LayoutButton, LayoutChoices } from './LayoutMenu';
import { LeaveButton } from './LeaveButton';
import { MeetingInfo } from './MeetingInfo';
import { ReactionPicker } from './ReactionPicker';

const canShareScreen = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

/** The bar at the bottom of the call. */
export function ControlBar() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const run = useRunAction();
  const isDesktop = useIsDesktop();
  const local = useLocalParticipant();
  const { isMicEnabled, isCameraEnabled, isScreenSharing, canShareScreen: mayShare, canUnmute } = useLocalMedia();
  // Hard mute: the mic stays clickable (a refusal shows as a toast), with a lock to say why.
  const micLocked = !isMicEnabled && !canUnmute;
  const peopleCount = useMeetingStore((s) => s.order.length);
  const waitingCount = useMeetingStore((s) => (s.canModerate ? s.waitingRoom.length : 0));
  const { panel, unreadChat, togglePanel, setSettingsOpen } = useRoomUi();
  const handRaised = !!local?.handRaised;
  const effectsSupport = useVideoEffectsSupport();
  const showBackgrounds = !!effectsSupport.data && effectsSupport.data.reason !== 'no-engine';

  const toggleHand = () => run(() => (handRaised ? meeting.lowerHand() : meeting.raiseHand()));
  const toggleScreen = () => run(() => (isScreenSharing ? meeting.stopScreenShare() : meeting.startScreenShare()));

  return (
    <footer className="flex h-20 shrink-0 items-center justify-between gap-3 px-3 sm:px-5">
      <div className="hidden min-w-0 flex-1 lg:flex">
        <MeetingInfo />
      </div>

      <div className="flex flex-1 items-center justify-center gap-2 sm:gap-3 lg:flex-none">
        <span className="relative inline-flex">
          <ControlButton
            icon={isMicEnabled ? Mic : MicOff}
            state={isMicEnabled ? 'on' : 'off'}
            label={micLocked ? t('controls.micLocked') : isMicEnabled ? t('controls.micOn') : t('controls.micOff')}
            data-testid="control-mic"
            onClick={() => void run(() => meeting.setMicEnabled(!isMicEnabled))}
          />
          {micLocked && (
            <span
              aria-hidden
              data-testid="mic-locked"
              className="pointer-events-none absolute -end-1 -top-1 flex size-5 items-center justify-center rounded-full border-2 border-canvas bg-fg text-canvas"
            >
              <Lock className="size-2.5" strokeWidth={3} />
            </span>
          )}
        </span>
        <ControlButton
          icon={isCameraEnabled ? Video : VideoOff}
          state={isCameraEnabled ? 'on' : 'off'}
          label={isCameraEnabled ? t('controls.camOn') : t('controls.camOff')}
          data-testid="control-camera"
          onClick={() => void run(() => meeting.setCameraEnabled(!isCameraEnabled))}
        />
        {isDesktop && showBackgrounds && (
          <ControlButton
            icon={Sparkles}
            state={panel === 'backgrounds' ? 'active' : 'on'}
            label={t('controls.backgrounds')}
            data-testid="control-backgrounds"
            onClick={() => togglePanel('backgrounds')}
          />
        )}
        {isDesktop && canShareScreen && (
          <ControlButton
            icon={isScreenSharing ? ScreenShareOff : ScreenShare}
            state={isScreenSharing ? 'active' : 'on'}
            label={isScreenSharing ? t('controls.stopPresenting') : mayShare ? t('controls.present') : t('controls.presentHostsOnly')}
            disabled={!isScreenSharing && !mayShare}
            data-testid="control-screen"
            onClick={() => void toggleScreen()}
          />
        )}
        {isDesktop && (
          <ControlButton
            icon={Hand}
            state={handRaised ? 'active' : 'on'}
            label={handRaised ? t('controls.lowerHand') : t('controls.raiseHand')}
            onClick={() => void toggleHand()}
          />
        )}
        <ReactionPicker />
        {!isDesktop && (
          <Popover
            side="top"
            align="end"
            trigger={({ open, toggle }) => (
              <ControlButton
                icon={Ellipsis}
                label={t('common.settings')}
                tooltip={false}
                state={open ? 'active' : 'on'}
                badge={waitingCount > 0 || unreadChat > 0}
                data-testid="control-more"
                onClick={toggle}
              />
            )}
          >
            {({ close }) => (
              <Menu>
                <MenuItem
                  icon={Hand}
                  label={handRaised ? t('controls.lowerHand') : t('controls.raiseHand')}
                  onSelect={() => {
                    close();
                    void toggleHand();
                  }}
                />
                <MenuItem
                  icon={Users}
                  label={`${t('controls.people')} (${peopleCount})`}
                  onSelect={() => {
                    close();
                    togglePanel('people');
                  }}
                />
                <MenuItem
                  icon={MessageSquareText}
                  label={t('controls.chat')}
                  onSelect={() => {
                    close();
                    togglePanel('chat');
                  }}
                />
                {showBackgrounds && (
                  <MenuItem
                    icon={Sparkles}
                    label={t('controls.backgrounds')}
                    data-testid="control-backgrounds"
                    onSelect={() => {
                      close();
                      togglePanel('backgrounds');
                    }}
                  />
                )}
                <MenuItem
                  icon={Settings}
                  label={t('controls.settings')}
                  onSelect={() => {
                    close();
                    setSettingsOpen(true);
                  }}
                />
                <MenuSeparator />
                <div role="group" aria-label={t('controls.layout')}>
                  <Typography variant="overline" aria-hidden className="block px-3 pb-1 pt-1.5">
                    {t('controls.layout')}
                  </Typography>
                  <LayoutChoices close={close} />
                </div>
              </Menu>
            )}
          </Popover>
        )}
        <LeaveButton />
      </div>

      {isDesktop && (
        <div className="flex flex-1 items-center justify-end gap-1.5">
          <Tooltip content={t('controls.people')}>
            <Button
              variant={panel === 'people' ? 'soft' : 'ghost'}
              size="lg"
              startIcon={Users}
              data-testid="control-people"
              onClick={() => togglePanel('people')}
              className="px-3.5 tabular-nums"
            >
              {/* The name reads "People 3": it contains the visible number, which voice-control users say. */}
              <span className="sr-only">{t('controls.people')} </span>
              {peopleCount}
              {waitingCount > 0 && <span className="absolute -end-0.5 -top-0.5 size-3.5 rounded-full border-2 border-canvas bg-warning" />}
            </Button>
          </Tooltip>
          <IconButton
            icon={MessageSquareText}
            label={t('controls.chat')}
            variant={panel === 'chat' ? 'soft' : 'ghost'}
            size="lg"
            badge={unreadChat}
            data-testid="control-chat"
            onClick={() => togglePanel('chat')}
          />
          <LayoutButton />
          <IconButton icon={Settings} label={t('controls.settings')} size="lg" onClick={() => setSettingsOpen(true)} />
        </div>
      )}
    </footer>
  );
}
