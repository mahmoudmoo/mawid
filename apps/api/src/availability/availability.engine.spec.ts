import { performance } from 'node:perf_hooks';

import { formatLocalDate } from '../common/time/zoned-time';
import {
  computeDay,
  computeDays,
  type DoctorSchedule,
  earliestFreeSlots,
  type EngineDay,
  loadWindow,
} from './availability.engine';

const CAIRO = 'Africa/Cairo';
const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const at = (iso: string) => new Date(iso);
/** Wednesday 9 Dec 2026, 10:00 in Cairo (+02:00 in winter). */
const NOW = at('2026-12-09T08:00:00Z');
const SUNDAY = { year: 2026, month: 12, day: 13 };
const FRIDAY = { year: 2026, month: 12, day: 11 };

function schedule(overrides: Partial<DoctorSchedule> = {}): DoctorSchedule {
  return {
    timeZone: CAIRO,
    visitMinutes: 30,
    hours: [{ weekday: 0, startMinute: h(16), endMinute: h(18) }],
    timeOff: [],
    bookings: [],
    ...overrides,
  };
}

/** `HH:MM` of each slot (clinic clock), `x` suffix for taken ones. */
function clock(day: EngineDay): string[] {
  return day.slots.map((slot) => `${slot.startsAtIso.slice(11, 16)}${slot.available ? '' : 'x'}`);
}

