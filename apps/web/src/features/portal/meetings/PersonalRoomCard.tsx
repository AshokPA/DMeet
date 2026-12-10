import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { BarChart3, Check, DoorOpen, Link2, Pencil, RefreshCw, Video } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth, useNotifier, usePersonalRoom, useRegeneratePersonalRoomCode, useRunAction, useSwitchOrg } from '@dmeet/shared';
import { Badge, Button, buttonStyles, Card, Dialog, Spinner, Typography } from '@/components/ui';
import { LazyMeetingSetupDialog } from '@/features/meeting-setup/LazyMeetingSetupDialog';
import { useCopy } from '@/hooks/use-copy';
import { shareLink } from '@/lib/links';

/**
 * Your one personal room, with its fixed link. The same room in every company: it lives in your
 * personal workspace, and company admins never see it.
 */
export function PersonalRoomCard() {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const run = useRunAction();
  const navigate = useNavigate();
  const { copy, copied } = useCopy();
  const me = useAuth((s) => s.me);
  const room = usePersonalRoom();
  const switchOrg = useSwitchOrg();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const regenerate = useRegeneratePersonalRoomCode({
    onSuccess: () => {
      setConfirming(false);
      notifier.success(t('meetings.personalRoom.regenerated'));
    },
  });
  const m = room.data;
  const inWorkspace = !!m && me?.activeOrgId === m.orgId;

  const openInsights = () =>
    void run(async () => {
      if (m && !inWorkspace) await switchOrg.mutateAsync(m.orgId);
      await navigate({ to: '/app/insights' });
    });

  return (
    <Card className="mb-6 animate-enter space-y-4 p-5 shadow-none" data-testid="personal-room-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <DoorOpen className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Typography variant="title" as="h2">
                {t('meetings.personalRoom.title')}
              </Typography>
              <Badge>{t('meetings.personalRoom.inWorkspace')}</Badge>
            </div>
            {m ? (
              <Typography variant="description" className="break-all font-mono" dir="ltr" data-testid="personal-room-code">
                {m.code}
              </Typography>
            ) : (
              <Spinner className="size-4" label={t('common.loading')} />
            )}
          </div>
        </div>
        {m && (
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/$meetingId" params={{ meetingId: m.code }} className={buttonStyles({ size: 'sm' })} data-testid="personal-room-start">
              <Video className="size-4" aria-hidden />
              {t('meetings.personalRoom.start')}
            </Link>
            <Button
              size="sm"
              variant="outline"
              startIcon={copied ? Check : Link2}
              onClick={() => void copy(shareLink(m.code)).then(() => notifier.success(t('meetings.linkCopied')))}
              data-testid="personal-room-copy"
            >
              {copied ? t('common.copied') : t('meetings.personalRoom.copy')}
            </Button>
            <Button size="sm" variant="outline" startIcon={Pencil} onClick={() => setEditing(true)} data-testid="personal-room-edit">
              {t('meetings.personalRoom.edit')}
            </Button>
            <Button size="sm" variant="ghost" startIcon={RefreshCw} onClick={() => setConfirming(true)} data-testid="personal-room-regenerate">
              {t('meetings.personalRoom.regenerate')}
            </Button>
          </div>
        )}
      </div>
      <Typography variant="caption" className="block">
        {t('meetings.personalRoom.warning')}
      </Typography>
      {m && (
        <Button size="sm" variant="link" startIcon={BarChart3} onClick={openInsights} loading={switchOrg.isPending} className="px-0" data-testid="personal-room-insights">
          {t('meetings.personalRoom.insights')}
        </Button>
      )}
      {m && <LazyMeetingSetupDialog open={editing} onClose={() => setEditing(false)} mode="personal_room" room={m} />}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('meetings.personalRoom.regenerateTitle')}
        description={t('meetings.personalRoom.regenerateConfirm')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={regenerate.isPending} onClick={() => m && void run(() => regenerate.mutateAsync(m.updatedAt))} data-testid="confirm-regenerate">
              {t('meetings.personalRoom.regenerate')}
            </Button>
          </>
        }
      />
    </Card>
  );
}
