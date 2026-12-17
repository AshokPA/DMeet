import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { LogOut, Menu as MenuIcon, UserRound, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { membershipLabel, portalPages, useApi, useAuth, useRunAction, useSwitchOrg, type PortalPage } from '@dmeet/shared';
import { Avatar, Badge, IconButton, Menu, MenuItem, Popover, Select, Spinner, Typography } from '@/components/ui';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { cn } from '@/lib/cn';
import { NAV } from './nav';

/** /app: signed-in portal with a sidebar that shows only the pages the role allows. */
export function PortalLayout() {
  const status = useAuth((s) => s.status);
  const location = useLocation();
  if (status === 'loading') {
    return (
      <div className="flex min-h-full items-center justify-center">
        <Spinner className="size-8" />
      </div>
    );
  }
  if (status === 'signed-out') return <ToSignIn from={location.href} />;
  return <PortalShell />;
}

/**
 * Goes to the sign-in page once. While that page loads, the address is already /login?redirect=… and
 * this is still shown: <Navigate> would redirect again on every render, each time around the last one,
 * and freeze the page.
 */
function ToSignIn({ from }: { from: string }) {
  const navigate = useNavigate();
  const first = useRef(from);
  useEffect(() => void navigate({ to: '/login', search: { redirect: first.current }, replace: true }), [navigate]);
  return null;
}

function PortalShell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-full bg-canvas">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-border bg-surface lg:flex">
        <Sidebar />
      </aside>
      {/* Phone drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label={t('common.close')} className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-72 max-w-[85%] flex-col bg-surface shadow-float">
            <div className="absolute end-2 top-3">
              <IconButton icon={X} label={t('common.close')} tooltip={false} variant="ghost" onClick={() => setOpen(false)} />
            </div>
            <Sidebar />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-canvas/90 px-4 backdrop-blur sm:px-6">
          <IconButton icon={MenuIcon} label={t('portal.openMenu')} tooltip={false} variant="ghost" className="lg:hidden" onClick={() => setOpen(true)} />
          <div className="flex-1" />
          <LanguageSwitcher />
          <ThemeToggle />
        </header>
        <main key={location.pathname} className="mx-auto w-full max-w-6xl flex-1 animate-enter px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Sidebar() {
  const { t } = useTranslation();
  const me = useAuth((s) => s.me)!;
  const pages = useMemo(() => portalPages(me), [me]);
  return (
    <div className="flex h-full flex-col gap-4 p-4" data-testid="portal-sidebar">
      <Logo className="px-2 py-1" />
      <CompanySwitcher />
      {/* -mx-1 px-1: room for the items' 2px hover nudge, so the scrolling nav doesn't grow a horizontal scrollbar. */}
      <nav aria-label={t('portal.navLabel')} className="-mx-1 flex-1 space-y-1 overflow-y-auto px-1">
        {NAV.filter((n) => pages.has(n.page)).map(({ page, to, icon: Icon }) => (
          <Link
            key={page}
            to={to}
            data-testid={`nav-${page}`}
            className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-fg-muted transition-all duration-200 hover:translate-x-0.5 hover:bg-surface-muted hover:text-fg rtl:hover:-translate-x-0.5"
            activeProps={{ className: '!bg-primary-soft !text-primary-soft-fg' }}
          >
            <Icon className="size-[18px] transition-transform duration-200 group-hover:scale-110" aria-hidden />
            {t(`portal.nav.${page}`)}
          </Link>
        ))}
      </nav>
      <AccountMenu />
    </div>
  );
}

function CompanySwitcher() {
  const { t } = useTranslation();
  const switchOrg = useSwitchOrg();
  const run = useRunAction();
  const me = useAuth((s) => s.me)!;
  const active = me.memberships.find((m) => m.orgId === me.activeOrgId);
  const orgLabel = (m: (typeof me.memberships)[number]) => (m.orgType === 'personal' ? t('portal.personal') : m.orgName);

  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      {me.memberships.length > 1 ? (
        <Select
          label={t('portal.switchCompany')}
          hideLabel
          value={me.activeOrgId ?? ''}
          options={me.memberships.map((m) => ({ value: m.orgId, label: orgLabel(m) }))}
          onValueChange={(orgId) => void run(() => switchOrg.mutateAsync(orgId))}
          data-testid="company-switcher"
        />
      ) : (
        <Typography variant="title" truncate data-testid="active-company">
          {active ? orgLabel(active) : '—'}
        </Typography>
      )}
      <div className="flex flex-wrap gap-1">
        {active?.orgType === 'company' && (
          <Badge tone={active.isOwner ? 'accent' : 'primary'} data-testid="my-role">
            {membershipLabel(active, t)}
          </Badge>
        )}
        {me.user.platformRole === 'platform_admin' && <Badge tone="warning">{t('roles.platformAdmin')}</Badge>}
      </div>
    </div>
  );
}

function AccountMenu() {
  const { t } = useTranslation();
  const { logout } = useApi();
  const navigate = useNavigate();
  const me = useAuth((s) => s.me)!;
  return (
    <Popover
      side="top"
      align="start"
      className="w-56"
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className="flex w-full items-center gap-3 rounded-xl p-2 text-start hover:bg-surface-muted" data-testid="account-menu">
          <Avatar name={me.user.displayName} size="sm" />
          <span className="min-w-0 flex-1">
            <Typography variant="label" truncate className="block">
              {me.user.displayName}
            </Typography>
            <Typography variant="caption" truncate className="block" dir="ltr">
              {me.user.email}
            </Typography>
            {/* Named by what it shows (name and email), then what it opens. */}
            <span className="sr-only">{t('portal.accountMenu')}</span>
          </span>
        </button>
      )}
    >
      {({ close }) => (
        <Menu>
          <MenuItem
            icon={UserRound}
            label={t('portal.nav.profile')}
            onSelect={() => {
              close();
              void navigate({ to: '/app/profile' });
            }}
          />
          <MenuItem
            icon={LogOut}
            label={t('auth.signOut')}
            tone="danger"
            onSelect={() => {
              close();
              void logout().then(() => navigate({ to: '/' }));
            }}
          />
        </Menu>
      )}
    </Popover>
  );
}

/** Shows the page only if the role allows it. */
export function RequirePage({ page, children }: { page: PortalPage; children: ReactNode }) {
  const { t } = useTranslation();
  const me = useAuth((s) => s.me);
  if (!portalPages(me).has(page)) {
    return (
      <div className="py-16 text-center" data-testid="no-access">
        <Typography variant="description">{t('portal.noAccess')}</Typography>
      </div>
    );
  }
  return <>{children}</>;
}

/** Title row of a portal page. */
export function PageHeader({ title, subtitle, actions, className }: { title: string; subtitle?: string; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0 space-y-1">
        <Typography variant="h1">{title}</Typography>
        {subtitle && <Typography variant="description">{subtitle}</Typography>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
