import { z } from 'zod';

import { BookingSourceSchema, BookingStatusSchema } from './bookings';

/** Valid ISO week label: `2026-W50` (week 53 only exists in some years). */
export function isIsoWeek(value: string): boolean {
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, week] = [Number(match[1]), Number(match[2])];
  if (week < 1 || week > 53) return false;
  // 28 December always falls in the last ISO week of its year.
  const lastWeek = isoWeekOf(year, 12, 28).week;
  return week <= lastWeek;
}

/** ISO 8601 week of a calendar date (weeks start on Monday; week 1 holds the first Thursday). */
export function isoWeekOf(
  year: number,
  month: number,
  day: number,
): { year: number; week: number } {
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNumber = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNumber); // the Thursday of this week
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return { year: date.getUTCFullYear(), week };
}

/** `2026-W50` for a calendar date. */
export function formatIsoWeek(year: number, month: number, day: number): string {
  const { year: weekYear, week } = isoWeekOf(year, month, day);
  return `${String(weekYear).padStart(4, '0')}-W${String(week).padStart(2, '0')}`;
}

/** The Monday of an ISO week as a calendar date. */
export function isoWeekStart(label: string): { year: number; month: number; day: number } {
  const [year, week] = [Number(label.slice(0, 4)), Number(label.slice(6, 8))];
  // 4 January is always in week 1.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = Date.UTC(year, 0, 4 - ((jan4.getUTCDay() || 7) - 1) + (week - 1) * 7);
  const d = new Date(monday);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export const IsoWeekSchema = z.string().refine(isIsoWeek, { error: 'weekInvalid' });

/** Query of `GET /admin/stats/overview`: an ISO week, the current clinic week by default. */
export const OverviewQuerySchema = z.object({ week: IsoWeekSchema.optional() });
export type OverviewQuery = z.infer<typeof OverviewQuerySchema>;

/** What patients asked the assistant about, derived from the tools it ran. */
export const AssistantTopicSchema = z.enum(['book', 'prices', 'reschedule', 'other']);
export type AssistantTopic = z.infer<typeof AssistantTopicSchema>;

const DoctorNamesSchema = z.object({
  id: z.string().min(1),
  nameEn: z.string(),
  nameAr: z.string(),
});

export const OverviewSchema = z.object({
  /** The ISO week the numbers are for, and its Monday and Sunday in the clinic's time zone. */
  week: z.string(),
  weekStart: z.string(),
  weekEnd: z.string(),
  /** The clinic-local date "today" refers to, and the clinic's zone. */
  today: z.string(),
  timeZone: z.string(),
  /** Non-cancelled bookings in the week, and the previous week's for the comparison. */
  bookings: z.object({
    total: z.number().int(),
    previous: z.number().int(),
    /** Whole percent vs the previous week; null when the previous week had none. */
    changePct: z.number().nullable(),
  }),
  assistant: z.object({
    count: z.number().int(),
    /** Whole percent of the week's bookings made by the assistant; null with no bookings. */
    sharePct: z.number().nullable(),
  }),
  noShow: z.object({
    /** No-shows over visits with an outcome (attended, completed or no-show), one decimal. */
    ratePct: z.number().nullable(),
    previousRatePct: z.number().nullable(),
  }),
  topDoctor: DoctorNamesSchema.extend({ bookings: z.number().int() }).nullable(),
  /** Always seven entries, Monday first. */
  perDay: z.array(z.object({ date: z.string(), count: z.number().int() })).length(7),
  todayBookings: z.array(
    z.object({
      id: z.string().min(1),
      /** ISO 8601 in the clinic's offset. */
      startsAt: z.string(),
      patientName: z.string(),
      doctor: DoctorNamesSchema,
      source: BookingSourceSchema,
      status: BookingStatusSchema,
    }),
  ),
  topics: z.array(
    z.object({
      topic: AssistantTopicSchema,
      conversations: z.number().int(),
      sharePct: z.number(),
    }),
  ),
  /** Conversations started in the week (the topics' denominator). */
  conversations: z.number().int(),
});
export type Overview = z.infer<typeof OverviewSchema>;

/** Answer of `GET /doctor/stats/week`: the signed-in doctor's current clinic week. */
export const DoctorWeekStatsSchema = z.object({
  week: z.string(),
  bookings: z.number().int(),
  viaAssistant: z.number().int(),
  noShowPct: z.number().nullable(),
});
export type DoctorWeekStats = z.infer<typeof DoctorWeekStatsSchema>;
