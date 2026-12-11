import { Clock } from '../common/time/clock';
import {
  AVAILABILITY_CACHE_MAX_ENTRIES,
  AVAILABILITY_CACHE_TTL_MS,
  AvailabilityCache,
} from './availability.cache';

import type { EngineDay } from './availability.engine';

function setup() {
  let now = Date.parse('2026-12-09T08:00:00Z');
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockImplementation(() => new Date(now));
  return {
    cache: new AvailabilityCache(clock),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const day = (date: string): EngineDay => ({ date, closed: false, slots: [] });

describe('AvailabilityCache', () => {
  it('returns a day until the TTL runs out', () => {
    const { cache, advance } = setup();
    cache.set('d1', day('2026-12-13'));
    expect(cache.get('d1', '2026-12-13')).toEqual(day('2026-12-13'));
    expect(cache.get('d1', '2026-12-14')).toBeUndefined();
    expect(cache.get('d2', '2026-12-13')).toBeUndefined();
    advance(AVAILABILITY_CACHE_TTL_MS - 1);
    expect(cache.get('d1', '2026-12-13')).toBeDefined();
    advance(1);
    expect(cache.get('d1', '2026-12-13')).toBeUndefined();
  });

  it('refreshes the TTL when a day is set again', () => {
    const { cache, advance } = setup();
    cache.set('d1', day('2026-12-13'));
    advance(AVAILABILITY_CACHE_TTL_MS - 1);
    cache.set('d1', day('2026-12-13'));
    advance(10);
    expect(cache.get('d1', '2026-12-13')).toBeDefined();
  });

  it('invalidates every day of one doctor only', () => {
    const { cache } = setup();
    cache.set('d1', day('2026-12-13'));
    cache.set('d1', day('2026-12-14'));
    cache.set('d2', day('2026-12-13'));
    cache.invalidateDoctor('d1');
    cache.invalidateDoctor('unknown');
    expect(cache.get('d1', '2026-12-13')).toBeUndefined();
    expect(cache.get('d1', '2026-12-14')).toBeUndefined();
    expect(cache.get('d2', '2026-12-13')).toBeDefined();
  });

  it('stays bounded: drops expired entries first, then everything', () => {
    const { cache, advance } = setup();
    for (let i = 0; i < AVAILABILITY_CACHE_MAX_ENTRIES; i += 1) {
      cache.set(`d${i % 7}`, day(`k${i}`));
    }
    advance(AVAILABILITY_CACHE_TTL_MS);
    cache.set('fresh', day('2026-12-13')); // all others expired → evicted
    expect(cache.get('fresh', '2026-12-13')).toBeDefined();
    expect(cache.get('d0', 'k0')).toBeUndefined();

    for (let i = 0; i < AVAILABILITY_CACHE_MAX_ENTRIES; i += 1) {
      cache.set('busy', day(`n${i}`));
    }
    // Full of live entries: the next write clears the cache rather than growing past the cap.
    cache.set('next', day('2026-12-13'));
    expect(cache.get('busy', 'n0')).toBeUndefined();
    expect(cache.get('fresh', '2026-12-13')).toBeUndefined();
    expect(cache.get('next', '2026-12-13')).toBeDefined();
  });
});
