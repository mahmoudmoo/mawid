'use client';

import { Copy, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { formatMinutes, weekdayName } from '@/lib/schedule/format';
import { WEEK_ORDER } from '@/lib/schedule/hours-summary';
import { useReplaceHours } from '@/lib/schedule/queries';
import {
  HOURS_GRANULARITY_MINUTES,
  ReplaceHoursSchema,
  hmToMinutes,
  minutesToHm,
  type AdminDoctor,
} from '@mawid/shared';

interface Range {
  /** Local identity so rows keep their state while others are added or removed. */
  key: number;
  weekday: number;
  start: string;
  end: string;
}

type HoursErrorKey =
  'rangesOverlap' | 'endBeforeStart' | 'timeGranularity' | 'timeInvalid' | 'tooManyRanges';
const KNOWN_ERRORS: readonly HoursErrorKey[] = [
  'rangesOverlap',
  'endBeforeStart',
  'timeGranularity',
  'timeInvalid',
  'tooManyRanges',
];

const DAY_MINUTES = 24 * 60;
const STEPS = Array.from(
  { length: DAY_MINUTES / HOURS_GRANULARITY_MINUTES + 1 },
  (_, index) => index * HOURS_GRANULARITY_MINUTES,
);

let nextKey = 1;

/** The range proposed by "Add hours": an hour after the day's last range, or 9–5 on an empty day. */
function proposeRange(weekday: number, existing: readonly Range[]): Range {
  const ends = existing.map((range) => hmToMinutes(range.end) ?? 0);
  const startMinutes = ends.length === 0 ? 9 * 60 : Math.min(Math.max(...ends), DAY_MINUTES - 60);
  const endMinutes = ends.length === 0 ? 17 * 60 : startMinutes + 60;
  return {
    key: nextKey++,
    weekday,
    start: minutesToHm(startMinutes),
    end: minutesToHm(endMinutes),
  };
}

/**
 * Weekly hours editor: one row per weekday (Saturday first) with any number of ranges, plus
 * "copy to all days". It validates with the same Zod schema as the API (`ReplaceHoursSchema`)
 * and saves the whole week in one request, exactly what the API replaces.
 */
export function HoursEditor({ doctor }: { doctor: AdminDoctor }) {
  const t = useTranslations('schedule');
  const locale = useLocale();
  const toast = useToast();
  const save = useReplaceHours(doctor.id);
  const labels = { am: t('am'), pm: t('pm') };
  const [ranges, setRanges] = useState<Range[]>(() =>
    doctor.workingHours.map((range) => ({ key: nextKey++, ...range })),
  );
  const [rowErrors, setRowErrors] = useState<Map<number, string>>(new Map());
  const [formError, setFormError] = useState<string | null>(null);

  const update = (key: number, changes: Partial<Pick<Range, 'start' | 'end'>>) => {
    setRanges((current) =>
      current.map((range) => (range.key === key ? { ...range, ...changes } : range)),
    );
  };

  function copyToAll(weekday: number) {
    setRanges((current) => {
      const source = current.filter((range) => range.weekday === weekday);
      return WEEK_ORDER.flatMap((day) =>
        source.map((range) => ({
          key: day === weekday ? range.key : nextKey++,
          weekday: day,
          start: range.start,
          end: range.end,
        })),
      );
    });
  }

  function submit() {
    const ordered = WEEK_ORDER.flatMap((day) => ranges.filter((range) => range.weekday === day));
    const payload = ordered.map(({ weekday, start, end }) => ({ weekday, start, end }));
    const parsed = ReplaceHoursSchema.safeParse(payload);
    if (!parsed.success) {
      const next = new Map<number, string>();
      let general: string | null = null;
      for (const issue of parsed.error.issues) {
        const known = KNOWN_ERRORS.find((key) => key === issue.message);
        const text = known ? t(`hours.errors.${known}`) : t('hours.errors.generic');
        const index = issue.path[0];
        const row = typeof index === 'number' ? ordered.at(index) : undefined;
        if (row) {
          if (!next.has(row.weekday)) next.set(row.weekday, text);
        } else {
          general ??= text;
        }
      }
      setRowErrors(next);
      setFormError(general);
      return;
    }
    setRowErrors(new Map());
    setFormError(null);
    save.mutate(parsed.data, {
      onSuccess: () => {
        toast.show(t('hours.saved'));
      },
      onError: () => {
        setFormError(t('hours.errors.generic'));
      },
    });
  }

  const optionLabel = (minutes: number) => formatMinutes(minutes, labels);

  return (
    <section aria-labelledby="hours-title" className="flex flex-col gap-3">
      <h3 id="hours-title" className="text-base font-semibold">
        {t('hours.title')}
      </h3>
      <ul className="flex flex-col divide-y rounded-md border">
        {WEEK_ORDER.map((weekday) => {
          const day = weekdayName(weekday, locale, 'long');
          const ofDay = ranges.filter((range) => range.weekday === weekday);
          const error = rowErrors.get(weekday);
          return (
            <li key={weekday} className="flex flex-col gap-2 p-3">
              <div className="flex flex-wrap items-start gap-3">
                <p className="w-24 pt-2 text-sm font-medium">{day}</p>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  {ofDay.length === 0 ? (
                    <p className="text-muted-foreground pt-2 text-sm">{t('hours.closed')}</p>
                  ) : null}
                  {ofDay.map((range) => (
                    <div key={range.key} className="flex flex-wrap items-center gap-2">
                      <Select
                        aria-label={t('hours.fromLabel', { day })}
                        className="w-32"
                        value={range.start}
                        onChange={(event) => {
                          update(range.key, { start: event.target.value });
                        }}
                      >
                        {STEPS.slice(0, -1).map((minutes) => (
                          <option key={minutes} value={minutesToHm(minutes)}>
                            {optionLabel(minutes)}
                          </option>
                        ))}
                      </Select>
                      <span aria-hidden="true">–</span>
                      <Select
                        aria-label={t('hours.toLabel', { day })}
                        className="w-32"
                        value={range.end}
                        onChange={(event) => {
                          update(range.key, { end: event.target.value });
                        }}
                      >
                        {STEPS.slice(1).map((minutes) => (
                          <option key={minutes} value={minutesToHm(minutes)}>
                            {optionLabel(minutes)}
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="ghost"
                        aria-label={t('hours.removeLabel', { day })}
                        onClick={() => {
                          setRanges((current) => current.filter((item) => item.key !== range.key));
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                  {error ? (
                    <p role="alert" className="text-danger text-xs">
                      {error}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-1">
                    <Button
                      variant="ghost"
                      aria-label={t('hours.addLabel', { day })}
                      onClick={() => {
                        setRanges((current) => [
                          ...current,
                          proposeRange(
                            weekday,
                            current.filter((range) => range.weekday === weekday),
                          ),
                        ]);
                      }}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      {t('hours.add')}
                    </Button>
                    {ofDay.length > 0 ? (
                      <Button
                        variant="ghost"
                        aria-label={t('hours.copyLabel', { day })}
                        onClick={() => {
                          copyToAll(weekday);
                        }}
                      >
                        <Copy className="size-4" aria-hidden="true" />
                        {t('hours.copyToAll')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {formError ? (
        <p role="alert" className="text-danger rounded-md bg-red-50 px-3 py-2 text-sm">
          {formError}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button loading={save.isPending} onClick={submit}>
          {save.isPending ? t('hours.saving') : t('hours.save')}
        </Button>
      </div>
    </section>
  );
}
