import { describe, expect, it } from 'vitest';

import { formatDate, formatHm, formatMinutes, parseWallClock, weekdayName } from './format';
import { summarizeHours } from './hours-summary';

const en = { am: 'AM', pm: 'PM' };
const ar = { am: 'ص', pm: 'م' };

describe('formatMinutes / formatHm', () => {
  it('writes a 12-hour clock with Latin digits in both languages', () => {
    expect(formatMinutes(16 * 60, en)).toBe('4:00 PM');
    expect(formatMinutes(16 * 60, ar)).toBe('4:00 م');
    expect(formatMinutes(9 * 60 + 15, en)).toBe('9:15 AM');
    expect(formatHm('18:30', ar)).toBe('6:30 م');
  });

  it('reads midnight and noon as 12', () => {
    expect(formatMinutes(0, en)).toBe('12:00 AM');
    expect(formatMinutes(12 * 60, en)).toBe('12:00 PM');
    expect(formatHm('24:00', en)).toBe('12:00 AM');
  });
});

describe('parseWallClock', () => {
  it('reads the clinic wall clock without converting time zones', () => {
    expect(parseWallClock('2026-12-12T16:00:00+02:00')).toEqual({
      date: '2026-12-12',
      minutes: 960,
    });
    expect(parseWallClock('2026-07-02T16:30:00+03:00')).toEqual({
      date: '2026-07-02',
      minutes: 990,
    });
  });

  it('returns an empty value for garbage', () => {
    expect(parseWallClock('nope')).toEqual({ date: '', minutes: 0 });
  });
});

describe('dates', () => {
  it('names weekdays (0 = Sunday)', () => {
    expect(weekdayName(0, 'en', 'long')).toBe('Sunday');
    expect(weekdayName(6, 'en', 'short')).toBe('Sat');
    expect(weekdayName(0, 'ar', 'long')).toBe('الأحد');
  });

  it('formats a date as weekday, day and month with Latin digits', () => {
    expect(formatDate('2026-12-13', 'en')).toBe('Sunday 13 December');
    expect(formatDate('2026-12-13', 'ar')).toBe('الأحد 13 ديسمبر');
  });
});

describe('summarizeHours', () => {
  it('groups days with the same hours, Saturday first', () => {
    const lines = summarizeHours(
      [
        { weekday: 0, start: '16:00', end: '20:00' },
        { weekday: 6, start: '16:00', end: '20:00' },
        { weekday: 2, start: '09:00', end: '12:00' },
        { weekday: 2, start: '16:00', end: '20:00' },
      ],
      'en',
      en,
    );
    expect(lines).toEqual([
      { days: 'Sat, Sun', ranges: '4:00 PM – 8:00 PM' },
      { days: 'Tue', ranges: '9:00 AM – 12:00 PM · 4:00 PM – 8:00 PM' },
    ]);
  });

  it('writes three or more consecutive days as a range (Saturday to Thursday)', () => {
    const week = [6, 0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '16:00', end: '20:00' }));
    expect(summarizeHours(week, 'en', en)).toEqual([
      { days: 'Sat–Thu', ranges: '4:00 PM – 8:00 PM' },
    ]);
    const gap = [0, 1, 2, 4].map((weekday) => ({ weekday, start: '09:00', end: '10:00' }));
    expect(summarizeHours(gap, 'en', en)[0]?.days).toBe('Sun–Tue, Thu');
  });

  it('joins Arabic day names with the Arabic comma and is empty when closed', () => {
    const lines = summarizeHours(
      [
        { weekday: 0, start: '16:00', end: '20:00' },
        { weekday: 1, start: '16:00', end: '20:00' },
      ],
      'ar',
      ar,
    );
    expect(lines[0]?.days).toContain('، ');
    expect(summarizeHours([], 'en', en)).toEqual([]);
  });
});
