import { useNavigate } from '@tanstack/react-router';
import { MonitorUp, ShieldCheck, Sparkles, Video, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Typography } from '@/components/ui';
import { AppHeader } from '@/components/layout/AppHeader';
import { Aurora } from '@/components/layout/Aurora';
import { generateMeetingCode } from '@dmeet/shared';
import { HeroPreview } from './HeroPreview';
import { JoinByCodeForm } from './JoinByCodeForm';

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const startMeeting = () => void navigate({ to: '/$meetingId', params: { meetingId: generateMeetingCode() } });

  return (
    <div className="relative isolate flex min-h-full flex-col">
      <Aurora />
      <AppHeader />
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 py-10 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-16">
        <section className="space-y-8">
          <div className="animate-enter space-y-4">
            <Typography variant="display">{t('home.title')}</Typography>
            <Typography variant="body-lg" tone="muted" className="max-w-xl">
              {t('home.subtitle')}
            </Typography>
          </div>
          <div className="flex animate-enter flex-col gap-3 [animation-delay:90ms] sm:flex-row sm:items-start">
            <Button size="lg" startIcon={Video} onClick={startMeeting}>
              {t('home.newMeeting')}
            </Button>
            <JoinByCodeForm />
          </div>
          <div className="grid gap-3 pt-4 sm:grid-cols-3">
            <Feature icon={Sparkles} title={t('home.features.hdTitle')} text={t('home.features.hdText')} delay={180} />
            <Feature icon={ShieldCheck} title={t('home.features.hostTitle')} text={t('home.features.hostText')} delay={260} />
            <Feature icon={MonitorUp} title={t('home.features.shareTitle')} text={t('home.features.shareText')} delay={340} />
          </div>
        </section>
        <section className="hidden animate-enter [animation-delay:150ms] lg:block">
          <HeroPreview />
        </section>
      </main>
    </div>
  );
}

function Feature({ icon: Icon, title, text, delay }: { icon: LucideIcon; title: string; text: string; delay: number }) {
  return (
    <Card className="group lift animate-enter space-y-2 bg-surface/80 p-4 shadow-none backdrop-blur" style={{ animationDelay: `${delay}ms` }}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <Typography variant="title">{title}</Typography>
      <Typography variant="caption" className="block">
        {text}
      </Typography>
    </Card>
  );
}
