import { useId, useState } from 'react';
import { ChevronDown, Hand, MicOff } from 'lucide-react';
import { useMeeting, useMeetingFeatures, useMeetingInfo, useRaisedHandCount } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier, useRunAction } from '@dmeet/shared';
import { Button, Switch, Typography } from '@/components/ui';
import { cn } from '@/lib/cn';
import { MuteAllDialog } from './MuteAllDialog';

/**
 * Mute all, lower all hands, lock, waiting room and what participants may do: hosts and co-hosts only.
 * Collapsed by default, so the people list comes first: the quick actions (mute all, lower hands) stay in
 * the header, and the switches open with the "Host controls" toggle.
 */
export function HostControls() {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const meeting = useMeeting();
  const info = useMeetingInfo();
  const features = useMeetingFeatures();
  const hands = useRaisedHandCount();
  const run = useRunAction();
  const [muteOpen, setMuteOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  // Servers without in-call switches don't send selfUnmute: the group stays hidden there.
  const liveFeatures = info?.features?.selfUnmute !== undefined;

  return (
    <section className="rounded-2xl bg-surface-muted">
      <div className="flex flex-wrap items-center justify-between gap-3 p-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? bodyId : undefined}
          data-testid="host-controls-toggle"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg"
        >
          <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-200', !expanded && '-rotate-90 rtl:rotate-90')} />
          <Typography variant="overline" className="text-inherit">
            {t('people.hostControls')}
          </Typography>
        </button>
        <div className="flex flex-wrap gap-2">
          {hands > 0 && (
            <Button
              size="sm"
              variant="soft"
              startIcon={Hand}
              data-testid="lower-all-hands"
              className="animate-enter"
              onClick={() =>
                void run(async () => {
                  await meeting.lowerAllHands();
                  notifier.success(t('people.handsLowered'));
                })
              }
            >
              {t('people.lowerAllHands', { count: hands })}
            </Button>
          )}
          <Button size="sm" variant="secondary" startIcon={MicOff} className="bg-surface hover:bg-surface-hover" data-testid="mute-all" onClick={() => setMuteOpen(true)}>
            {t('people.muteAll')}
          </Button>
        </div>
      </div>
      {expanded && (
        <div id={bodyId} className="animate-enter space-y-4 px-4 pb-4 pt-2">
          <Switch
            label={t('people.lockMeeting')}
            description={t('people.lockMeetingHint')}
            checked={!!info?.locked}
            onCheckedChange={(on) => void run(() => (on ? meeting.lock() : meeting.unlock()))}
          />
          <Switch
            label={t('people.waitingRoom')}
            description={t('people.waitingRoomHint')}
            checked={!!info?.waitingRoomEnabled}
            onCheckedChange={(on) => void run(() => meeting.setWaitingRoomEnabled(on))}
          />
          {liveFeatures && (
            <div className="animate-enter space-y-4 border-t border-border pt-4">
              <Typography variant="overline">{t('people.whatPeopleCan')}</Typography>
              <Switch
                label={t('people.allowChat')}
                checked={features.chat}
                data-testid="feature-chat"
                onCheckedChange={(on) => void run(() => meeting.setFeatures({ chat: on }))}
              />
              <Switch
                label={t('people.allowReactions')}
                checked={features.reactions}
                data-testid="feature-reactions"
                onCheckedChange={(on) => void run(() => meeting.setFeatures({ reactions: on }))}
              />
              <Switch
                label={t('people.allowShare')}
                description={t('people.allowShareHint')}
                checked={features.screenShare === 'everyone'}
                data-testid="feature-screenShare"
                onCheckedChange={(on) => void run(() => meeting.setFeatures({ screenShare: on ? 'everyone' : 'hosts' }))}
              />
              <Switch
                label={t('people.allowUnmute')}
                checked={features.selfUnmute}
                data-testid="feature-selfUnmute"
                onCheckedChange={(on) => void run(() => meeting.setFeatures({ selfUnmute: on }))}
              />
            </div>
          )}
        </div>
      )}
      <MuteAllDialog open={muteOpen} onClose={() => setMuteOpen(false)} />
    </section>
  );
}
