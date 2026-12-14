import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton, Typography } from '@/components/ui';
import { useRoomUi } from '@dmeet/shared';
import { BackgroundPanel } from '../../effects/BackgroundPanel';
import { ChatPanel } from './ChatPanel';
import { PeoplePanel } from './PeoplePanel';

/** People, chat or backgrounds, beside the video on desktop and full screen on phones. */
export function SidePanel() {
  const { t } = useTranslation();
  const panel = useRoomUi((s) => s.panel);
  const closePanel = useRoomUi((s) => s.closePanel);
  if (!panel) return null;
  const title = panel === 'chat' ? t('chat.title') : panel === 'backgrounds' ? t('effects.title') : t('people.title');
  return (
    <aside
      aria-label={title}
      className="fixed inset-0 z-40 flex animate-fade-in flex-col bg-surface md:static md:z-auto md:w-[360px] md:shrink-0 md:rounded-2xl md:border md:border-border md:shadow-soft"
    >
      <header className="flex h-16 shrink-0 items-center justify-between ps-5 pe-3">
        <Typography variant="h4">{title}</Typography>
        <IconButton icon={X} label={t('common.close')} tooltipSide="bottom" onClick={closePanel} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{panel === 'chat' ? <ChatPanel /> : panel === 'backgrounds' ? <BackgroundPanel /> : <PeoplePanel />}</div>
    </aside>
  );
}
