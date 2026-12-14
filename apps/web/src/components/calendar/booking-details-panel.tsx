'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DrawerContent } from '@/components/ui/drawer';
import { calendarErrorKey } from '@/lib/calendar/errors';
import { formatDate, formatMinutes, parseWallClock } from '@/lib/schedule/format';
import type { StaffBooking } from '@mawid/shared';

export interface BookingDetailsPanelProps {
  booking: StaffBooking;
  pending: boolean;
  error: unknown;
  onCancel: () => void;
}

/** Side panel of one booked cell: who, when, where it came from, and Cancel behind a confirm. */
export function BookingDetailsPanel({
  booking,
  pending,
  error,
  onCancel,
}: BookingDetailsPanelProps) {
  const t = useTranslations('calendar');
  const ts = useTranslations('schedule');
  const locale = useLocale();
  const [confirming, setConfirming] = useState(false);
  const wall = parseWallClock(booking.startsAt);
  const doctorName = locale === 'ar' ? booking.doctor.nameAr : booking.doctor.nameEn;
  const rows: [string, React.ReactNode][] = [
    [t('details.patient'), booking.patient.fullName],
    [
      t('details.phone'),
      booking.patient.phone ? <bdi dir="ltr">{booking.patient.phone}</bdi> : t('details.noPhone'),
    ],
    [t('details.doctor'), doctorName],
    [t('details.date'), formatDate(wall.date, locale)],
    [t('details.time'), formatMinutes(wall.minutes, { am: ts('am'), pm: ts('pm') })],
    [t('details.source'), t(`source.${booking.source}`)],
    [t('details.code'), <bdi key="code">{booking.code}</bdi>],
  ];

  return (
    <DrawerContent title={t('details.title')} description={t('details.description')}>
      <dl className="flex flex-col gap-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t('details.status')}</dt>
          <dd>
            <Badge status={booking.status === 'CONFIRMED' ? 'success' : 'neutral'}>
              {t(`status.${booking.status}`)}
            </Badge>
          </dd>
        </div>
      </dl>
      {booking.needsReschedule && booking.status === 'CONFIRMED' ? (
        <p role="status" className="bg-warning-soft text-warning mt-4 rounded-md p-3 text-sm">
          {t('details.needsReschedule')}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger mt-4 text-sm">
          {t(`errors.${calendarErrorKey(error)}`)}
        </p>
      ) : null}
      {booking.status === 'CONFIRMED' ? (
        <Button
          variant="danger"
          className="mt-6 w-full"
          onClick={() => {
            setConfirming(true);
          }}
        >
          {t('details.cancel')}
        </Button>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('cancelDialog.title')}
        description={t('cancelDialog.body', { patient: booking.patient.fullName })}
        confirmLabel={t('cancelDialog.confirm')}
        cancelLabel={t('cancelDialog.keep')}
        destructive
        loading={pending}
        onConfirm={() => {
          onCancel();
          setConfirming(false);
        }}
      />
    </DrawerContent>
  );
}
