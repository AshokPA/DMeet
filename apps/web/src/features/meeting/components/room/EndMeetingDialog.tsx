import { useState } from 'react';
import { useMeeting } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog } from '@/components/ui';
import { useRunAction } from '@dmeet/shared';
import { useRoomUi } from '@dmeet/shared';

export function EndMeetingDialog() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const run = useRunAction();
  const open = useRoomUi((s) => s.endConfirmOpen);
  const setOpen = useRoomUi((s) => s.setEndConfirmOpen);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title={t('controls.endConfirmTitle')}
      description={t('controls.endConfirmText')}
      footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => {
              setBusy(true);
              void run(() => meeting.endForAll()).finally(() => {
                setBusy(false);
                setOpen(false);
              });
            }}
          >
            {t('controls.endForAll')}
          </Button>
        </>
      }
    />
  );
}
