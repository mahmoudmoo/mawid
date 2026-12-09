import { CalendarCheck } from 'lucide-react';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Badge } from '@/components/ui/badge';
import { routing } from '@/i18n/routing';

import type { Metadata } from 'next';

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

/** Pre-renders the placeholder page for every locale at build time (served from the CDN). */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'home.meta' });
  return { title: { absolute: t('title') }, description: t('description') };
}

/**
 * Home placeholder (`/[locale]`) until the dashboard and landing page arrive. It proves the
 * bilingual shell end to end: locale routing, RTL, fonts, the UI kit and the language switcher.
 */
export default async function HomePage({ params }: Readonly<HomePageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering (see i18n/request.ts)
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const common = await getTranslations('common');

  return (
    <div className="flex min-h-dvh flex-col bg-[#f4f7f6]">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
        <span className="text-xl font-bold">{common('appName')}</span>
        {/* The switcher reads the query string, which a statically generated page only knows in
            the browser; Suspense lets the rest of the page prerender. */}
        <Suspense fallback={null}>
          <LanguageSwitcher />
        </Suspense>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 pb-16">
        <div className="bg-background w-full max-w-lg rounded-lg border p-8 text-center shadow-sm">
          <span className="bg-primary-soft text-primary mx-auto mb-4 flex size-12 items-center justify-center rounded-md">
            <CalendarCheck className="size-6" aria-hidden="true" />
          </span>
          <Badge status="info">{t('badge')}</Badge>
          <h1 className="mt-4 text-3xl font-bold">{t('title')}</h1>
          <p className="text-muted-foreground mt-3">{t('tagline')}</p>
        </div>
      </main>
    </div>
  );
}
