import { describe, expect, it } from 'vitest';

import {
  CreatedTimeOffSchema,
  CreateTimeOffSchema,
  hmToMinutes,
  minutesToHm,
  ReplaceHoursSchema,
  TimeOffDaysSchema,
  TimeOffListSchema,
  WorkingHoursSchema,
  WorkingRangeSchema,
} from './schedule';

const range = (weekday: number, start: string, end: string) => ({ weekday, start, end });

function issues(input: unknown): string[] {
  const result = ReplaceHoursSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('hmToMinutes / minutesToHm', () => {
  it('converts both ways', () => {
    expect(hmToMinutes('16:30')).toBe(990);
    expect(hmToMinutes('24:00')).toBe(1440);
    expect(minutesToHm(990)).toBe('16:30');
    expect(minutesToHm(0)).toBe('00:00');
  });

  it.each(['4:00', '16:60', '24:15', 'ab:cd', ''])('rejects %j', (value) => {
    expect(hmToMinutes(value)).toBeNull();
  });
});

describe('WorkingRangeSchema', () => {
  it('accepts a valid range', () => {
    expect(WorkingRangeSchema.safeParse(range(0, '16:00', '20:00')).success).toBe(true);
    expect(WorkingRangeSchema.safeParse(range(6, '08:15', '24:00')).success).toBe(true);
  });

  it('rejects a bad weekday or time', () => {
    expect(WorkingRangeSchema.safeParse(range(7, '16:00', '20:00')).success).toBe(false);
    expect(WorkingRangeSchema.safeParse(range(1.5, '16:00', '20:00')).success).toBe(false);
    expect(WorkingRangeSchema.safeParse(range(1, '25:00', '26:00')).success).toBe(false);
  });

  it('enforces 15-minute granularity on both ends', () => {
    expect(WorkingRangeSchema.safeParse(range(1, '16:10', '20:00')).success).toBe(false);
    expect(WorkingRangeSchema.safeParse(range(1, '16:00', '20:20')).success).toBe(false);
  });

  it('requires the end after the start', () => {
    expect(WorkingRangeSchema.safeParse(range(1, '20:00', '16:00')).success).toBe(false);
    expect(WorkingRangeSchema.safeParse(range(1, '16:00', '16:00')).success).toBe(false);
  });
});

describe('ReplaceHoursSchema', () => {
  it('accepts an empty week (the doctor is closed)', () => {
    expect(issues([])).toEqual([]);
  });

  it('accepts several ranges on one day and touching ranges', () => {
    expect(issues([range(1, '09:00', '12:00'), range(1, '12:00', '15:00')])).toEqual([]);
    expect(issues([range(1, '16:00', '20:00'), range(2, '16:00', '20:00')])).toEqual([]);
  });

  it('rejects overlapping ranges on the same weekday, in any order', () => {
    expect(issues([range(1, '09:00', '12:00'), range(1, '11:45', '15:00')])).toContain(
      'rangesOverlap',
    );
    expect(issues([range(1, '11:45', '15:00'), range(1, '09:00', '12:00')])).toContain(
      'rangesOverlap',
    );
    expect(issues([range(3, '09:00', '17:00'), range(3, '10:00', '11:00')])).toContain(
      'rangesOverlap',
    );
  });

  it('does not compare ranges of different weekdays', () => {
    expect(issues([range(1, '09:00', '12:00'), range(2, '10:00', '11:00')])).toEqual([]);
  });

  it('caps the number of ranges', () => {
    const many = Array.from({ length: 29 }, (_, i) => range(i % 7, '09:00', '10:00'));
    expect(issues(many)).toContain('tooManyRanges');
  });
});

describe('CreateTimeOffSchema', () => {
  const valid = { startsAt: '2026-12-12T16:00:00+02:00', endsAt: '2026-12-12T18:00:00+02:00' };

  it('accepts offsets and Z, trims the reason', () => {
    expect(CreateTimeOffSchema.parse({ ...valid, reason: '  Conference ' }).reason).toBe(
      'Conference',
    );
    expect(
      CreateTimeOffSchema.safeParse({
        startsAt: '2026-12-12T14:00:00Z',
        endsAt: '2026-12-12T16:00:00Z',
      }).success,
    ).toBe(true);
  });

  it('rejects an instant without an offset', () => {
    expect(
      CreateTimeOffSchema.safeParse({ ...valid, startsAt: '2026-12-12T16:00:00' }).success,
    ).toBe(false);
  });

  it('requires endsAt after startsAt, comparing real instants across offsets', () => {
    expect(CreateTimeOffSchema.safeParse({ ...valid, endsAt: valid.startsAt }).success).toBe(false);
    expect(
      CreateTimeOffSchema.safeParse({
        startsAt: '2026-12-12T16:00:00+02:00',
        endsAt: '2026-12-12T13:30:00Z', // 15:30 Cairo, before the start
      }).success,
    ).toBe(false);
  });

  it('caps the reason', () => {
    expect(CreateTimeOffSchema.safeParse({ ...valid, reason: 'x'.repeat(201) }).success).toBe(
      false,
    );
  });
});

describe('response schemas', () => {
  it('parse the shapes the API sends', () => {
    const block = { id: 't1', startsAt: 'a', endsAt: 'b', reason: null };
    expect(TimeOffListSchema.parse([block])).toEqual([block]);
    expect(CreatedTimeOffSchema.parse({ ...block, affectedBookings: [] }).affectedBookings).toEqual(
      [],
    );
    expect(WorkingHoursSchema.parse([range(0, '16:00', '20:00')])).toHaveLength(1);
    expect(
      TimeOffDaysSchema.parse({
        timeZone: 'Africa/Cairo',
        days: [{ date: '2026-12-12', weekday: 6, offset: '+02:00', open: true }],
      }).days,
    ).toHaveLength(1);
  });
});
