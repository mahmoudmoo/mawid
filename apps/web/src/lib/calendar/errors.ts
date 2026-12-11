import { ApiRequestError } from '@/lib/api/client';

const KNOWN = [
  'SLOT_TAKEN',
  'BOOKING_TOO_SOON',
  'OUTSIDE_WORKING_HOURS',
  'NOT_FOUND',
  'VALIDATION_ERROR',
  'BOOKING_NOT_ACTIVE',
] as const;
export type CalendarErrorKey = (typeof KNOWN)[number] | 'generic';

/** Maps a failed request to the key of a localized message (`calendar.errors.*`). */
export function calendarErrorKey(error: unknown): CalendarErrorKey {
  const code = error instanceof ApiRequestError ? error.code : '';
  return KNOWN.find((known) => known === code) ?? 'generic';
}
