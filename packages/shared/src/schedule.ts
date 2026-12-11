import { z } from 'zod';

/** Working hours are entered in 15-minute steps. */
export const HOURS_GRANULARITY_MINUTES = 15;
/** Time off may start at most this many days from now. */
export const TIME_OFF_MAX_DAYS_AHEAD = 60;
export const TIME_OFF_REASON_MAX_LENGTH = 200;
/** A weekly schedule never needs more ranges than this (7 days × a few shifts). */
export const HOURS_MAX_RANGES = 28;

const MINUTES_PER_DAY = 24 * 60;

const HM_PATTERN = /^(\d{2}):(\d{2})$/;

/** `"16:30"` → 990. Returns `null` for anything that is not `HH:MM` (`24:00` is allowed). */
export function hmToMinutes(value: string): number | null {
  const match = HM_PATTERN.exec(value);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return Number(match[2]) < 60 && minutes <= MINUTES_PER_DAY ? minutes : null;
}

/** 990 → `"16:30"`. */
export function minutesToHm(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

const HmSchema = z
  .string()
  .refine((value) => hmToMinutes(value) !== null, { error: 'timeInvalid' });

/** One working range on one weekday (0 = Sunday … 6 = Saturday), clinic-local wall clock. */
export const WorkingRangeSchema = z
  .object({
    weekday: z
      .number({ error: 'weekdayInvalid' })
      .int({ error: 'weekdayInvalid' })
      .min(0, { error: 'weekdayInvalid' })
      .max(6, { error: 'weekdayInvalid' }),
    start: HmSchema,
    end: HmSchema,
  })
  .superRefine((range, ctx) => {
    const start = hmToMinutes(range.start);
    const end = hmToMinutes(range.end);
    if (start === null || end === null) return; // already reported by HmSchema
    if (start % HOURS_GRANULARITY_MINUTES !== 0) {
      ctx.addIssue({ code: 'custom', path: ['start'], message: 'timeGranularity' });
    }
    if (end % HOURS_GRANULARITY_MINUTES !== 0) {
      ctx.addIssue({ code: 'custom', path: ['end'], message: 'timeGranularity' });
    }
    if (end <= start) {
      ctx.addIssue({ code: 'custom', path: ['end'], message: 'endBeforeStart' });
    }
  });
export type WorkingRange = z.infer<typeof WorkingRangeSchema>;

/**
 * Body of `PUT /admin/doctors/:id/hours`: the whole week, replacing what is stored. Ranges of
 * one weekday must not overlap (touching ends are fine: 09:00–12:00 then 12:00–15:00).
 */
export const ReplaceHoursSchema = z
  .array(WorkingRangeSchema)
  .max(HOURS_MAX_RANGES, { error: 'tooManyRanges' })
  .superRefine((ranges, ctx) => {
    const byDay = new Map<number, { start: number; end: number; index: number }[]>();
    ranges.forEach((range, index) => {
      const start = hmToMinutes(range.start);
      const end = hmToMinutes(range.end);
      if (start === null || end === null || end <= start) return;
      byDay.set(range.weekday, [...(byDay.get(range.weekday) ?? []), { start, end, index }]);
    });
    for (const list of byDay.values()) {
      const sorted = [...list].sort((a, b) => a.start - b.start);
      sorted.forEach((current, position) => {
        const previous = sorted[position - 1];
        if (previous && current.start < previous.end) {
          ctx.addIssue({ code: 'custom', path: [current.index], message: 'rangesOverlap' });
        }
      });
    }
  });
export type ReplaceHoursInput = z.infer<typeof ReplaceHoursSchema>;

/** Sorted by weekday, then start: the order the schedule reads in. */
export const WorkingHoursSchema = z.array(
  z.object({ weekday: z.number().int(), start: z.string(), end: z.string() }),
);
export type WorkingHours = z.infer<typeof WorkingHoursSchema>;

/** ISO 8601 with an explicit offset, e.g. `2026-12-12T16:00:00+02:00` (or `Z`). */
export const InstantSchema = z.iso.datetime({ offset: true, error: 'instantInvalid' });

/** Body of `POST /admin/doctors/:id/time-off` and `POST /doctor/time-off`. */
export const CreateTimeOffSchema = z
  .object({
    startsAt: InstantSchema,
    endsAt: InstantSchema,
    reason: z
      .string()
      .trim()
      .max(TIME_OFF_REASON_MAX_LENGTH, { error: 'reasonTooLong' })
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (Date.parse(value.endsAt) <= Date.parse(value.startsAt)) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'endBeforeStart' });
    }
  });
export type CreateTimeOffInput = z.infer<typeof CreateTimeOffSchema>;

/**
 * A blocked period. `startsAt`/`endsAt` are written in the clinic's own offset
 * (`2026-12-12T16:00:00+02:00`), so every client shows the same wall-clock time without needing
 * a time-zone database.
 */
export const TimeOffSchema = z.object({
  id: z.string().min(1),
  startsAt: z.string(),
  endsAt: z.string(),
  reason: z.string().nullable(),
});
export type TimeOff = z.infer<typeof TimeOffSchema>;
export const TimeOffListSchema = z.array(TimeOffSchema);

/** A confirmed booking that falls inside a new time-off period and now needs rescheduling. */
export const AffectedBookingSchema = z.object({
  id: z.string().min(1),
  code: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
});
export type AffectedBooking = z.infer<typeof AffectedBookingSchema>;

/** Answer of `POST …/time-off`: the new block plus the visits it collides with. */
export const CreatedTimeOffSchema = TimeOffSchema.extend({
  affectedBookings: z.array(AffectedBookingSchema),
});
export type CreatedTimeOff = z.infer<typeof CreatedTimeOffSchema>;

/** One calendar day a client may block, with the clinic's UTC offset on that day. */
export const TimeOffDaySchema = z.object({
  /** Clinic-local date, `YYYY-MM-DD`. */
  date: z.string(),
  /** 0 = Sunday … 6 = Saturday. */
  weekday: z.number().int(),
  /** Clinic UTC offset on that day (`+02:00` winter, `+03:00` under DST). */
  offset: z.string(),
  /** Whether the doctor works that weekday (closed days cannot be blocked from the app). */
  open: z.boolean(),
});
export type TimeOffDay = z.infer<typeof TimeOffDaySchema>;

/**
 * `GET …/time-off/days`: the next days with their offsets. Clients build `startsAt`/`endsAt`
 * as `${date}T${HH:MM}:00${offset}`, so DST is handled by the server, never re-implemented.
 */
export const TimeOffDaysSchema = z.object({
  timeZone: z.string(),
  days: z.array(TimeOffDaySchema),
});
export type TimeOffDays = z.infer<typeof TimeOffDaysSchema>;
