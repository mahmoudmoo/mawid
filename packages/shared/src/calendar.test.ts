import { describe, expect, it } from 'vitest';

import { CalendarDaySchema, CalendarQuerySchema } from './calendar';

describe('CalendarQuerySchema', () => {
  it('accepts no date (today) or a real date, and rejects an impossible one', () => {
    expect(CalendarQuerySchema.safeParse({}).success).toBe(true);
    expect(CalendarQuerySchema.safeParse({ date: '2026-12-13' }).success).toBe(true);
    expect(CalendarQuerySchema.safeParse({ date: '2026-02-30' }).success).toBe(false);
  });
});

describe('CalendarDaySchema', () => {
  it('parses a day with one free and one time-off cell', () => {
    const slot = {
      startsAt: '2026-12-13T16:00:00+02:00',
      endsAt: '2026-12-13T16:30:00+02:00',
      past: false,
      booking: null,
      timeOffReason: null,
    };
    const day = {
      date: '2026-12-13',
      timeZone: 'Africa/Cairo',
      doctors: [
        {
          id: 'd1',
          nameEn: 'Dr. A',
          nameAr: 'د. أ',
          specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
          visitMinutes: 30,
          slots: [
            { ...slot, state: 'FREE' },
            { ...slot, state: 'TIME_OFF', timeOffReason: 'Conference' },
          ],
        },
      ],
    };
    expect(CalendarDaySchema.safeParse(day).success).toBe(true);
    expect(
      CalendarDaySchema.safeParse({
        ...day,
        doctors: [{ ...day.doctors[0], slots: [{ ...slot, state: 'NOPE' }] }],
      }).success,
    ).toBe(false);
  });
});
