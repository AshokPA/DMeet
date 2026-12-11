import { SmilePlus } from 'lucide-react';
import { useLocalMedia, useMeeting } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Popover } from '@/components/ui';
import { REACTIONS, useRunAction } from '@dmeet/shared';
import { ControlButton } from './ControlButton';

export function ReactionPicker() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const run = useRunAction();
  const { canReact } = useLocalMedia();
  // A host turned reactions off: the button stays, turned off, saying why.
  if (!canReact) return <ControlButton icon={SmilePlus} label={t('controls.reactionsOff')} disabled data-testid="control-react" />;
  return (
    <Popover
      side="top"
      trigger={({ open, toggle }) => (
        <ControlButton
          icon={SmilePlus}
          label={t('controls.react')}
          tooltip={!open}
          state={open ? 'active' : 'on'}
          aria-expanded={open}
          data-testid="control-react"
          onClick={toggle}
        />
      )}
      className="rounded-full p-1"
    >
      {({ close }) => (
        <div role="group" aria-label={t('controls.react')} className="flex gap-0.5">
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={emoji}
              onClick={() => {
                close();
                void run(() => meeting.sendReaction(emoji));
              }}
              className="flex size-11 items-center justify-center rounded-full text-2xl transition-transform hover:scale-125 hover:bg-surface-muted"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
