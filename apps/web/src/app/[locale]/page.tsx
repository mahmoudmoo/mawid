import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { LandingPage } from '@/components/landing/landing-page';
import { routing } from '@/i18n/routing';
import { getSiteUrl } from '@/lib/site-url';

import type { Metadata } from 'next';

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

/** Pre-renders the landing page for every locale at build time (served from the CDN). */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'home.meta' });
  const site = getSiteUrl();
  const other = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;
  return {
    title: { absolute: t('title') },
    description: t('description'),
    alternates: {
      canonical: `${site}/${locale}`,
      // `hreflang` for every language plus the default for unmatched visitors.
      languages: {
        ar: `${site}/ar`,
        en: `${site}/en`,
        'x-default': `${site}/${routing.defaultLocale}`,
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'Mawid',
      title: t('title'),
      description: t('description'),
      url: `${site}/${locale}`,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      alternateLocale: other === 'ar' ? 'ar_EG' : 'en_US',
      // The image itself comes from ./opengraph-image.tsx (one per locale).
    },
    twitter: { card: 'summary_large_image', title: t('title'), description: t('description') },
  };
}

/** The public landing page: pitch, demo links, features and the stack. */
export default async function HomePage({ params }: Readonly<HomePageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering (see i18n/request.ts)
  setRequestLocale(locale);
  return <LandingPage locale={locale} />;
}
