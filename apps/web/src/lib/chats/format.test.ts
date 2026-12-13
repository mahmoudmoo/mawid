import { describe, expect, it } from 'vitest';

import { relativeTime, toolCallLine } from './format';

const NOW = new Date('2026-12-09T12:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('relativeTime', () => {
  it('uses minutes, then hours, then days', () => {
    expect(relativeTime(ago(12 * 60_000), NOW, 'en')).toMatch(/12 min/);
    expect(relativeTime(ago(3 * 3_600_000), NOW, 'en')).toMatch(/3 hr/);
    expect(relativeTime(ago(26 * 3_600_000), NOW, 'en')).toBe('yesterday');
    expect(relativeTime(ago(5 * 86_400_000), NOW, 'en')).toMatch(/5 days/);
  });

  it('localizes and never reports the future', () => {
    expect(relativeTime(ago(5 * 86_400_000), NOW, 'ar')).toMatch(/٥|5/);
    expect(relativeTime(new Date(NOW.getTime() + 60_000).toISOString(), NOW, 'en')).not.toMatch(
      /in /,
    );
  });
});

describe('toolCallLine', () => {
  it('writes name(key: value, …) with JSON-encoded values', () => {
    expect(toolCallLine('get_availability', { date: '2026-12-10', after: '17:00' })).toBe(
      'get_availability(date: "2026-12-10", after: "17:00")',
    );
    expect(toolCallLine('list_my_bookings', {})).toBe('list_my_bookings()');
    expect(toolCallLine('x', { n: 3, flag: true, none: null })).toBe(
      'x(n: 3, flag: true, none: null)',
    );
  });

  it('keeps markup as inert text', () => {
    expect(toolCallLine('x', { q: '<img src=x onerror=alert(1)>' })).toContain('<img');
  });
});
