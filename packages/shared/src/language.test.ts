import { describe, expect, it } from 'vitest';

import { detectLocale } from './language';

describe('detectLocale', () => {
  it('detects Arabic, English and mixed messages by their letters', () => {
    expect(detectLocale('عايز احجز دكتور أسنان بكرة')).toBe('ar');
    expect(detectLocale('Book me a dentist tomorrow')).toBe('en');
    expect(detectLocale('عايز dentist بكرة')).toBe('ar');
    expect(detectLocale('I need a دكتور please, tomorrow at four')).toBe('en');
  });

  it('falls back when the text has no letters', () => {
    expect(detectLocale('16:00 ✅')).toBe('en');
    expect(detectLocale('16:00', 'ar')).toBe('ar');
  });
});
