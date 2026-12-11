/**
 * The availability engine: pure functions, no I/O, no clock of its own. Everything it needs
 * (clinic time zone, weekly hours, time off, confirmed bookings, visit length, "now") is passed
 * in, so the same inputs always give the same slots and every rule is unit-testable.
 *
 * Rules:
 * - Slots are laid on the clinic's wall clock, stepping by `visitMinutes` from the start of each
 *   working range; a slot must fit entirely inside its range.
 * - A slot that overlaps time off is left out (the doctor is not working then).
 * - A slot that overlaps a CONFIRMED booking stays, with `available: false`, so clients can show
 *   it crossed out.
 * - A slot that starts before `now + leadMinutes` is left out.
 * - A weekday with no working ranges is `closed`.
 * - Intervals are half-open `[start, end)`: back-to-back visits and blocks do not collide.
 */
import { BOOKING_LEAD_MINUTES } from '@mawid/shared';

import {
  addDays,
  formatLocalDate,
  formatOffset,
  type LocalDate,
  utcOffsetMs,
  zonedTimeToUtc,
} from '../common/time/zoned-time';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Offsets in use worldwide stay within −12 h … +14 h. */
const MAX_OFFSET_MS = 14 * HOUR_MS;

export interface Interval {
  startsAt: Date;
  endsAt: Date;
}

