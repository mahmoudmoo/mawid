import { useLocale, useTranslations } from 'next-intl';

import { Badge, type BadgeStatus } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import { clockLabel } from '@/lib/overview/format';
import type { BookingSource, BookingStatus, Overview } from '@mawid/shared';

const SOURCE_BADGE: Record<BookingSource, BadgeStatus> = {
  APP: 'success',
  AGENT: 'info',
  PHONE: 'warning',
};

/** Danger for a missed visit; everything else is plain text, like in the design. */
const STATUS_CLASS: Partial<Record<BookingStatus, string>> = {
  NO_SHOW: 'text-danger font-medium',
};

/** The day's bookings in clinic time, earliest first (the API already orders and scopes them). */
export function TodayTable({ bookings }: { bookings: Overview['todayBookings'] }) {
  const t = useTranslations('overview');
  const locale = useLocale();
  return (
    <Card>
      <CardTitle>{t('today.title')}</CardTitle>
      {bookings.length === 0 ? (
        <EmptyState title={t('today.emptyTitle')} description={t('today.emptyBody')} />
      ) : (
        <Table label={t('today.tableLabel')}>
          <thead>
            <tr>
              <TableHeaderCell>{t('today.time')}</TableHeaderCell>
              <TableHeaderCell>{t('today.patient')}</TableHeaderCell>
              <TableHeaderCell>{t('today.doctor')}</TableHeaderCell>
              <TableHeaderCell>{t('today.via')}</TableHeaderCell>
              <TableHeaderCell>{t('today.status')}</TableHeaderCell>
            </tr>
          </thead>
          <tbody>
            {bookings.map((booking) => (
              <tr key={booking.id}>
                <TableCell className="font-semibold whitespace-nowrap">
                  {clockLabel(booking.startsAt, locale)}
                </TableCell>
                <TableCell>{booking.patientName}</TableCell>
                <TableCell>
                  {locale === 'ar' ? booking.doctor.nameAr : booking.doctor.nameEn}
                </TableCell>
                <TableCell>
                  <Badge status={SOURCE_BADGE[booking.source]}>
                    {t(`source.${booking.source}`)}
                  </Badge>
                </TableCell>
                <TableCell className={STATUS_CLASS[booking.status]}>
                  {t(`status.${booking.status}`)}
                </TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
