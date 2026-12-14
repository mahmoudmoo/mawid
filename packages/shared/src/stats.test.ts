import { describe, expect, it } from 'vitest';

import {
  DoctorWeekStatsSchema,
  OverviewQuerySchema,
  OverviewSchema,
  formatIsoWeek,
  isIsoWeek,
  isoWeekOf,
  isoWeekStart,
} from './stats';

describe('ISO weeks', () => {
  it('numbers weeks across a year boundary', () => {
    expect(formatIsoWeek(2026, 12, 9)).toBe('2026-W50');
    expect(formatIsoWeek(2026, 1, 1)).toBe('2026-W01');
    expect(formatIsoWeek(2027, 1, 1)).toBe('2026-W53');
    expect(formatIsoWeek(2024, 12, 30)).toBe('2025-W01');
    expect(isoWeekOf(2026, 12, 28)).toEqual({ year: 2026, week: 53 });
  });

  it('finds the Monday of a week', () => {
    expect(isoWeekStart('2026-W50')).toEqual({ year: 2026, month: 12, day: 7 });
    expect(isoWeekStart('2026-W01')).toEqual({ year: 2025, month: 12, day: 29 });
    expect(isoWeekStart('2026-W53')).toEqual({ year: 2026, month: 12, day: 28 });
  });

  it('validates labels', () => {
    expect(isIsoWeek('2026-W50')).toBe(true);
    expect(isIsoWeek('2026-W53')).toBe(true);
    expect(isIsoWeek('2025-W53')).toBe(false);
    expect(isIsoWeek('2026-W00')).toBe(false);
    expect(isIsoWeek('2026-W54')).toBe(false);
    expect(isIsoWeek('2026-50')).toBe(false);
  });
});

describe('stats schemas', () => {
  it('accepts no week or a valid one only', () => {
    expect(OverviewQuerySchema.safeParse({}).success).toBe(true);
    expect(OverviewQuerySchema.safeParse({ week: '2026-W50' }).success).toBe(true);
    expect(OverviewQuerySchema.safeParse({ week: 'next' }).success).toBe(false);
  });

  it('requires seven bars', () => {
    const base = {
      week: '2026-W50',
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      today: '2026-12-09',
      timeZone: 'Africa/Cairo',
      bookings: { total: 0, previous: 0, changePct: null },
      assistant: { count: 0, sharePct: null },
      noShow: { ratePct: null, previousRatePct: null },
      topDoctor: null,
      perDay: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 7}`, count: 0 })),
      todayBookings: [],
      topics: [],
      conversations: 0,
    };
    expect(OverviewSchema.safeParse(base).success).toBe(true);
    expect(OverviewSchema.safeParse({ ...base, perDay: base.perDay.slice(1) }).success).toBe(false);
  });

  it('parses the doctor card', () => {
    expect(
      DoctorWeekStatsSchema.parse({
        week: '2026-W50',
        bookings: 3,
        viaAssistant: 1,
        noShowPct: null,
      }),
    ).toMatchObject({ bookings: 3 });
  });
});