/** Weekly working range, clinic-local: weekday 0 = Sunday, minutes since midnight, `[start, end)`. */
export interface WeeklyRange {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

/** Everything the engine needs to know about one doctor. */
export interface DoctorSchedule {
  timeZone: string;
  visitMinutes: number;
  hours: WeeklyRange[];
  timeOff: Interval[];
  /** CONFIRMED bookings only; cancelled or finished ones never block a slot. */
  bookings: Interval[];
}

export interface EngineSlot {
  startsAt: Date;
  endsAt: Date;
  /** `startsAt` written in the clinic's offset, e.g. `2026-12-13T16:00:00+02:00`. */
  startsAtIso: string;
  endsAtIso: string;
  /** Clinic-local minute of day the slot starts at (used by search's `after`/`before`). */
  minuteOfDay: number;
  available: boolean;
}

export interface EngineDay {
  /** `YYYY-MM-DD`, clinic-local. */
  date: string;
  closed: boolean;
  slots: EngineSlot[];
}

function overlaps(startMs: number, endMs: number, interval: Interval): boolean {
  return interval.startsAt.getTime() < endMs && interval.endsAt.getTime() > startMs;
}

const two = (n: number) => String(n).padStart(2, '0');

/** ISO with offset from a wall-clock instant expressed as "UTC" milliseconds. */
function isoFromWall(wallMs: number, offsetMs: number): string {
  const wall = new Date(wallMs);
  const date = `${String(wall.getUTCFullYear()).padStart(4, '0')}-${two(wall.getUTCMonth() + 1)}-${two(wall.getUTCDate())}`;
  const time = `${two(wall.getUTCHours())}:${two(wall.getUTCMinutes())}:${two(wall.getUTCSeconds())}`;
  return `${date}T${time}${formatOffset(offsetMs)}`;
}

/**
 * The zone's offset for the whole local day, or `null` when it changes somewhere in or around
 * that day (a DST transition). Probing just outside every instant the local day can cover keeps
 * ordinary days at two `Intl` calls instead of several per slot — that is what keeps 5 doctors ×
 * 30 days well under the performance budget.
 */
function constantDayOffset(midnightWallMs: number, timeZone: string): number | null {
  const before = utcOffsetMs(new Date(midnightWallMs - MAX_OFFSET_MS), timeZone);
  const after = utcOffsetMs(new Date(midnightWallMs + DAY_MS + MAX_OFFSET_MS), timeZone);
  return before === after ? before : null;
}

/** Wall-clock text of one local day, built once per day instead of once per slot. */
interface DayText {
  date: string;
  nextDate: string;
  offset: string;
}

/** `2026-12-13T16:30:00+02:00` for a minute of the day (1440 = next day 00:00). */
function wallIso(text: DayText, minute: number): string {
  const [date, rest] = minute >= 24 * 60 ? [text.nextDate, minute - 24 * 60] : [text.date, minute];
  return `${date}T${two(Math.floor(rest / 60))}:${two(rest % 60)}:00${text.offset}`;
}

interface SlotTimes {
  startMs: number;
  endMs: number;
  /** Lazily formatted: most of the cost of a slot, and only kept slots need it. */
  iso: () => { startsAtIso: string; endsAtIso: string };
}

/**
 * Where the wall-clock minute `minute` of `date` falls, or `null` when that wall time does not
 * exist (skipped by a spring-forward). The end is `start + visit` in real time, so a visit is
 * always exactly `visitMinutes` long even across a transition.
 */
function slotTimes(
  date: LocalDate,
  midnightWallMs: number,
  minute: number,
  visitMinutes: number,
  timeZone: string,
  dayOffset: number | null,
  text: DayText,
): SlotTimes | null {
  const wallMs = midnightWallMs + minute * MINUTE_MS;
  const visitMs = visitMinutes * MINUTE_MS;
  if (dayOffset !== null) {
    const startMs = wallMs - dayOffset;
    return {
      startMs,
      endMs: startMs + visitMs,
      iso: () => ({
        startsAtIso: wallIso(text, minute),
        endsAtIso: wallIso(text, minute + visitMinutes),
      }),
    };
  }
  const startMs = zonedTimeToUtc(date, minute, timeZone).getTime();
  const startOffset = utcOffsetMs(new Date(startMs), timeZone);
  if (startMs + startOffset !== wallMs) return null; // inside the spring-forward gap
  const endMs = startMs + visitMs;
  return {
    startMs,
    endMs,
    iso: () => {
      const endOffset = utcOffsetMs(new Date(endMs), timeZone);
      return {
        startsAtIso: isoFromWall(wallMs, startOffset),
        endsAtIso: isoFromWall(endMs + endOffset, endOffset),
      };
    },
  };
}

/** One clinic-local day of one doctor. */
export function computeDay(
  schedule: DoctorSchedule,
  date: LocalDate,
  now: Date,
  leadMinutes = BOOKING_LEAD_MINUTES,
): EngineDay {
  const midnightWallMs = Date.UTC(date.year, date.month - 1, date.day);
  const weekday = new Date(midnightWallMs).getUTCDay();
  const ranges = schedule.hours
    .filter((range) => range.weekday === weekday)
    .sort((a, b) => a.startMinute - b.startMinute);
  const day = {
    date: formatLocalDate(date),
    closed: ranges.length === 0,
    slots: [] as EngineSlot[],
  };
  if (day.closed) return day;

  const dayOffset = constantDayOffset(midnightWallMs, schedule.timeZone);
  const text: DayText = {
    date: day.date,
    nextDate: formatLocalDate(addDays(date, 1)),
    offset: formatOffset(dayOffset ?? 0),
  };
  // Only intervals that can touch this day are scanned per slot.
  const dayStart = midnightWallMs - MAX_OFFSET_MS;
  const dayEnd = midnightWallMs + DAY_MS + MAX_OFFSET_MS;
  const timeOff = schedule.timeOff.filter((block) => overlaps(dayStart, dayEnd, block));
  const bookings = schedule.bookings.filter((booking) => overlaps(dayStart, dayEnd, booking));
  const earliestStart = now.getTime() + leadMinutes * MINUTE_MS;
  const seen = new Set<number>();

  for (const range of ranges) {
    for (
      let minute = range.startMinute;
      minute + schedule.visitMinutes <= range.endMinute;
      minute += schedule.visitMinutes
    ) {
      const times = slotTimes(
        date,
        midnightWallMs,
        minute,
        schedule.visitMinutes,
        schedule.timeZone,
        dayOffset,
        text,
      );
      if (!times || seen.has(times.startMs)) continue;
      if (times.startMs < earliestStart) continue;
      if (timeOff.some((block) => overlaps(times.startMs, times.endMs, block))) continue;
      seen.add(times.startMs);
      day.slots.push({
        startsAt: new Date(times.startMs),
        endsAt: new Date(times.endMs),
        ...times.iso(),
        minuteOfDay: minute,
        available: !bookings.some((booking) => overlaps(times.startMs, times.endMs, booking)),
      });
    }
  }
  day.slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return day;
}

/** `days` consecutive clinic-local days starting at `from`. */
export function computeDays(
  schedule: DoctorSchedule,
  from: LocalDate,
  days: number,
  now: Date,
  leadMinutes = BOOKING_LEAD_MINUTES,
): EngineDay[] {
  return Array.from({ length: days }, (_, index) =>
    computeDay(schedule, addDays(from, index), now, leadMinutes),
  );
}

/**
 * The real-time window that `days` local days from `from` can cover, padded by the largest
 * possible offset. Used to load only the time off and bookings that can matter.
 */
export function loadWindow(from: LocalDate, days: number): Interval {
  const midnight = Date.UTC(from.year, from.month - 1, from.day);
  return {
    startsAt: new Date(midnight - MAX_OFFSET_MS),
    endsAt: new Date(midnight + days * DAY_MS + MAX_OFFSET_MS),
  };
}

/** Clinic-local `HH:MM` bounds on a slot's start: `after` inclusive, `before` exclusive. */
export interface StartFilter {
  afterMinute?: number | undefined;
  beforeMinute?: number | undefined;
}

export interface FreeSlotOf<D> {
  doctor: D;
  slot: EngineSlot;
}

/**
 * The earliest `limit` free slots across doctors, ordered by start, then by doctor id so ties
 * come back in a stable order.
 */
export function earliestFreeSlots<D extends { id: string }>(
  candidates: { doctor: D; days: EngineDay[] }[],
  filter: StartFilter,
  limit: number,
): FreeSlotOf<D>[] {
  const after = filter.afterMinute ?? 0;
  const before = filter.beforeMinute ?? Number.POSITIVE_INFINITY;
  const free: FreeSlotOf<D>[] = [];
  for (const { doctor, days } of candidates) {
    for (const day of days) {
      for (const slot of day.slots) {
        if (slot.available && slot.minuteOfDay >= after && slot.minuteOfDay < before) {
          free.push({ doctor, slot });
        }
      }
    }
  }
  free.sort(
    (a, b) =>
      a.slot.startsAt.getTime() - b.slot.startsAt.getTime() ||
      (a.doctor.id < b.doctor.id ? -1 : a.doctor.id > b.doctor.id ? 1 : 0),
  );
  return free.slice(0, limit);
}
