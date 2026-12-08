import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { buttonStyles, Typography } from '@/components/ui';
import { AppHeader } from './AppHeader';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <Typography variant="display" tone="subtle">
          404
        </Typography>
        <Typography variant="description">{t('home.invalidCode')}</Typography>
        <Link to="/" className={buttonStyles({ variant: 'primary' })}>
          {t('common.backHome')}
        </Link>
      </main>
    </div>
  );
}
