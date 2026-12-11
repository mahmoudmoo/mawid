import { describe, expect, it } from 'vitest';

import {
  AvailabilityQuerySchema,
  AvailabilitySearchQuerySchema,
  AvailabilitySearchResultSchema,
  DoctorAvailabilitySchema,
  isLocalDate,
} from './availability';

function messages(
  schema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } },
  input: unknown,
): string[] {
  const result = schema.safeParse(input) as
    { success: true } | { success: false; error: { issues: { message: string }[] } };
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('isLocalDate', () => {
  it.each(['2026-12-10', '2028-02-29', '2026-01-01'])('accepts %s', (value) => {
    expect(isLocalDate(value)).toBe(true);
  });

  it.each(['2026-02-30', '2026-13-01', '2026-1-01', '10-12-2026', '2026-12-10T00:00', ''])(
    'rejects %j',
    (value) => {
      expect(isLocalDate(value)).toBe(false);
    },
  );
});

describe('AvailabilityQuerySchema', () => {
  it('parses query strings into numbers and allows omitting everything', () => {
    expect(AvailabilityQuerySchema.parse({ from: '2026-12-10', days: '7' })).toEqual({
      from: '2026-12-10',
      days: 7,
    });
    expect(AvailabilityQuerySchema.parse({})).toEqual({});
  });

  it.each(['0', '31', '-1', '7.5', '1e1', 'abc', ''])('rejects days=%j', (days) => {
    expect(messages(AvailabilityQuerySchema, { days })).toEqual(['daysInvalid']);
  });

  it('accepts the 30-day maximum', () => {
    expect(AvailabilityQuerySchema.parse({ days: '30' }).days).toBe(30);
  });

  it('rejects an impossible date and a repeated parameter', () => {
    expect(messages(AvailabilityQuerySchema, { from: '2026-02-30' })).toEqual(['dateInvalid']);
    expect(messages(AvailabilityQuerySchema, { days: ['1', '2'] })).toHaveLength(1);
  });
});

describe('AvailabilitySearchQuerySchema', () => {
  it('parses a full query', () => {
    expect(
      AvailabilitySearchQuerySchema.parse({
        specialty: 'dent',
        date: '2026-12-10',
        days: '3',
        after: '16:00',
        before: '20:00',
        limit: '5',
      }),
    ).toEqual({
      specialty: 'dent',
      date: '2026-12-10',
      days: 3,
      after: '16:00',
      before: '20:00',
      limit: 5,
    });
  });

  it('rejects bad values with i18n keys', () => {
    expect(messages(AvailabilitySearchQuerySchema, { specialty: 'Dent!' })).toEqual([
      'specialtyInvalid',
    ]);
    expect(messages(AvailabilitySearchQuerySchema, { after: '4pm' })).toEqual(['timeInvalid']);
    expect(messages(AvailabilitySearchQuerySchema, { limit: '21' })).toEqual(['limitInvalid']);
    expect(messages(AvailabilitySearchQuerySchema, { limit: '0' })).toEqual(['limitInvalid']);
    expect(messages(AvailabilitySearchQuerySchema, { days: '31' })).toEqual(['daysInvalid']);
  });

  it('requires before to be later than after', () => {
    expect(messages(AvailabilitySearchQuerySchema, { after: '20:00', before: '16:00' })).toEqual([
      'endBeforeStart',
    ]);
    expect(messages(AvailabilitySearchQuerySchema, { after: '16:00', before: '16:00' })).toEqual([
      'endBeforeStart',
    ]);
    expect(messages(AvailabilitySearchQuerySchema, { before: '16:00' })).toEqual([]);
  });
});

describe('response schemas', () => {
  it('accept the documented shapes', () => {
    expect(
      DoctorAvailabilitySchema.safeParse({
        doctorId: 'd1',
        timeZone: 'Africa/Cairo',
        visitMinutes: 30,
        days: [
          {
            date: '2026-12-13',
            closed: false,
            slots: [
              {
                startsAt: '2026-12-13T16:00:00+02:00',
                endsAt: '2026-12-13T16:30:00+02:00',
                available: true,
              },
            ],
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      AvailabilitySearchResultSchema.safeParse({
        slots: [
          {
            doctor: {
              id: 'd1',
              nameEn: 'Dr. A',
              nameAr: 'د. أ',
              specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
              feeEgp: 300,
            },
            startsAt: '2026-12-13T16:00:00+02:00',
            endsAt: '2026-12-13T16:30:00+02:00',
          },
        ],
      }).success,
    ).toBe(true);
  });
});
