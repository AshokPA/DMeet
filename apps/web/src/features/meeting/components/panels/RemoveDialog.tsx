import { useState } from 'react';
import { useMeeting } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier, useRunAction } from '@dmeet/shared';
import { Button, Dialog, Switch } from '@/components/ui';

/**
 * Remove someone, by default keeping them out of this meeting. Only signed-in people can be kept out: for
 * a guest the host is told so and offered to lock the meeting.
 */
export function RemoveDialog({ participant, onClose }: { participant: { id: string; displayName: string } | null; onClose: () => void }) {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const notifier = useNotifier();
  const run = useRunAction();
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState(participant?.id);
  // A new person to remove: the switch starts on again.
  if (participant?.id !== shownFor) {
    setShownFor(participant?.id);
    setBlock(true);
  }

  const confirm = () => {
    if (!participant) return;
    const name = participant.displayName;
    setBusy(true);
    void run(async () => {
      const { blocked } = await meeting.removeParticipant(participant.id, { block });
      if (blocked) notifier.success(t('people.removedBlocked', { name }));
      else if (block)
        notifier.info(t('people.removedGuest', { name }), {
          duration: 10_000,
          action: { label: t('people.lockMeeting'), onClick: () => void run(() => meeting.lock()) },
        });
    }).finally(() => {
      setBusy(false);
      onClose();
    });
  };

  return (
    <Dialog
      open={participant !== null}
      onClose={onClose}
      title={t('people.removeTitle', { name: participant?.displayName ?? '' })}
      data-testid="remove-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" loading={busy} data-testid="remove-confirm" onClick={confirm}>
            {t('people.removeConfirm')}
          </Button>
        </>
      }
    >
      <Switch label={t('people.removeBlock')} checked={block} onCheckedChange={setBlock} data-testid="remove-block" />
    </Dialog>
  );
}
