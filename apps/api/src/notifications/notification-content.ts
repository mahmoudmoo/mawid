import { type NotificationPayload, type NotificationType } from '@mawid/shared';

import { toIsoWithOffset } from '../common/time/zoned-time';

/** The booking a clinic-side change happened to. */
export interface ChangedBooking {
  id: string;
  code: string;
  patientId: string;
  startsAt: Date;
  doctor: { nameEn: string; nameAr: string };
}

/** A notification ready to insert (the row id and timestamps are the database's). */
export interface NotificationDraft {
  userId: string;
  type: NotificationType;
  payload: NotificationPayload;
}

type Line = (doctor: string, time: string) => string;

function when(startsAt: Date, timeZone: string, locale: 'en-GB' | 'ar-EG'): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(startsAt);
}

function draft(
  type: NotificationType,
  booking: ChangedBooking,
  timeZone: string,
  title: { en: string; ar: string },
  body: { en: Line; ar: Line },
): NotificationDraft {
  return {
    userId: booking.patientId,
    type,
    payload: {
      bookingId: booking.id,
      bookingCode: booking.code,
      startsAt: toIsoWithOffset(booking.startsAt, timeZone),
      timeZone,
      doctorNameEn: booking.doctor.nameEn,
      doctorNameAr: booking.doctor.nameAr,
      title,
      body: {
        en: body.en(booking.doctor.nameEn, when(booking.startsAt, timeZone, 'en-GB')),
        ar: body.ar(booking.doctor.nameAr, when(booking.startsAt, timeZone, 'ar-EG')),
      },
    },
  };
}

/**
 * The doctor blocked time over a CONFIRMED visit. The visit stays booked (it is not cancelled for
 * the patient); they are asked to pick a new time.
 */
export function needsRescheduleNotification(
  booking: ChangedBooking,
  timeZone: string,
): NotificationDraft {
  return draft(
    'BOOKING_NEEDS_RESCHEDULE',
    booking,
    timeZone,
    { en: 'Your visit needs a new time', ar: 'موعدك محتاج وقت جديد' },
    {
      en: (doctor, time) =>
        `${doctor} is unavailable at your visit on ${time}. Tap to choose a new time.`,
      ar: (doctor, time) => `${doctor} مش متاح في موعدك يوم ${time}. اضغط لاختيار وقت جديد.`,
    },
  );
}

/** The clinic cancelled the patient's visit. */
export function cancelledByClinicNotification(
  booking: ChangedBooking,
  timeZone: string,
): NotificationDraft {
  return draft(
    'BOOKING_CANCELLED_BY_CLINIC',
    booking,
    timeZone,
    { en: 'The clinic cancelled your visit', ar: 'العيادة لغت موعدك' },
    {
      en: (doctor, time) =>
        `Your visit with ${doctor} on ${time} was cancelled by the clinic. You can book a new time.`,
      ar: (doctor, time) => `موعدك مع ${doctor} يوم ${time} اتلغى من العيادة. تقدر تحجز وقت جديد.`,
    },
  );
}
