import { describe, expect, it } from 'vitest';

import { clockLabel, longDateLabel, numberLabel, percentLabel, weekdayLabel } from './format';

describe('overview formatting', () => {
  it('shows the clinic clock, not the browser one', () => {
    expect(clockLabel('2026-12-09T16:00:00+02:00', 'en')).toBe('4:00 PM');
    expect(clockLabel('2026-12-09T16:30:00+02:00', 'ar')).toMatch(/^4:30\s*م$/);
  });

  it('names the day in the language with Latin digits', () => {
    expect(longDateLabel('2026-12-09', 'en')).toBe('Wednesday, Dec 9');
    expect(longDateLabel('2026-12-09', 'ar')).toMatch(/الأربعاء/);
    expect(longDateLabel('2026-12-09', 'ar')).toMatch(/9/);
    expect(weekdayLabel('2026-12-07', 'en')).toBe('Mon');
  });

  it('formats percentages and numbers, with a dash for nothing', () => {
    expect(percentLabel(38, 'en')).toBe('38%');
    expect(percentLabel(4.2, 'en')).toBe('4.2%');
    expect(percentLabel(null, 'en')).toBe('—');
    expect(numberLabel(1234, 'ar')).toBe('1,234');
  });
});
