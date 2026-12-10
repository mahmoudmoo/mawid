'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useCallback } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { useRouter } from '@/i18n/navigation';
import { safeNextPath } from '@/lib/auth/dashboard-routes';

import { LoginForm } from './login-form';

/** The `/login` card: brand + language switch, heading, and the form. */
export function LoginView() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next');

  const onSignedIn = useCallback(() => {
    router.replace(safeNextPath(next));
  }, [router, next]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f4f7f6] px-4 py-8">
      <div className="bg-background w-full max-w-md rounded-lg border p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-2xl font-bold">{t('common.appName')}</span>
          <Suspense fallback={null}>
            <LanguageSwitcher />
          </Suspense>
        </div>
        <h1 className="text-2xl font-bold">{t('auth.login.title')}</h1>
        <p className="text-muted-foreground mt-2 mb-6">{t('auth.login.subtitle')}</p>
        <LoginForm onSignedIn={onSignedIn} />
      </div>
    </main>
  );
}
