'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DirectionalIcon } from '@/components/ui/directional-icon';
import { Drawer } from '@/components/ui/drawer';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { formatShortDate, shiftDate } from '@/lib/calendar/date';
import { useCalendarDay, useCancelBooking, useCreatePhoneBooking } from '@/lib/calendar/queries';
import { cn } from '@/lib/utils';
import type { BookingSource, CalendarDoctor, CalendarSlot } from '@mawid/shared';

import { AddBookingPanel } from './add-booking-panel';
import { BookingDetailsPanel } from './booking-details-panel';
import { CalendarGrid, SOURCE_CLASSES } from './calendar-grid';

const LEGEND: { key: BookingSource | 'TIME_OFF'; className: string }[] = [
  { key: 'APP', className: SOURCE_CLASSES.APP },
  { key: 'AGENT', className: SOURCE_CLASSES.AGENT },
  { key: 'PHONE', className: SOURCE_CLASSES.PHONE },
  { key: 'TIME_OFF', className: 'bg-muted' },
];

/**
 * The clinic calendar: today's grid of every doctor, with phone bookings and cancellation in side
 * panels. `date === null` means "today in the clinic"; the answer's own date drives the controls.
 */
export function CalendarPage() {
  const t = useTranslations('calendar');
  const tp = useTranslations('dashboard.pages.calendar');
  const tc = useTranslations('common');
  const locale = useLocale();
  const toast = useToast();
  const [date, setDate] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ doctor: CalendarDoctor; slot: CalendarSlot } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const day = useCalendarDay(date);
  const create = useCreatePhoneBooking();
  const cancel = useCancelBooking();

  const current = day.data?.date ?? date;
  const opened = day.data?.doctors
    .flatMap((doctor) => doctor.slots)
    .find((slot) => slot.booking?.id === openId)?.booking;

  function go(next: string) {
    setDate(next);
    setAdding(null);
    setOpenId(null);
  }

  function renderBody() {
    if (day.isPending) {
      return (
        <div role="status" aria-label={tc('loading')} className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      );
    }
    if (day.isError) {
      return (
        <ErrorState
          title={t('loadError')}
          retryLabel={tc('retry')}
          onRetry={() => void day.refetch()}
        />
      );
    }
    if (day.data.doctors.every((doctor) => doctor.slots.length === 0)) {
      return <EmptyState title={t('empty.title')} description={t('empty.body')} />;
    }
    return (
      <CalendarGrid
        day={day.data}
        onAdd={(doctor, slot) => {
          create.reset();
          setAdding({ doctor, slot });
        }}
        onOpen={(id) => {
          cancel.reset();
          setOpenId(id);
        }}
      />
    );
  }

  return (
    <main>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{tp('title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('hint')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            aria-label={t('nav.previous')}
            disabled={current === null}
            onClick={() => {
              if (current) go(shiftDate(current, -1));
            }}
          >
            <DirectionalIcon icon={ChevronLeft} />
          </Button>
          <label className="flex flex-col items-center text-sm font-medium">
            <span aria-live="polite">{current ? formatShortDate(current, locale) : '…'}</span>
            <Input
              type="date"
              aria-label={t('nav.pickDate')}
              value={current ?? ''}
              onChange={(event) => {
                if (event.target.value) go(event.target.value);
              }}
              className="mt-1 w-40"
            />
          </label>
          <Button
            variant="secondary"
            aria-label={t('nav.next')}
            disabled={current === null}
            onClick={() => {
              if (current) go(shiftDate(current, 1));
            }}
          >
            <DirectionalIcon icon={ChevronRight} />
          </Button>
        </div>
      </div>

      <ul aria-label={t('legend.label')} className="mb-4 flex flex-wrap gap-4 text-xs">
        {LEGEND.map(({ key, className }) => (
          <li key={key} className="flex items-center gap-1.5">
            <span className={cn('size-3 rounded-sm border', className)} aria-hidden="true" />
            {t(`legend.${key}`)}
          </li>
        ))}
      </ul>

      <Card className="p-2">{renderBody()}</Card>

      <Drawer
        open={adding !== null}
        onOpenChange={(open) => {
          if (!open) setAdding(null);
        }}
      >
        {adding ? (
          <AddBookingPanel
            key={adding.slot.startsAt + adding.doctor.id}
            doctor={adding.doctor}
            slot={adding.slot}
            pending={create.isPending}
            error={create.error}
            onSubmit={(input) => {
              create.mutate(
                { doctorId: adding.doctor.id, startsAt: adding.slot.startsAt, ...input },
                {
                  onSuccess: () => {
                    toast.show(t('toast.added'));
                    setAdding(null);
                  },
                },
              );
            }}
          />
        ) : null}
      </Drawer>

      <Drawer
        open={opened !== undefined && opened !== null}
        onOpenChange={(open) => {
          if (!open) setOpenId(null);
        }}
      >
        {opened ? (
          <BookingDetailsPanel
            booking={opened}
            pending={cancel.isPending}
            error={cancel.error}
            onCancel={() => {
              cancel.mutate(opened.id, {
                onSuccess: () => {
                  toast.show(t('toast.cancelled'));
                  setOpenId(null);
                },
              });
            }}
          />
        ) : null}
      </Drawer>
    </main>
  );
}
