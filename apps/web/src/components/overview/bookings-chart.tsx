import { useLocale, useTranslations } from 'next-intl';

import { Card, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { numberLabel, weekdayLabel } from '@/lib/overview/format';
import { cn } from '@/lib/utils';
import type { Overview } from '@mawid/shared';

/**
 * Bookings per day as a bar chart. The drawing is `aria-hidden`; the figure itself is one
 * `role="img"` whose label reads every value, so a screen reader gets the same answer as the eye
 * in one sentence. The busiest day (first one on a tie) is the darker bar.
 */
export function BookingsChart({ overview }: { overview: Overview }) {
  const t = useTranslations('overview.chart');
  const locale = useLocale();
  const { perDay, bookings } = overview;

  if (bookings.total === 0) {
    return (
      <Card>
        <CardTitle>{t('title')}</CardTitle>
        <EmptyState title={t('emptyTitle')} description={t('emptyBody')} />
      </Card>
    );
  }

  const max = Math.max(...perDay.map((day) => day.count));
  const peak = perDay.findIndex((day) => day.count === max);
  const summary = perDay
    .map((day) =>
      t('day', { day: weekdayLabel(day.date, locale), count: numberLabel(day.count, locale) }),
    )
    .join(locale === 'ar' ? '، ' : ', ');

  return (
    <Card>
      <CardTitle>{t('title')}</CardTitle>
      <div role="img" aria-label={t('summary', { summary })} className="flex h-44 items-end gap-3">
        {perDay.map((day, index) => (
          <div
            key={day.date}
            aria-hidden="true"
            data-testid="bar"
            data-peak={index === peak ? 'true' : undefined}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
          >
            <span className="text-muted-foreground mb-1 text-center text-xs">
              {numberLabel(day.count, locale)}
            </span>
            <div
              style={{ height: `${String(max === 0 ? 0 : (day.count / max) * 80)}%` }}
              className={cn('rounded-t-md', index === peak ? 'bg-primary' : 'bg-primary/40')}
            />
            <span className="text-muted-foreground mt-1 text-center text-xs">
              {weekdayLabel(day.date, locale)}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
