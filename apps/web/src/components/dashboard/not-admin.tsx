'use client';

import { useTranslations } from 'next-intl';
import { Suspense } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Button } from '@/components/ui/button';

interface NotAdminProps {
  name: string;
  onSignOut: () => void;
  signingOut: boolean;
}

/**
 * Shown to a signed-in doctor or patient. Deliberately no navigation and no data: the API also
 * refuses them, this page just explains why instead of showing a broken dashboard.
 */
export function NotAdmin({ name, onSignOut, signingOut }: NotAdminProps) {
  const t = useTranslations('auth');
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f4f7f6] px-4 py-8">
      <div className="bg-background w-full max-w-md rounded-lg border p-6 text-center shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold">{t('notAdmin.title')}</h1>
        <p className="text-muted-foreground mt-3">{t('notAdmin.body', { name })}</p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button onClick={onSignOut} loading={signingOut}>
            {t('signOut')}
          </Button>
          <Suspense fallback={null}>
            <LanguageSwitcher />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
