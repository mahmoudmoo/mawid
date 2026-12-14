'use client';

import { Plus, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { Table, TableHeaderCell } from '@/components/ui/table';
import { formatMinutes, parseWallClock } from '@/lib/schedule/format';
import { cn } from '@/lib/utils';
import type { BookingSource, CalendarDay, CalendarDoctor, CalendarSlot } from '@mawid/shared';

/** Colour of a booking by where it came from: app teal, assistant indigo, phone amber. */
export const SOURCE_CLASSES: Record<BookingSource, string> = {
  APP: 'bg-primary-soft text-primary-hover',
  AGENT: 'bg-indigo-100 text-indigo-900',
  PHONE: 'bg-warning-soft text-warning',
};

export interface CalendarGridProps {
  day: CalendarDay;
  onAdd: (doctor: CalendarDoctor, slot: CalendarSlot) => void;
  onOpen: (bookingId: string) => void;
}

const CELL = 'h-14 min-w-36 border-b border-s p-1 align-top';

/**
 * The day grid: one row per start time, one column per doctor. A semantic table, so the column
 * order follows the page direction by itself (doctors run right-to-left in Arabic) and screen
 * readers announce "doctor, time" for every cell. Each cell is a real button when it can be used.
 */
export function CalendarGrid({ day, onAdd, onOpen }: CalendarGridProps) {
  const t = useTranslations('calendar');
  const ts = useTranslations('schedule');
  const locale = useLocale();
  const meridiem = { am: ts('am'), pm: ts('pm') };
  const doctorName = (doctor: CalendarDoctor) => (locale === 'ar' ? doctor.nameAr : doctor.nameEn);

  const bySlot = day.doctors.map((doctor) => ({
    doctor,
    slots: new Map(doctor.slots.map((slot) => [parseWallClock(slot.startsAt).minutes, slot])),
  }));
  const rows = [...new Set(bySlot.flatMap(({ slots }) => [...slots.keys()]))].sort((a, b) => a - b);

  function renderCell(doctor: CalendarDoctor, slot: CalendarSlot | undefined, minutes: number) {
    if (!slot) return null;
    const time = formatMinutes(minutes, meridiem);
    if (slot.state === 'BOOKED' && slot.booking) {
      const { booking } = slot;
      return (
        <button
          type="button"
          data-source={booking.source}
          data-needs-reschedule={booking.needsReschedule ? 'true' : undefined}
          onClick={() => {
            onOpen(booking.id);
          }}
          className={cn(
            'focus-visible:ring-ring flex size-full flex-col items-start rounded-md px-2 py-1 text-start focus-visible:ring-2 focus-visible:outline-none',
            SOURCE_CLASSES[booking.source],
          )}
        >
          <span className="flex w-full items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
              {booking.patient.fullName}
            </span>
            {booking.needsReschedule ? (
              <TriangleAlert
                data-testid="needs-reschedule-icon"
                className="text-warning size-4 shrink-0"
                aria-label={t('cell.needsReschedule')}
                role="img"
              />
            ) : null}
          </span>
          <span className="text-xs">{t(`source.${booking.source}`)}</span>
          <span className="sr-only">
            {t('cell.bookedContext', { doctor: doctorName(doctor), time })}
          </span>
        </button>
      );
    }
    if (slot.state === 'TIME_OFF') {
      return (
        <div
          data-state="time-off"
          className="bg-muted text-muted-foreground flex size-full flex-col rounded-md px-2 py-1"
        >
          <span className="text-sm font-medium">{t('cell.timeOff')}</span>
          {slot.timeOffReason ? (
            <span className="truncate text-xs">{slot.timeOffReason}</span>
          ) : null}
        </div>
      );
    }
    if (slot.past) return null;
    return (
      <button
        type="button"
        data-state="free"
        aria-label={t('cell.addLabel', { doctor: doctorName(doctor), time })}
        onClick={() => {
          onAdd(doctor, slot);
        }}
        className="border-border text-primary hover:bg-muted focus-visible:ring-ring flex size-full items-center justify-center gap-1 rounded-md border border-dashed text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
      >
        <Plus className="size-3" aria-hidden="true" />
        {t('cell.add')}
      </button>
    );
  }

  return (
    <Table label={t('grid.label')} className="min-w-max">
      <thead>
        <tr>
          <TableHeaderCell className="w-24">{t('grid.time')}</TableHeaderCell>
          {day.doctors.map((doctor) => (
            <TableHeaderCell key={doctor.id}>
              <span className="block font-semibold">{doctorName(doctor)}</span>
              <span className="text-muted-foreground block text-xs font-normal">
                {locale === 'ar' ? doctor.specialty.nameAr : doctor.specialty.nameEn}
              </span>
            </TableHeaderCell>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((minutes) => (
          <tr key={minutes}>
            <th
              scope="row"
              className="text-muted-foreground h-14 border-b p-2 text-start align-top text-xs font-semibold whitespace-nowrap"
            >
              <bdi>{formatMinutes(minutes, meridiem)}</bdi>
            </th>
            {bySlot.map(({ doctor, slots }) => (
              <td key={doctor.id} className={CELL}>
                {renderCell(doctor, slots.get(minutes), minutes)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
