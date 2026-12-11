'use client';

import { Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { formatDate, formatMinutes, parseWallClock } from '@/lib/schedule/format';
import {
  useCreateTimeOff,
  useDeleteTimeOff,
  useTimeOff,
  useTimeOffDays,
} from '@/lib/schedule/queries';
import {
  HOURS_GRANULARITY_MINUTES,
  TIME_OFF_REASON_MAX_LENGTH,
  hmToMinutes,
  minutesToHm,
  type TimeOff,
} from '@mawid/shared';

const DAY_MINUTES = 24 * 60;
const STEPS = Array.from(
  { length: DAY_MINUTES / HOURS_GRANULARITY_MINUTES },
  (_, index) => index * HOURS_GRANULARITY_MINUTES,
);

/**
 * Time-off list and the "block this time" form for one doctor. Dates and offsets come from the
 * API (`time-off/days`), and times are shown as the clinic's wall clock, so what the admin sees
 * is what the doctor sees in the app.
 */
export function TimeOffPanel({ doctorId }: { doctorId: string }) {
  const t = useTranslations('schedule.timeOff');
  const ts = useTranslations('schedule');
  const tc = useTranslations('common');
  const locale = useLocale();
  const toast = useToast();
  const list = useTimeOff(doctorId);
  const days = useTimeOffDays(doctorId);
  const create = useCreateTimeOff(doctorId);
  const remove = useDeleteTimeOff(doctorId);
  const labels = { am: ts('am'), pm: ts('pm') };
  const [date, setDate] = useState('');
  const [from, setFrom] = useState('16:00');
  const [to, setTo] = useState('18:00');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [affected, setAffected] = useState(0);

  // Preselect the first working day: the usual reason to open this form is to block a workday.
  const allDays = days.data?.days ?? [];
  const firstDay = (allDays.find((day) => day.open) ?? allDays[0])?.date ?? '';
  const chosenDate = date === '' ? firstDay : date;

  function describe(block: TimeOff): string {
    const start = parseWallClock(block.startsAt);
    const end = parseWallClock(block.endsAt);
    const startTime = formatMinutes(start.minutes, labels);
    const endTime = formatMinutes(end.minutes, labels);
    if (start.date === end.date) {
      return `${formatDate(start.date, locale)} · ${startTime} – ${endTime}`;
    }
    return `${formatDate(start.date, locale)} ${startTime} – ${formatDate(end.date, locale)} ${endTime}`;
  }

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const day = days.data?.days.find((item) => item.date === chosenDate);
    if (!day) return;
    if ((hmToMinutes(to) ?? 0) <= (hmToMinutes(from) ?? 0)) {
      setError(t('errors.endBeforeStart'));
      return;
    }
    setError(null);
    create.mutate(
      {
        startsAt: `${day.date}T${from}:00${day.offset}`,
        endsAt: `${day.date}T${to}:00${day.offset}`,
        ...(reason.trim() === '' ? {} : { reason: reason.trim() }),
      },
      {
        onSuccess: (created) => {
          setAffected(created.affectedBookings.length);
          setReason('');
          toast.show(t('blocked'));
        },
        onError: () => {
          setError(t('errors.generic'));
        },
      },
    );
  }

  function renderList() {
    if (list.isPending) {
      return (
        <div role="status" aria-label={tc('loading')}>
          <Skeleton className="h-10 w-full" />
        </div>
      );
    }
    if (list.isError) {
      return (
        <ErrorState
          title={t('loadError')}
          retryLabel={tc('retry')}
          onRetry={() => void list.refetch()}
        />
      );
    }
    if (list.data.length === 0) {
      return <EmptyState title={t('empty.title')} description={t('empty.body')} />;
    }
    return (
      <ul className="flex flex-col divide-y rounded-md border">
        {list.data.map((block) => (
          <li key={block.id} className="flex items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">{describe(block)}</p>
              {block.reason ? (
                <p className="text-muted-foreground text-xs">{block.reason}</p>
              ) : null}
            </div>
            <Button
              variant="secondary"
              loading={remove.isPending && remove.variables === block.id}
              aria-label={t('removeLabel', { when: describe(block) })}
              onClick={() => {
                remove.mutate(block.id, {
                  onSuccess: () => {
                    toast.show(t('removed'));
                  },
                  onError: () => {
                    toast.show(t('errors.generic'), 'error');
                  },
                });
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {t('remove')}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="time-off-title" className="flex flex-col gap-3">
      <h3 id="time-off-title" className="text-base font-semibold">
        {t('title')}
      </h3>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-md border p-3">
        <FormField label={t('day')}>
          <Select
            name="day"
            value={chosenDate}
            disabled={!days.data}
            onChange={(event) => {
              setDate(event.target.value);
            }}
          >
            {(days.data?.days ?? []).map((day) => (
              <option key={day.date} value={day.date}>
                {day.open
                  ? formatDate(day.date, locale)
                  : t('closedDay', { day: formatDate(day.date, locale) })}
              </option>
            ))}
          </Select>
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label={t('from')}>
            <Select
              name="from"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
              }}
            >
              {STEPS.map((minutes) => (
                <option key={minutes} value={minutesToHm(minutes)}>
                  {formatMinutes(minutes, labels)}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('to')} error={error ?? undefined}>
            <Select
              name="to"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
              }}
            >
              {STEPS.slice(1).map((minutes) => (
                <option key={minutes} value={minutesToHm(minutes)}>
                  {formatMinutes(minutes, labels)}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <FormField label={t('reason')} hint={t('optional')}>
          <Input
            name="reason"
            maxLength={TIME_OFF_REASON_MAX_LENGTH}
            placeholder={t('reasonPlaceholder')}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </FormField>
        {affected > 0 ? (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t('affected', { count: affected })}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" loading={create.isPending} disabled={!days.data}>
            {t('block')}
          </Button>
        </div>
      </form>
      {renderList()}
    </section>
  );
}
