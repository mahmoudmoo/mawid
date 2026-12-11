import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { formatShortDate, shiftDate } from './date';
import { calendarErrorKey } from './errors';

describe('shiftDate', () => {
  it.each([
    ['2026-12-13', 1, '2026-12-14'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2028-03-01', -1, '2028-02-29'],
  ])('%s %i → %s', (date, days, expected) => {
    expect(shiftDate(date, days)).toBe(expected);
  });
});

describe('formatShortDate', () => {
  it('writes weekday, day and month with Latin digits in both languages', () => {
    expect(formatShortDate('2026-12-10', 'en')).toBe('Thu, Dec 10');
    expect(formatShortDate('2026-12-10', 'ar')).toMatch(/^الخميس.*10/);
  });
});

describe('calendarErrorKey', () => {
  it('keeps codes the page has a message for and falls back to generic', () => {
    expect(calendarErrorKey(new ApiRequestError(409, 'SLOT_TAKEN'))).toBe('SLOT_TAKEN');
    expect(calendarErrorKey(new ApiRequestError(500, 'WHATEVER'))).toBe('generic');
    expect(calendarErrorKey(new Error('network'))).toBe('generic');
  });
});
