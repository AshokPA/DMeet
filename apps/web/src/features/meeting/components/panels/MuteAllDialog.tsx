import { useState } from 'react';
import { useMeeting, useMeetingInfo } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier, useRunAction } from '@dmeet/shared';
import { Button, Dialog, Switch } from '@/components/ui';

/**
 * "Mute all", with the choice to let people unmute themselves (hard mute when off). The switch shows
 * only on servers that support it; it opens on the meeting's current setting.
 */
export function MuteAllDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const notifier = useNotifier();
  const run = useRunAction();
  const selfUnmute = useMeetingInfo()?.features?.selfUnmute;
  const [allow, setAllow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Each time it opens, start from the meeting's setting (on by default).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setAllow(selfUnmute !== false);
  }

  const confirm = () => {
    setBusy(true);
    void run(async () => {
      await meeting.muteAll(selfUnmute === undefined ? {} : { allowSelfUnmute: allow });
      notifier.success(allow ? t('people.mutedAll') : t('people.mutedAllLocked'));
    }).finally(() => {
      setBusy(false);
      onClose();
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('people.muteAllTitle')}
      description={t('people.muteAllText')}
      data-testid="mute-all-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" loading={busy} data-testid="mute-all-confirm" onClick={confirm}>
            {t('people.muteAll')}
          </Button>
        </>
      }
    >
      {selfUnmute !== undefined && (
        <Switch label={t('people.allowSelfUnmute')} checked={allow} onCheckedChange={setAllow} data-testid="mute-all-allow-unmute" className="animate-enter" />
      )}
    </Dialog>
  );
}
