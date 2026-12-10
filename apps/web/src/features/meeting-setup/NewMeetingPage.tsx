import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useAuth, useRunAction, useStartInstantMeeting } from '@dmeet/shared';
import { Spinner, Typography } from '@/components/ui';
import { StatusLayout } from '@/features/meeting/components/status/StatusLayout';
import { LazyMeetingSetupDialog } from './LazyMeetingSetupDialog';

/**
 * Starts an instant meeting with the saved defaults and goes straight to its pre-join page, or (with
 * `options`) shows the full options first. Signed-out visitors sign in, then come back here.
 */
export function NewMeetingPage({ options }: { options: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const run = useRunAction();
  const status = useAuth((s) => s.status);
  const [dialog, setDialog] = useState(options);
  const instant = useStartInstantMeeting({ onSuccess: (m) => void navigate({ to: '/$meetingId', params: { meetingId: m.code }, replace: true }) });
  // Once per visit: React's StrictMode mounts effects twice, and a second create would only hit "still being created".
  const started = useRef(false);

  useEffect(() => {
    if (status === 'signed-out') {
      void navigate({ to: '/login', search: { redirect: options ? '/new?options=1' : '/new' }, replace: true });
      return;
    }
    if (status !== 'signed-in' || options || started.current) return;
    started.current = true;
    void run(async () => {
      try {
        await instant.mutateAsync({});
      } catch (err) {
        void navigate({ to: '/', replace: true }); // the toast says why
        throw err;
      }
    });
  }, [status, options, navigate, run, instant]);

  return (
    <StatusLayout>
      <Spinner className="size-8" />
      <Typography variant="description">{t('meeting.starting')}</Typography>
      {status === 'signed-in' && options && (
        <LazyMeetingSetupDialog
          open={dialog}
          mode="instant"
          onClose={() => {
            setDialog(false);
            void navigate({ to: '/', replace: true });
          }}
        />
      )}
    </StatusLayout>
  );
}
