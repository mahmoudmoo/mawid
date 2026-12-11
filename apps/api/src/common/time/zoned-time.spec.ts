import {
  addDays,
  formatLocalDate,
  formatOffset,
  toIsoWithOffset,
  toZonedParts,
  utcOffsetMs,
  zonedTimeToUtc,
} from './zoned-time';

const CAIRO = 'Africa/Cairo';
const HOUR_MS = 3_600_000;

describe('utcOffsetMs', () => {
  it('is +2 h in the Cairo winter and +3 h under Egyptian DST', () => {
    expect(utcOffsetMs(new Date('2026-12-09T12:00:00Z'), CAIRO)).toBe(2 * HOUR_MS);
    expect(utcOffsetMs(new Date('2026-07-01T12:00:00Z'), CAIRO)).toBe(3 * HOUR_MS);
  });

  it('is zero for UTC', () => {
    expect(utcOffsetMs(new Date('2026-07-01T12:34:56.789Z'), 'UTC')).toBe(0);
  });
});

describe('zonedTimeToUtc', () => {
  it('converts 16:00 Cairo in winter to 14:00Z', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 10 }, 16 * 60, CAIRO).toISOString()).toBe(
      '2026-12-10T14:00:00.000Z',
    );
  });

  it('converts 16:00 Cairo in summer (DST) to 13:00Z', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 7, day: 2 }, 16 * 60, CAIRO).toISOString()).toBe(
      '2026-07-02T13:00:00.000Z',
    );
  });

  it('handles local midnight, which is the previous UTC day', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 10 }, 0, CAIRO).toISOString()).toBe(
      '2026-12-09T22:00:00.000Z',
    );
  });

  it('round-trips through toZonedParts on both sides of the October DST change', () => {
    for (const day of [29, 30, 31]) {
      const instant = zonedTimeToUtc({ year: 2026, month: 10, day }, 18 * 60 + 30, CAIRO);
      expect(toZonedParts(instant, CAIRO)).toMatchObject({
        year: 2026,
        month: 10,
        day,
        minuteOfDay: 18 * 60 + 30,
      });
    }
  });
});

describe('toZonedParts', () => {
  it('returns the clinic-local date, weekday and minute', () => {
    // 2026-12-10T22:30Z is already Friday 00:30 in Cairo.
    expect(toZonedParts(new Date('2026-12-10T22:30:00Z'), CAIRO)).toEqual({
      year: 2026,
      month: 12,
      day: 11,
      weekday: 5,
      minuteOfDay: 30,
    });
  });
});

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays({ year: 2026, month: 12, day: 30 }, 3)).toEqual({
      year: 2027,
      month: 1,
      day: 2,
    });
    expect(addDays({ year: 2026, month: 3, day: 1 }, -1)).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
  });
});

describe('formatOffset', () => {
  it('formats whole and half-hour offsets with a sign', () => {
    expect(formatOffset(2 * HOUR_MS)).toBe('+02:00');
    expect(formatOffset(3 * HOUR_MS)).toBe('+03:00');
    expect(formatOffset(-5.5 * HOUR_MS)).toBe('-05:30');
    expect(formatOffset(0)).toBe('+00:00');
  });
});

describe('toIsoWithOffset', () => {
  it('writes the Cairo wall clock with +02:00 in winter and +03:00 under DST', () => {
    expect(toIsoWithOffset(new Date('2026-12-12T14:00:00Z'), CAIRO)).toBe(
      '2026-12-12T16:00:00+02:00',
    );
    expect(toIsoWithOffset(new Date('2026-07-02T13:00:00Z'), CAIRO)).toBe(
      '2026-07-02T16:00:00+03:00',
    );
  });

  it('is correct around the spring-forward transition (Fri 24 Apr 2026, 00:00 -> 01:00)', () => {
    expect(toIsoWithOffset(new Date('2026-04-23T21:59:00Z'), CAIRO)).toBe(
      '2026-04-23T23:59:00+02:00',
    );
    expect(toIsoWithOffset(new Date('2026-04-23T22:00:00Z'), CAIRO)).toBe(
      '2026-04-24T01:00:00+03:00',
    );
  });

  it('round-trips with zonedTimeToUtc', () => {
    const instant = zonedTimeToUtc({ year: 2026, month: 10, day: 30 }, 18 * 60, CAIRO);
    expect(new Date(toIsoWithOffset(instant, CAIRO)).getTime()).toBe(instant.getTime());
  });
});

describe('formatLocalDate', () => {
  it('pads month and day', () => {
    expect(formatLocalDate({ year: 2026, month: 3, day: 4 })).toBe('2026-03-04');
  });
});
