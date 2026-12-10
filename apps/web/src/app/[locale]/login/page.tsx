import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { LoginView } from '@/components/auth/login-view';
import { routing } from '@/i18n/routing';

import type { Metadata } from 'next';

interface LoginPageProps {
  params: Promise<{ locale: string }>;
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LoginPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'auth.meta' });
  // The dashboard login must never be indexed.
  return { title: { absolute: t('loginTitle') }, robots: { index: false, follow: false } };
}

export default async function LoginPage({ params }: Readonly<LoginPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering (see i18n/request.ts)
  setRequestLocale(locale);
  return (
    // useSearchParams (the `next` target) needs Suspense on a statically generated page.
    <Suspense fallback={null}>
      <LoginView />
    </Suspense>
  );
}
