'use client';

import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';

import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useLogout, useMe } from '@/lib/auth/session';

import { NotAdmin } from './not-admin';
import { Sidebar } from './sidebar';

/**
 * Decides what a visitor of any dashboard page sees: nothing (redirect to /login) when signed
 * out, the "admins only" page for doctors and patients, the shell for clinic admins. Page
 * content is only ever rendered for admins, so other roles never see dashboard data.
 */
export function DashboardGate({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const logout = useLogout();

  const signedOut = me.data === null;
  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, router, pathname]);

  function signOut() {
    logout.mutate(undefined, {
      onSettled: () => {
        router.replace('/login');
      },
    });
  }

  if (me.isError) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <ErrorState
          title={t('auth.sessionError')}
          retryLabel={t('common.retry')}
          onRetry={() => void me.refetch()}
        />
      </div>
    );
  }

  if (me.data == null) {
    return (
      <div
        className="flex min-h-dvh flex-col gap-4 p-6"
        role="status"
        aria-label={t('common.loading')}
      >
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (me.data.role !== 'CLINIC_ADMIN') {
    return <NotAdmin name={me.data.fullName} onSignOut={signOut} signingOut={logout.isPending} />;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#f4f7f6] md:flex-row">
      <Sidebar onSignOut={signOut} signingOut={logout.isPending} />
      <div className="min-w-0 flex-1 p-4 md:p-8">{children}</div>
    </div>
  );
}
