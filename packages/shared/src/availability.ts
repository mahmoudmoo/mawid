import { z } from 'zod';

import { SpecialtySchema } from './doctors';
import { hmToMinutes } from './schedule';

/** Longest window one availability request may cover. */
export const AVAILABILITY_MAX_DAYS = 30;
/** Days returned by `GET /doctors/:id/availability` when `days` is omitted. */
export const AVAILABILITY_DEFAULT_DAYS = 7;
/** A slot must start at least this long after "now" to be offered (time to get to the clinic). */
export const BOOKING_LEAD_MINUTES = 30;
export const AVAILABILITY_SEARCH_DEFAULT_LIMIT = 5;
export const AVAILABILITY_SEARCH_MAX_LIMIT = 20;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` that is a real calendar date (no 2026-02-30). */
export function isLocalDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** A clinic-local calendar date, `YYYY-MM-DD`. */
export const LocalDateSchema = z.string().refine(isLocalDate, { error: 'dateInvalid' });

/** Query values arrive as strings; whole numbers only (`7`, not `7.5` or `1e1`). */
const intParam = (min: number, max: number, error: string) =>
  z
    .string()
    .regex(/^\d{1,3}$/, { error })
    .transform(Number)
    .pipe(z.number().int().min(min, { error }).max(max, { error }));

const DaysParam = intParam(1, AVAILABILITY_MAX_DAYS, 'daysInvalid');

const HmParam = z.string().refine((value) => hmToMinutes(value) !== null, { error: 'timeInvalid' });

/**
 * Query of `GET /doctors/:id/availability`. `from` defaults to today in the clinic's time zone,
 * `days` to 7 (at most 30, so one request cannot ask the server to expand years of slots).
 */
export const AvailabilityQuerySchema = z.object({
  from: LocalDateSchema.optional(),
  days: DaysParam.optional(),
});
export type AvailabilityQuery = z.infer<typeof AvailabilityQuerySchema>;

/** One visit-length slot. Times are ISO 8601 in the clinic's offset (`…T16:00:00+02:00`). */
export const AvailabilitySlotSchema = z.object({
  startsAt: z.string(),
  endsAt: z.string(),
  /** `false` when a confirmed booking already holds it; clients show it crossed out. */
  available: z.boolean(),
});
export type AvailabilitySlot = z.infer<typeof AvailabilitySlotSchema>;

export const AvailabilityDaySchema = z.object({
  /** Clinic-local date, `YYYY-MM-DD`. */
  date: z.string(),
  /** The doctor has no working hours that weekday. */
  closed: z.boolean(),
  /**
   * Bookable and taken slots, in time order. Slots inside time off or starting before
   * now + 30 minutes are left out, so an open day can still have none.
   */
  slots: z.array(AvailabilitySlotSchema),
});
export type AvailabilityDay = z.infer<typeof AvailabilityDaySchema>;

/** Answer of `GET /doctors/:id/availability`. */
export const DoctorAvailabilitySchema = z.object({
  doctorId: z.string().min(1),
  timeZone: z.string(),
  visitMinutes: z.number().int(),
  days: z.array(AvailabilityDaySchema),
});
export type DoctorAvailability = z.infer<typeof DoctorAvailabilitySchema>;

/**
 * Query of `GET /availability/search`: the earliest free slots across doctors. `date` defaults to
 * today (clinic time) and the search covers `days` days from it (default 1). `after`/`before` are
 * clinic-local `HH:MM` bounds on the slot's start: `after` inclusive, `before` exclusive.
 */
export const AvailabilitySearchQuerySchema = z
  .object({
    specialty: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,31}$/, { error: 'specialtyInvalid' })
      .optional(),
    date: LocalDateSchema.optional(),
    days: DaysParam.optional(),
    after: HmParam.optional(),
    before: HmParam.optional(),
    limit: intParam(1, AVAILABILITY_SEARCH_MAX_LIMIT, 'limitInvalid').optional(),
  })
  .superRefine((query, ctx) => {
    if (query.after === undefined || query.before === undefined) return;
    const after = hmToMinutes(query.after);
    const before = hmToMinutes(query.before);
    if (after !== null && before !== null && before <= after) {
      ctx.addIssue({ code: 'custom', path: ['before'], message: 'endBeforeStart' });
    }
  });
export type AvailabilitySearchQuery = z.infer<typeof AvailabilitySearchQuerySchema>;

/** One free slot of one doctor. */
export const FreeSlotSchema = z.object({
  doctor: z.object({
    id: z.string().min(1),
    nameEn: z.string(),
    nameAr: z.string(),
    specialty: SpecialtySchema,
    feeEgp: z.number().int(),
  }),
  startsAt: z.string(),
  endsAt: z.string(),
});
export type FreeSlot = z.infer<typeof FreeSlotSchema>;

/** Answer of `GET /availability/search`: earliest first. */
export const AvailabilitySearchResultSchema = z.object({ slots: z.array(FreeSlotSchema) });
export type AvailabilitySearchResult = z.infer<typeof AvailabilitySearchResultSchema>;
