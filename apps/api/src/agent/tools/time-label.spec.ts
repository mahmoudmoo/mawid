import { calendarDays, timeLabel } from './time-label';

const CAIRO = 'Africa/Cairo';

describe('timeLabel', () => {
  it('labels a time in English, in the clinic zone', () => {
    expect(timeLabel('2026-12-17T17:00:00+02:00', 'en', CAIRO)).toEqual({
      date: '2026-12-17',
      weekday: 'Thursday',
      day: 'December 17, 2026',
      time: '5:00 PM',
      label: 'Thursday, December 17, 2026, 5:00 PM',
    });
  });

  it('labels a time in Arabic with Latin digits', () => {
    expect(timeLabel('2026-12-17T17:00:00+02:00', 'ar', CAIRO)).toEqual({
      date: '2026-12-17',
      weekday: 'الخميس',
      day: '17 ديسمبر 2026',
      time: '5:00 م',
      label: 'الخميس 17 ديسمبر 2026، الساعة 5:00 م',
    });
  });

  it('uses the clinic date, not the UTC one, across midnight', () => {
    // 22:30 UTC on Wednesday is already 00:30 on Thursday in Cairo.
    const en = timeLabel('2026-12-16T22:30:00Z', 'en', CAIRO);
    expect(en).toMatchObject({ date: '2026-12-17', weekday: 'Thursday', time: '12:30 AM' });
    const ar = timeLabel('2026-12-16T22:30:00Z', 'ar', CAIRO);
    expect(ar).toMatchObject({ date: '2026-12-17', weekday: 'الخميس', time: '12:30 ص' });
    // And the other way round: the same instant is still Wednesday in UTC.
    expect(timeLabel('2026-12-16T22:30:00Z', 'en', 'UTC')).toMatchObject({
      date: '2026-12-16',
      weekday: 'Wednesday',
    });
  });

  it('follows daylight saving time (Cairo is UTC+3 in summer)', () => {
    expect(timeLabel('2026-07-01T14:00:00Z', 'en', CAIRO)).toMatchObject({
      date: '2026-07-01',
      time: '5:00 PM',
    });
  });

  it('never leaves the narrow no-break space Intl puts before AM/PM', () => {
    expect(timeLabel('2026-12-17T17:00:00+02:00', 'en', CAIRO).label).not.toMatch(/[\u202f\u00a0]/);
  });
});

describe('calendarDays', () => {
  it('lists consecutive days with their weekday, in English and Arabic', () => {
    expect(calendarDays('2026-12-14', 4, 'en')).toEqual([
      { date: '2026-12-14', label: 'Monday, December 14, 2026' },
      { date: '2026-12-15', label: 'Tuesday, December 15, 2026' },
      { date: '2026-12-16', label: 'Wednesday, December 16, 2026' },
      { date: '2026-12-17', label: 'Thursday, December 17, 2026' },
    ]);
    expect(calendarDays('2026-12-17', 1, 'ar')).toEqual([
      { date: '2026-12-17', label: 'الخميس 17 ديسمبر 2026' },
    ]);
  });

  it('crosses month and year ends and the night Cairo turns its clocks back', () => {
    expect(calendarDays('2026-12-31', 2, 'en').map((day) => day.date)).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
    // Cairo leaves summer time at midnight on the last Thursday of October (2026-10-29).
    expect(calendarDays('2026-10-28', 3, 'en').map((day) => day.label)).toEqual([
      'Wednesday, October 28, 2026',
      'Thursday, October 29, 2026',
      'Friday, October 30, 2026',
    ]);
  });
});
