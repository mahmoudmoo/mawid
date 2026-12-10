'use client';

import {
  CalendarDays,
  LayoutDashboard,
  MessageSquare,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Link, usePathname } from '@/i18n/navigation';
import { DASHBOARD_ROUTES, type DashboardRoute } from '@/lib/auth/dashboard-routes';
import { cn } from '@/lib/utils';

const ICONS: Record<DashboardRoute, LucideIcon> = {
  overview: LayoutDashboard,
  calendar: CalendarDays,
  doctors: Stethoscope,
  chats: MessageSquare,
};

interface SidebarProps {
  onSignOut: () => void;
  signingOut: boolean;
}

/**
 * Dark navigation rail (a top block under 768 px). The active section carries
 * `aria-current="page"`, which also drives its highlight.
 */
export function Sidebar({ onSignOut, signingOut }: SidebarProps) {
  const t = useTranslations();
  const pathname = usePathname();

  return (
    <aside className="flex flex-col gap-4 bg-[#0f1b2d] p-4 text-white md:min-h-dvh md:w-60 md:shrink-0">
      <div className="flex items-center gap-3">
        <span className="bg-primary flex size-9 items-center justify-center rounded-md">
          <CalendarDays className="size-5" aria-hidden="true" />
        </span>
        <div className="leading-tight">
          <p className="font-bold">{t('common.appName')}</p>
          <p className="text-xs text-slate-300">{t('dashboard.clinicSubtitle')}</p>
        </div>
      </div>

      <nav aria-label={t('dashboard.nav.label')} className="md:flex-1">
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {DASHBOARD_ROUTES.map((route) => {
            // eslint-disable-next-line security/detect-object-injection -- `route` comes from the DASHBOARD_ROUTES constant
            const Icon = ICONS[route];
            const active = pathname === `/${route}`;
            return (
              <li key={route}>
                <Link
                  href={`/${route}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'focus-visible:ring-ring flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none',
                    active ? 'bg-primary text-white' : 'text-slate-200 hover:bg-white/10',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {t(`dashboard.nav.${route}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex flex-col gap-3">
        <div className="[&_button]:w-full [&_button]:border-white/20 [&_button]:bg-white/5 [&_button]:text-white [&_button]:hover:bg-white/10">
          <Suspense fallback={null}>
            <LanguageSwitcher />
          </Suspense>
        </div>
        <p className="text-xs text-slate-300">
          {t('auth.signedInAs', { role: t('auth.roleAdmin') })}
        </p>
        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className="focus-visible:ring-ring rounded-md px-3 py-2 text-start text-sm font-medium text-slate-200 hover:bg-white/10 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60"
        >
          {t('auth.signOut')}
        </button>
      </div>
    </aside>
  );
}
