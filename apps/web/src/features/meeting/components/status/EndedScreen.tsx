import { Link } from '@tanstack/react-router';
import { DoorOpen, PowerOff, ShieldX, UserRoundX, WifiOff, type LucideIcon } from 'lucide-react';
import { useMeetingStore } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import type { EndReason } from '@dmeet/core';
import { Button, buttonStyles, Typography } from '@/components/ui';
import { StatusLayout } from './StatusLayout';

type Copy = { icon: LucideIcon; title: string; text?: string };

export function EndedScreen({ onRejoin }: { onRejoin: () => void }) {
  const { t } = useTranslation();
  const reason = useMeetingStore((s) => s.endReason);
  const copy: Record<Exclude<EndReason, 'join-failed'>, Copy> = {
    left: { icon: DoorOpen, title: t('ended.left') },
    'ended-by-host': { icon: PowerOff, title: t('ended.endedByHost'), text: t('ended.endedByHostText') },
    removed: { icon: UserRoundX, title: t('ended.removed'), text: t('ended.removedText') },
    denied: { icon: ShieldX, title: t('ended.denied'), text: t('ended.deniedText') },
    'connection-lost': { icon: WifiOff, title: t('ended.connectionLost'), text: t('ended.connectionLostText') },
  };
  const { icon: Icon, title, text } = copy[reason && reason !== 'join-failed' ? reason : 'left'];
  return (
    <StatusLayout>
      <span className="flex size-16 items-center justify-center rounded-3xl bg-primary-soft text-primary-soft-fg">
        <Icon className="size-8" aria-hidden />
      </span>
      <div className="space-y-2">
        <Typography variant="h2" data-testid="ended-title">
          {title}
        </Typography>
        {text && <Typography variant="description">{text}</Typography>}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="outline" onClick={onRejoin}>
          {t('ended.rejoin')}
        </Button>
        <Link to="/" className={buttonStyles({ variant: 'primary' })}>
          {t('ended.home')}
        </Link>
      </div>
    </StatusLayout>
  );
}
