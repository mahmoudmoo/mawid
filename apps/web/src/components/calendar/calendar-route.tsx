import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';

import type { PlaceholderRouteProps } from '@/components/dashboard/placeholder-route';
import { routing } from '@/i18n/routing';

import { CalendarPage } from './calendar-page';

/** Server wrapper of the calendar page: an unknown `[locale]` is a 404, like every dashboard section. */
export async function CalendarRoute({ params }: PlaceholderRouteProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering (see i18n/request.ts)
  setRequestLocale(locale);
  return <CalendarPage />;
}
