import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { LayoutDashboard, LogIn, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@dmeet/shared';
import { buttonStyles, IconButton } from '@/components/ui';
import { SettingsDialog } from '@/components/settings/SettingsDialog';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

/** Top bar for the pages outside a call and outside the portal. */
export function AppHeader() {
  const { t } = useTranslation();
  const status = useAuth((s) => s.status);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
      <Logo />
      <div className="flex items-center gap-1">
        <LanguageSwitcher />
        <ThemeToggle />
        <IconButton icon={Settings} label={t('common.settings')} tooltipSide="bottom" onClick={() => setSettingsOpen(true)} />
        {status === 'signed-in' && (
          <Link to="/app" className={buttonStyles({ variant: 'soft', size: 'sm', className: 'ms-2' })} data-testid="open-portal">
            <LayoutDashboard className="size-4" aria-hidden />
            {t('auth.portal')}
          </Link>
        )}
        {status === 'signed-out' && (
          <Link to="/login" search={{ redirect: location.pathname }} className={buttonStyles({ variant: 'soft', size: 'sm', className: 'ms-2' })} data-testid="sign-in">
            <LogIn className="size-4 rtl:-scale-x-100" aria-hidden />
            {t('auth.signIn')}
          </Link>
        )}
      </div>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </header>
  );
}
