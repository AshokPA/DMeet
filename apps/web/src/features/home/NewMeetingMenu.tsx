import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CalendarPlus, DoorOpen, LogIn, Settings2, Video, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth, useCreatesInPersonalWorkspace, usePersonalRoom, useRunAction, useStartInstantMeeting } from '@dmeet/shared';
import { Button, buttonStyles, IconButton, Menu, MenuItem, Popover, Spinner } from '@/components/ui';
import { LazyMeetingSetupDialog } from '@/features/meeting-setup/LazyMeetingSetupDialog';
import type { MeetingSetupMode } from '@/features/meeting-setup/MeetingSetupDialog';

/**
 * Home page "New meeting": start an instant meeting (or open its options first), create a link for
 * later, or open your personal room. Signed-out visitors are sent to sign in first.
 */
export function NewMeetingMenu() {
  const { t } = useTranslation();
  const status = useAuth((s) => s.status);
  const [setup, setSetup] = useState<MeetingSetupMode | null>(null);

  if (status !== 'signed-in') {
    return (
      <Link to="/login" search={{ redirect: '/new' }} className={buttonStyles({ size: 'lg' })} data-testid="new-meeting" title={t('home.signInToCreate')}>
        <LogIn className="size-5 rtl:-scale-x-100" aria-hidden />
        {t('home.newMeeting')}
      </Link>
    );
  }
  return (
    <>
      <Popover
        align="start"
        trigger={({ toggle, open }) => (
          <Button size="lg" startIcon={Video} onClick={toggle} aria-haspopup="menu" aria-expanded={open} data-testid="new-meeting">
            {t('home.newMeeting')}
          </Button>
        )}
      >
        {({ close }) => (
          <MenuRows
            onOptions={(mode) => {
              close();
              setSetup(mode);
            }}
          />
        )}
      </Popover>
      <LazyMeetingSetupDialog open={!!setup} mode={setup ?? 'instant'} onClose={() => setSetup(null)} />
    </>
  );
}

function MenuRows({ onOptions }: { onOptions: (mode: MeetingSetupMode) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const run = useRunAction();
  const inWorkspace = useCreatesInPersonalWorkspace();
  const open = (code: string) => void navigate({ to: '/$meetingId', params: { meetingId: code } });
  const instant = useStartInstantMeeting({ onSuccess: (m) => open(m.code) });
  // Rendered only while the menu is open: the room is made (or read) when someone looks for it.
  const room = usePersonalRoom();
  const where = inWorkspace ? t('home.newMenu.inWorkspace') : undefined;

  return (
    <Menu label={t('home.newMeeting')} className="min-w-72">
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <MenuItem
            icon={instant.isPending ? undefined : Zap}
            label={t('home.newMenu.instant')}
            description={where}
            onSelect={() => void run(() => instant.mutateAsync({}))}
            data-testid="new-instant"
          />
        </div>
        {instant.isPending && <Spinner className="size-4" />}
        <IconButton icon={Settings2} label={t('home.newMenu.options')} variant="ghost" size="sm" onClick={() => onOptions('instant')} data-testid="new-instant-options" />
      </div>
      <MenuItem icon={CalendarPlus} label={t('home.newMenu.later')} description={where} onSelect={() => onOptions('later')} data-testid="new-later" />
      <MenuItem
        icon={DoorOpen}
        label={t('home.newMenu.personalRoom')}
        description={room.data?.code}
        onSelect={() => void run(async () => open(room.data?.code ?? (await room.refetch({ throwOnError: true })).data!.code))}
        data-testid="new-personal-room"
      />
    </Menu>
  );
}
