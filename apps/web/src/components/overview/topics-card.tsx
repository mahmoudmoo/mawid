import { useLocale, useTranslations } from 'next-intl';

import { Card, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { percentLabel } from '@/lib/overview/format';
import type { Overview } from '@mawid/shared';

/** Share of the week's assistant conversations per topic; most asked first. */
export function TopicsCard({ overview }: { overview: Overview }) {
  const t = useTranslations('overview.topics');
  const locale = useLocale();
  const topics = [...overview.topics].sort((a, b) => b.sharePct - a.sharePct);
  return (
    <Card>
      <CardTitle>{t('title')}</CardTitle>
      {overview.conversations === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyBody')} />
      ) : (
        <ul aria-label={t('listLabel')} className="flex flex-col gap-3">
          {topics.map((topic) => (
            <li key={topic.topic}>
              <div className="flex items-baseline justify-between text-sm">
                <span>{t(topic.topic)}</span>
                <span className="font-semibold">{percentLabel(topic.sharePct, locale)}</span>
              </div>
              <div aria-hidden="true" className="bg-muted mt-1 h-1.5 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full"
                  style={{ width: `${String(topic.sharePct)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
