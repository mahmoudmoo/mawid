/** A calendar date with no time zone (month is 1–12). */
export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

/** Where an instant falls on a clinic's wall clock. */
export interface ZonedParts extends LocalDate {
  /** 0 = Sunday … 6 = Saturday, as stored in `WorkingHours.weekday`. */
  weekday: number;
  /** Minutes since local midnight. */
  minuteOfDay: number;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, format);
  }
  return format;
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallClock(instant: Date, timeZone: string): WallClock {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** The zone's UTC offset at `instant`, in milliseconds (Cairo: +2 h in winter, +3 h under DST). */
export function utcOffsetMs(instant: Date, timeZone: string): number {
  const p = wallClock(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Splits an instant into the clinic-local date, weekday and minute of day. */
export function toZonedParts(instant: Date, timeZone: string): ZonedParts {
  const p = wallClock(instant, timeZone);
  const date = { year: p.year, month: p.month, day: p.day };
  return {
    ...date,
    weekday: new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay(),
    minuteOfDay: p.hour * 60 + p.minute,
  };
}

/**
 * Converts a clinic-local wall-clock time to a UTC instant.
 *
 * Why not a fixed +02:00: Egypt observes DST, so the same 16:00 is 14:00Z in winter and 13:00Z
 * in summer; a fixed offset would shift every summer slot by an hour. The offset is resolved
 * twice so times right after a transition use the offset in force at the result. A time that
 * does not exist (inside the spring-forward gap) resolves to the instant one hour later.
 */
export function zonedTimeToUtc(date: LocalDate, minuteOfDay: number, timeZone: string): Date {
  const wallAsUtc = Date.UTC(date.year, date.month - 1, date.day) + minuteOfDay * MINUTE_MS;
  const first = wallAsUtc - utcOffsetMs(new Date(wallAsUtc), timeZone);
  const second = wallAsUtc - utcOffsetMs(new Date(first), timeZone);
  return new Date(second);
}

/** Calendar arithmetic on a local date (no time zone, so DST cannot skew it). */
export function addDays(date: LocalDate, days: number): LocalDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day) + days * DAY_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** `+02:00` / `+03:00` / `-05:30` for an offset in milliseconds. */
export function formatOffset(offsetMs: number): string {
  const sign = offsetMs < 0 ? '-' : '+';
  const totalMinutes = Math.round(Math.abs(offsetMs) / MINUTE_MS);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

/**
 * Writes an instant as the clinic's wall clock with its offset (`2026-12-12T16:00:00+02:00`).
 * Clients show the clock part as is, so web and app agree on the time without a tz database.
 * Sub-second precision is dropped (time off is entered to the minute).
 */
export function toIsoWithOffset(instant: Date, timeZone: string): string {
  const p = wallClock(instant, timeZone);
  const two = (n: number) => String(n).padStart(2, '0');
  const date = `${String(p.year).padStart(4, '0')}-${two(p.month)}-${two(p.day)}`;
  const time = `${two(p.hour)}:${two(p.minute)}:${two(p.second)}`;
  return `${date}T${time}${formatOffset(utcOffsetMs(instant, timeZone))}`;
}

/** `YYYY-MM-DD` of a local date. */
export function formatLocalDate(date: LocalDate): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(date.year).padStart(4, '0')}-${two(date.month)}-${two(date.day)}`;
}
