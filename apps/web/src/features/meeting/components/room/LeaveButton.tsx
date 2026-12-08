import { LogOut, PhoneOff, PowerOff } from 'lucide-react';
import { useLocalParticipant, useMeeting } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { IconButton, Menu, MenuItem, Popover } from '@/components/ui';
import { useIsDesktop } from '@/hooks/use-media-query';
import { useRoomUi } from '@dmeet/shared';

/** Leave the call. The host also gets "End meeting for all". */
export function LeaveButton() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const local = useLocalParticipant();
  const isDesktop = useIsDesktop();
  const setEndConfirmOpen = useRoomUi((s) => s.setEndConfirmOpen);
  const button = (onClick: () => void, extra?: object) => (
    <IconButton
      icon={PhoneOff}
      label={t('controls.leave')}
      variant="danger"
      size={isDesktop ? 'lg' : 'md'}
      className={isDesktop ? 'w-16' : 'w-12'}
      onClick={onClick}
      {...extra}
    />
  );

  if (!local?.isHost) return button(() => void meeting.leave());

  return (
    <Popover
      side="top"
      align="end"
      trigger={({ open, toggle }) => button(toggle, { tooltip: !open, 'aria-expanded': open })}
    >
      {({ close }) => (
        <Menu label={t('controls.leave')}>
          <MenuItem icon={LogOut} label={t('controls.leaveMeeting')} description={t('controls.leaveMeetingText')} onSelect={() => void meeting.leave()} />
          <MenuItem
            icon={PowerOff}
            tone="danger"
            label={t('controls.endForAll')}
            description={t('controls.endForAllText')}
            onSelect={() => {
              close();
              setEndConfirmOpen(true);
            }}
          />
        </Menu>
      )}
    </Popover>
  );
}
