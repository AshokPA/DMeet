import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApi, useAuth, useErrorMessage, useFormat, useNotifier, usePreferences, useRunAction } from '@dmeet/shared';
import { Badge, Button, Card, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { PageHeader } from '../PortalLayout';
import { QueryState } from '../common';

export function ProfilePage() {
  const { t } = useTranslation();
  const { api, reloadMe } = useApi();
  const me = useAuth((s) => s.me)!;
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const run = useRunAction();
  const { dateTime } = useFormat();
  const queryClient = useQueryClient();
  const setDisplayName = usePreferences((s) => s.setDisplayName);
  const [name, setName] = useState(me.user.displayName);
  const devices = useQuery({ queryKey: ['devices'], queryFn: api.devices });
  const save = useMutation({
    mutationFn: () => api.updateMe({ displayName: name.trim() }),
    onSuccess: async () => {
      setDisplayName(name.trim());
      notifier.success(t('portal.saved'));
      await reloadMe();
    },
  });

  return (
    <div data-testid="profile-page">
      <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />
      <div className="grid max-w-2xl gap-4">
        <Card className="space-y-4 p-5 shadow-none">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) save.mutate();
            }}
          >
            <TextField label={t('profile.name')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            <TextField label={t('profile.email')} value={me.user.email} readOnly dir="ltr" />
            {save.isError && <FormError>{errorMessage(save.error)}</FormError>}
            <Button type="submit" loading={save.isPending} disabled={!name.trim() || name.trim() === me.user.displayName}>
              {t('portal.save')}
            </Button>
          </form>
        </Card>
        <Card className="space-y-3 p-5 shadow-none">
          <Typography variant="title">{t('profile.memberships')}</Typography>
          <ul className="space-y-2">
            {me.memberships.map((m) => (
              <li key={m.orgId} className="flex items-center justify-between gap-3 text-sm">
                <span dir="auto">{m.orgType === 'personal' ? t('portal.personal') : m.orgName}</span>
                <Badge>{t(`roles.${m.role}`)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-3 p-5 shadow-none">
          <Typography variant="title">{t('profile.devices')}</Typography>
          <QueryState isPending={devices.isPending} error={devices.error}>
            <ul className="divide-y divide-border">
              {devices.data?.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-3">
                  <MonitorSmartphone className="size-5 shrink-0 text-fg-muted" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm" dir="ltr">
                      {d.userAgent ?? d.platform}
                    </div>
                    <Typography variant="caption">{t('profile.lastUsed', { date: dateTime(d.lastUsedAt) })}</Typography>
                  </div>
                  {d.current ? (
                    <Badge tone="primary">{t('profile.thisDevice')}</Badge>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        void run(async () => {
                          await api.revokeDevice(d.id);
                          notifier.success(t('profile.deviceSignedOut'));
                          await queryClient.invalidateQueries({ queryKey: ['devices'] });
                        })
                      }
                    >
                      {t('profile.signOutDevice')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </QueryState>
        </Card>
      </div>
    </div>
  );
}
