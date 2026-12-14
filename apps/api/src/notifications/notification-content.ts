import { type NotificationPayload, type NotificationType } from '@mawid/shared';

import { shortTimeLabel } from '../common/time/time-label';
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

interface Template {
  title: { en: string; ar: string };
  body: { en: Line; ar: Line };
}

// The doctor blocked time over a CONFIRMED visit. The visit stays booked (it is not cancelled for
// the patient); they are asked to pick a new time.
const NEEDS_RESCHEDULE: Template = {
  title: { en: 'Your visit needs a new time', ar: 'موعدك محتاج وقت جديد' },
  body: {
    en: (doctor, time) =>
      `${doctor} is unavailable at your visit on ${time}. Tap to choose a new time.`,
    ar: (doctor, time) => `${doctor} مش متاح في موعدك يوم ${time}. اضغط لاختيار وقت جديد.`,
  },
};

// The clinic cancelled the patient's visit.
const CANCELLED_BY_CLINIC: Template = {
  title: { en: 'The clinic cancelled your visit', ar: 'العيادة لغت موعدك' },
  body: {
    en: (doctor, time) =>
      `Your visit with ${doctor} on ${time} was cancelled by the clinic. You can book a new time.`,
    ar: (doctor, time) => `موعدك مع ${doctor} يوم ${time} اتلغى من العيادة. تقدر تحجز وقت جديد.`,
  },
};

const templateFor = (type: NotificationType): Template =>
  type === 'BOOKING_CANCELLED_BY_CLINIC' ? CANCELLED_BY_CLINIC : NEEDS_RESCHEDULE;

/** The facts a notification's words are made from (a subset of the stored payload). */
export type NotificationFacts = Pick<
  NotificationPayload,
  'startsAt' | 'timeZone' | 'doctorNameEn' | 'doctorNameAr'
>;

/**
 * Title and body in both languages, with the visit time written by the shared `shortTimeLabel` (clinic
 * zone, Latin digits, weekday + day + month) so it reads like My bookings and the assistant.
 *
 * Why this is a function of the payload and not text stored once (issue MAW-39): the words are
 * re-made whenever notifications are read, so rows written before a wording or date-format fix
 * show the corrected text too.
 */
export function notificationText(
  type: NotificationType,
  facts: NotificationFacts,
): Pick<NotificationPayload, 'title' | 'body'> {
  const template = templateFor(type);
  const en = shortTimeLabel(facts.startsAt, 'en', facts.timeZone);
  const ar = shortTimeLabel(facts.startsAt, 'ar', facts.timeZone);
  return {
    title: template.title,
    body: {
      en: template.body.en(facts.doctorNameEn, en),
      ar: template.body.ar(facts.doctorNameAr, ar),
    },
  };
}

function draft(
  type: NotificationType,
  booking: ChangedBooking,
  timeZone: string,
): NotificationDraft {
  const facts: NotificationFacts = {
    startsAt: toIsoWithOffset(booking.startsAt, timeZone),
    timeZone,
    doctorNameEn: booking.doctor.nameEn,
    doctorNameAr: booking.doctor.nameAr,
  };
  return {
    userId: booking.patientId,
    type,
    payload: {
      bookingId: booking.id,
      bookingCode: booking.code,
      ...facts,
      ...notificationText(type, facts),
    },
  };
}

/** The doctor blocked time over a CONFIRMED visit; the patient is asked to pick a new time. */
export function needsRescheduleNotification(
  booking: ChangedBooking,
  timeZone: string,
): NotificationDraft {
  return draft('BOOKING_NEEDS_RESCHEDULE', booking, timeZone);
}

/** The clinic cancelled the patient's visit. */
export function cancelledByClinicNotification(
  booking: ChangedBooking,
  timeZone: string,
): NotificationDraft {
  return draft('BOOKING_CANCELLED_BY_CLINIC', booking, timeZone);
}