describe('availability engine (pure)', () => {
  describe('computeDay', () => {
    const cases: {
      name: string;
      input: Partial<DoctorSchedule>;
      date?: typeof SUNDAY;
      now?: Date;
      closed?: boolean;
      expected: string[];
    }[] = [
      {
        name: 'normal day: 16:00–18:00 in 30-minute steps',
        input: {},
        expected: ['16:00', '16:30', '17:00', '17:30'],
      },
      {
        name: 'Friday with no hours is closed',
        input: {},
        date: FRIDAY,
        closed: true,
        expected: [],
      },
      {
        name: 'a range with a break: 09:00–10:00 and 16:00–17:00',
        input: {
          hours: [
            { weekday: 0, startMinute: h(16), endMinute: h(17) },
            { weekday: 0, startMinute: h(9), endMinute: h(10) },
          ],
        },
        expected: ['09:00', '09:30', '16:00', '16:30'],
      },
      {
        name: 'a confirmed booking in the middle is returned as taken',
        input: {
          bookings: [
            { startsAt: at('2026-12-13T17:00:00+02:00'), endsAt: at('2026-12-13T17:30:00+02:00') },
          ],
        },
        expected: ['16:00', '16:30', '17:00x', '17:30'],
      },
      {
        name: 'a booking off the grid takes every slot it touches',
        input: {
          bookings: [
            { startsAt: at('2026-12-13T16:15:00+02:00'), endsAt: at('2026-12-13T16:45:00+02:00') },
          ],
        },
        expected: ['16:00x', '16:30x', '17:00', '17:30'],
      },
      {
        name: 'a booking ending exactly at a slot start does not take it (half-open)',
        input: {
          bookings: [
            { startsAt: at('2026-12-13T15:30:00+02:00'), endsAt: at('2026-12-13T16:00:00+02:00') },
          ],
        },
        expected: ['16:00', '16:30', '17:00', '17:30'],
      },
      {
        name: 'time off covering part of the day removes those slots',
        input: {
          timeOff: [
            { startsAt: at('2026-12-13T16:30:00+02:00'), endsAt: at('2026-12-13T17:30:00+02:00') },
          ],
        },
        expected: ['16:00', '17:30'],
      },
      {
        name: 'time off covering the whole day leaves an open day with no slots',
        input: {
          timeOff: [
            { startsAt: at('2026-12-13T00:00:00+02:00'), endsAt: at('2026-12-14T00:00:00+02:00') },
          ],
        },
        expected: [],
      },
      {
        name: 'lead time: nothing before now + 30 min',
        input: {},
        now: at('2026-12-13T15:31:00+02:00'), // 16:01 is the earliest start
        expected: ['16:30', '17:00', '17:30'],
      },
      {
        name: 'lead time: a slot exactly now + 30 min is still offered',
        input: {},
        now: at('2026-12-13T15:30:00+02:00'),
        expected: ['16:00', '16:30', '17:00', '17:30'],
      },
      {
        name: 'a day entirely in the past has no slots',
        input: {},
        now: at('2026-12-14T09:00:00+02:00'),
        expected: [],
      },
      {
        name: 'visit length 20 minutes',
        input: { visitMinutes: 20 },
        expected: ['16:00', '16:20', '16:40', '17:00', '17:20', '17:40'],
      },
      {
        name: 'a last slot that would overrun the range is dropped',
        input: { visitMinutes: 45 },
        expected: ['16:00', '16:45'],
      },
      {
        name: 'slots are aligned to the start of each range',
        input: { hours: [{ weekday: 0, startMinute: h(16, 15), endMinute: h(17, 15) }] },
        expected: ['16:15', '16:45'],
      },
      {
        name: 'a range ending at midnight',
        input: { hours: [{ weekday: 0, startMinute: h(23), endMinute: h(24) }] },
        expected: ['23:00', '23:30'],
      },
    ];

    it.each(cases)('$name', ({ input, date, now, closed, expected }) => {
      const day = computeDay(schedule(input), date ?? SUNDAY, now ?? NOW);
      expect(clock(day)).toEqual(expected);
      expect(day.closed).toBe(closed ?? false);
      expect(day.date).toBe(formatLocalDate(date ?? SUNDAY));
    });

    it('writes times in the clinic offset and real instants', () => {
      const [first] = computeDay(schedule(), SUNDAY, NOW).slots;
      expect(first).toEqual({
        startsAt: at('2026-12-13T14:00:00Z'),
        endsAt: at('2026-12-13T14:30:00Z'),
        startsAtIso: '2026-12-13T16:00:00+02:00',
        endsAtIso: '2026-12-13T16:30:00+02:00',
        minuteOfDay: h(16),
        available: true,
      });
    });

    it('writes a slot ending at midnight as the next day 00:00', () => {
      const day = computeDay(
        schedule({ hours: [{ weekday: 0, startMinute: h(23, 30), endMinute: h(24) }] }),
        SUNDAY,
        NOW,
      );
      expect(day.slots[0]?.endsAtIso).toBe('2026-12-14T00:00:00+02:00');
    });

    it('orders slots by time even when ranges are stored out of order', () => {
      const day = computeDay(
        schedule({
          hours: [
            { weekday: 0, startMinute: h(18), endMinute: h(19) },
            { weekday: 0, startMinute: h(8), endMinute: h(9) },
            { weekday: 0, startMinute: h(12), endMinute: h(13) },
          ],
        }),
        SUNDAY,
        NOW,
      );
      const starts = day.slots.map((slot) => slot.startsAt.getTime());
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
      expect(clock(day)).toEqual(['08:00', '08:30', '12:00', '12:30', '18:00', '18:30']);
    });

    it('ignores another weekday and intervals far from the day', () => {
      const day = computeDay(
        schedule({
          hours: [
            { weekday: 0, startMinute: h(16), endMinute: h(17) },
            { weekday: 1, startMinute: h(9), endMinute: h(10) },
          ],
          timeOff: [{ startsAt: at('2026-12-20T00:00:00Z'), endsAt: at('2026-12-21T00:00:00Z') }],
          bookings: [{ startsAt: at('2026-12-06T14:00:00Z'), endsAt: at('2026-12-06T14:30:00Z') }],
        }),
        SUNDAY,
        NOW,
      );
      expect(clock(day)).toEqual(['16:00', '16:30']);
    });
  });

  describe('Egypt DST', () => {
    // 2026: clocks go 00:00 → 01:00 on Friday 24 April; 24:00 → 23:00 on Thursday 29 October.
    it('uses +02:00 before and +03:00 after the spring change', () => {
      const before = computeDay(
        schedule({ hours: [{ weekday: 4, startMinute: h(16), endMinute: h(17) }] }),
        { year: 2026, month: 4, day: 23 },
        at('2026-04-01T00:00:00Z'),
      );
      expect(before.slots[0]?.startsAtIso).toBe('2026-04-23T16:00:00+02:00');
      expect(before.slots[0]?.startsAt).toEqual(at('2026-04-23T14:00:00Z'));

      const after = computeDay(
        schedule({ hours: [{ weekday: 0, startMinute: h(16), endMinute: h(17) }] }),
        { year: 2026, month: 4, day: 26 },
        at('2026-04-01T00:00:00Z'),
      );
      expect(after.slots[0]?.startsAtIso).toBe('2026-04-26T16:00:00+03:00');
      expect(after.slots[0]?.startsAt).toEqual(at('2026-04-26T13:00:00Z'));
    });

    it('skips wall times that do not exist on the spring-forward night', () => {
      const day = computeDay(
        schedule({ hours: [{ weekday: 5, startMinute: h(0), endMinute: h(2) }] }),
        { year: 2026, month: 4, day: 24 },
        at('2026-04-01T00:00:00Z'),
      );
      expect(day.slots.map((slot) => slot.startsAtIso)).toEqual([
        '2026-04-24T01:00:00+03:00',
        '2026-04-24T01:30:00+03:00',
      ]);
      expect(day.slots[0]?.startsAt).toEqual(at('2026-04-23T22:00:00Z'));
    });

    it('keeps visits exactly visitMinutes long and never overlapping on the fall-back night', () => {
      const day = computeDay(
        schedule({ hours: [{ weekday: 4, startMinute: h(22), endMinute: h(24) }] }),
        { year: 2026, month: 10, day: 29 },
        at('2026-10-01T00:00:00Z'),
      );
      expect(day.slots).toHaveLength(4);
      day.slots.forEach((slot, index) => {
        expect(slot.endsAt.getTime() - slot.startsAt.getTime()).toBe(30 * 60_000);
        const next = day.slots[index + 1];
        if (next) expect(next.startsAt.getTime()).toBeGreaterThanOrEqual(slot.endsAt.getTime());
      });
      expect(day.slots[0]?.startsAtIso).toBe('2026-10-29T22:00:00+03:00');
      expect(day.slots[3]?.startsAtIso).toMatch(/^2026-10-29T23:30:00\+0[23]:00$/);
    });

    it('uses +02:00 after the autumn change', () => {
      const day = computeDay(
        schedule({ hours: [{ weekday: 5, startMinute: h(16), endMinute: h(17) }] }),
        { year: 2026, month: 10, day: 30 },
        at('2026-10-01T00:00:00Z'),
      );
      expect(day.slots[0]?.startsAtIso).toBe('2026-10-30T16:00:00+02:00');
    });
  });

  describe('computeDays / loadWindow', () => {
    it('returns consecutive days, closed ones included', () => {
      const days = computeDays(schedule(), FRIDAY, 3, NOW);
      expect(days.map((d) => [d.date, d.closed, d.slots.length])).toEqual([
        ['2026-12-11', true, 0],
        ['2026-12-12', true, 0],
        ['2026-12-13', false, 4],
      ]);
    });

    it('covers every instant of the requested local days', () => {
      expect(loadWindow(SUNDAY, 2)).toEqual({
        startsAt: at('2026-12-12T10:00:00Z'),
        endsAt: at('2026-12-15T14:00:00Z'),
      });
    });
  });

  describe('earliestFreeSlots', () => {
    const a = { id: 'a' };
    const b = { id: 'b' };
    const daysA = [computeDay(schedule(), SUNDAY, NOW)];
    const daysB = [
      computeDay(
        schedule({
          hours: [{ weekday: 0, startMinute: h(15), endMinute: h(17) }],
          bookings: [{ startsAt: at('2026-12-13T13:00:00Z'), endsAt: at('2026-12-13T13:30:00Z') }],
        }),
        SUNDAY,
        NOW,
      ),
    ];
    const run = (filter: { afterMinute?: number; beforeMinute?: number }, limit: number) =>
      earliestFreeSlots(
        [
          { doctor: b, days: daysB },
          { doctor: a, days: daysA },
        ],
        filter,
        limit,
      ).map(({ doctor, slot }) => `${doctor.id}@${slot.startsAtIso.slice(11, 16)}`);

    it.each([
      {
        name: 'earliest first, taken slots skipped',
        filter: {},
        limit: 4,
        expected: ['b@15:30', 'a@16:00', 'b@16:00', 'a@16:30'],
      },
      {
        name: 'ties broken by doctor id',
        filter: { afterMinute: h(16) },
        limit: 2,
        expected: ['a@16:00', 'b@16:00'],
      },
      {
        name: 'after is inclusive, before exclusive',
        filter: { afterMinute: h(16, 30), beforeMinute: h(17, 30) },
        limit: 10,
        expected: ['a@16:30', 'b@16:30', 'a@17:00'],
      },
      { name: 'limit', filter: {}, limit: 1, expected: ['b@15:30'] },
      { name: 'nothing in the window', filter: { afterMinute: h(19) }, limit: 5, expected: [] },
    ])('$name', ({ filter, limit, expected }) => {
      expect(run(filter, limit)).toEqual(expected);
    });
  });

  // The 50 ms target is the local budget. Shared CI runners are noisy (observed >50 ms on GitHub
  // Actions for a ~9 ms workload), so CI uses a 10x ceiling that still catches algorithmic
  // regressions (quadratic work would be orders of magnitude slower) without flaking.
  const PERF_BUDGET_MS = process.env.CI ? 500 : 50;

  it(`performance sanity: 5 doctors × 30 days in under ${PERF_BUDGET_MS} ms`, () => {
    const week = [0, 1, 2, 3, 4, 6].flatMap((weekday) => [
      { weekday, startMinute: h(9), endMinute: h(13) },
      { weekday, startMinute: h(16), endMinute: h(21) },
    ]);
    const bookings = Array.from({ length: 200 }, (_, i) => {
      const startsAt = new Date(NOW.getTime() + i * 3 * 3_600_000);
      return { startsAt, endsAt: new Date(startsAt.getTime() + 30 * 60_000) };
    });
    const doctors = [15, 20, 30, 45, 60].map((visitMinutes) =>
      schedule({ visitMinutes, hours: week, bookings }),
    );
    const run = () =>
      doctors
        .map((doctor) => computeDays(doctor, SUNDAY, 30, NOW))
        .flat()
        .reduce((sum, day) => sum + day.slots.length, 0);
    run(); // warm-up: JIT and the Intl formatter cache

    // Best of five: the fastest run is the compute cost; slower ones measure GC pauses and
    // other test workers competing for the CPU, not the engine.
    const timings: number[] = [];
    let slots = 0;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const started = performance.now();
      slots = run();
      timings.push(performance.now() - started);
    }
    const elapsed = Math.min(...timings);

    process.stdout.write(
      `availability perf: 5 doctors × 30 days, ${slots} slots in ${elapsed.toFixed(1)} ms ` +
        `(best of ${timings.map((t) => t.toFixed(1)).join(' / ')})\n`,
    );
    // Deterministic guard (independent of machine speed): output is bounded by the schedule
    // (9 working hours / 15 min shortest visit per doctor-day), so the work stays linear.
    const maxSlotsPerDay = (9 * 60) / 15;
    expect(slots).toBeGreaterThan(1000);
    expect(slots).toBeLessThanOrEqual(5 * 31 * maxSlotsPerDay);
    expect(elapsed).toBeLessThan(PERF_BUDGET_MS);
  });
});
