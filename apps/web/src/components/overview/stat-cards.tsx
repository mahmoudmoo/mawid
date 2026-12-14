import { useLocale, useTranslations } from 'next-intl';

import { Card } from '@/components/ui/card';
import { numberLabel, percentLabel } from '@/lib/overview/format';
import { cn } from '@/lib/utils';
import type { Overview } from '@mawid/shared';

function StatCard({
  label,
  value,
  note,
  tone = 'muted',
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'good' | 'muted';
}) {
  return (
    <Card className="p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      <p
        className={cn('mt-0.5 text-xs', tone === 'good' ? 'text-success' : 'text-muted-foreground')}
      >
        {note}
      </p>
    </Card>
  );
}

/** The four numbers that answer "how is the clinic doing this week?". */
export function StatCards({ overview }: { overview: Overview }) {
  const t = useTranslations('overview.stats');
  const locale = useLocale();
  const { bookings, assistant, noShow, topDoctor } = overview;

  function changeNote(): { text: string; good: boolean } {
    const pct = bookings.changePct;
    if (pct === null) return { text: t('changeNone'), good: false };
    if (pct === 0) return { text: t('changeSame'), good: false };
    const text =
      pct > 0
        ? t('changeUp', { pct: numberLabel(pct, locale) })
        : t('changeDown', { pct: numberLabel(pct, locale) });
    return { text, good: pct > 0 };
  }

  function noShowNote(): { text: string; good: boolean } {
    const [now, before] = [noShow.ratePct, noShow.previousRatePct];
    if (now === null || before === null) return { text: t('noShowNone'), good: false };
    const pct = percentLabel(before, locale);
    if (now === before) return { text: t('noShowSame'), good: false };
    // Fewer no-shows is the good direction.
    return now < before
      ? { text: t('noShowDown', { pct }), good: true }
      : { text: t('noShowUp', { pct }), good: false };
  }

  const change = changeNote();
  const missed = noShowNote();
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label={t('bookings')}
        value={numberLabel(bookings.total, locale)}
        note={change.text}
        tone={change.good ? 'good' : 'muted'}
      />
      <StatCard
        label={t('assistant')}
        value={percentLabel(assistant.sharePct, locale)}
        note={t('assistantCount', { count: assistant.count })}
      />
      <StatCard
        label={t('noShow')}
        value={percentLabel(noShow.ratePct, locale)}
        note={missed.text}
        tone={missed.good ? 'good' : 'muted'}
      />
      <StatCard
        label={t('topDoctor')}
        value={topDoctor ? (locale === 'ar' ? topDoctor.nameAr : topDoctor.nameEn) : '—'}
        note={topDoctor ? t('topDoctorVisits', { count: topDoctor.bookings }) : t('none')}
        tone={topDoctor ? 'good' : 'muted'}
      />
    </div>
  );
}
