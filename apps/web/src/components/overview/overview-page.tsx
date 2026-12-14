'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { longDateLabel } from '@/lib/overview/format';
import { useOverview } from '@/lib/overview/queries';

import { BookingsChart } from './bookings-chart';
import { StatCards } from './stat-cards';
import { TodayTable } from './today-table';
import { TopicsCard } from './topics-card';

/**
 * The admin's landing page: "how is the clinic doing this week?". Everything comes from one
 * request that the API scopes to the admin's clinic and caches for a minute.
 */
export function OverviewPage() {
  const tp = useTranslations('dashboard.pages.overview');
  const t = useTranslations('overview');
  const tc = useTranslations('common');
  const locale = useLocale();
  const overview = useOverview();

  function renderBody() {
    if (overview.isPending) {
      return (
        <div role="status" aria-label={tc('loading')} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-24 w-full" />
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Skeleton className="h-80 w-full" />
            <Skeleton className="h-80 w-full" />
          </div>
        </div>
      );
    }
    if (overview.isError) {
      return (
        <Card>
          <ErrorState
            title={t('loadError')}
            retryLabel={tc('retry')}
            onRetry={() => void overview.refetch()}
          />
        </Card>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <StatCards overview={overview.data} />
        <div className="grid items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
          <TodayTable bookings={overview.data.todayBookings} />
          <div className="flex flex-col gap-4">
            <BookingsChart overview={overview.data} />
            <TopicsCard overview={overview.data} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <main>
      <h1 className="text-2xl font-bold">{tp('title')}</h1>
      <p className="text-muted-foreground mt-1 mb-4 text-sm">
        {overview.data ? longDateLabel(overview.data.today, locale) : tp('description')}
      </p>
      {renderBody()}
    </main>
  );
}
