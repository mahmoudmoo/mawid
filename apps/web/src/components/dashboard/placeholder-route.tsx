import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { routing } from '@/i18n/routing';
import type { DashboardRoute } from '@/lib/auth/dashboard-routes';

import { PlaceholderPage } from './placeholder-page';

import type { Metadata } from 'next';

export interface PlaceholderRouteProps {
  params: Promise<{ locale: string }>;
}

/**
 * Shared bodies of the dashboard section pages, so each section file stays tiny and none can
 * forget the locale allow-list check (an unknown `[locale]` is a 404).
 */
export function placeholderStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function placeholderMetadata(
  route: DashboardRoute,
  { params }: PlaceholderRouteProps,
): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: `dashboard.pages.${route}` });
  return { title: t('title'), robots: { index: false } };
}

export async function PlaceholderRoute({
  route,
  params,
}: PlaceholderRouteProps & { route: DashboardRoute }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering (see i18n/request.ts)
  setRequestLocale(locale);
  return <PlaceholderPage route={route} />;
}
