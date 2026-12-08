import { Link, type ErrorComponentProps } from '@tanstack/react-router';
import { useQueryErrorResetBoundary } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, buttonStyles, Typography } from '@/components/ui';
import { AppHeader } from './AppHeader';

/**
 * Shown when a page crashes while rendering (the router's defaultErrorComponent), instead of the
 * router's built-in English error box. "Try again" re-renders the page and retries failed queries.
 */
// React already logs the error itself (with its component stack), so nothing is logged here.
export function ErrorPage({ reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const queryReset = useQueryErrorResetBoundary();
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main role="alert" className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center" data-testid="error-page">
        <Typography variant="h2">{t('crash.title')}</Typography>
        <Typography variant="description" className="max-w-md">
          {t('crash.body')}
        </Typography>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            startIcon={RotateCcw}
            onClick={() => {
              queryReset.reset();
              reset();
            }}
          >
            {t('crash.retry')}
          </Button>
          <Link to="/" className={buttonStyles({ variant: 'secondary' })}>
            {t('common.backHome')}
          </Link>
        </div>
      </main>
    </div>
  );
}
