/** Words that make a 12-hour clock readable in the current language (`schedule.am` / `pm`). */
export interface MeridiemLabels {
  am: string;
  pm: string;
}

/** `990` → `4:30 PM` (en) / `4:30 م` (ar). Latin digits in both languages, to match the app. */
export function formatMinutes(minutes: number, labels: MeridiemLabels): string {
  const total = minutes % (24 * 60);
  const hours24 = Math.floor(total / 60);
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const rest = String(total % 60).padStart(2, '0');
  return `${String(hours12)}:${rest} ${hours24 < 12 ? labels.am : labels.pm}`;
}

/** `"16:00"` → `4:00 PM`; `"24:00"` (end of day) reads as midnight. */
export function formatHm(value: string, labels: MeridiemLabels): string {
  const [hours = '0', minutes = '0'] = value.split(':');
  return formatMinutes(Number(hours) * 60 + Number(minutes), labels);
}

export interface WallClock {
  /** `YYYY-MM-DD` as written in the clinic's time zone. */
  date: string;
  /** Minutes since local midnight. */
  minutes: number;
}

const WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/;

/**
 * Reads the clinic wall clock straight out of an API instant (`2026-12-12T16:00:00+02:00`).
 * The API already writes instants in the clinic's offset, so no time-zone conversion happens
 * here — the browser's own zone can never shift the time the admin sees.
 */
export function parseWallClock(instant: string): WallClock {
  const match = WALL_CLOCK.exec(instant);
  if (!match) return { date: '', minutes: 0 };
  return { date: match[1] ?? '', minutes: Number(match[2]) * 60 + Number(match[3]) };
}

function intlFor(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  // `-u-nu-latn`: Latin digits in Arabic too, so the web and the app print the same day number.
  return new Intl.DateTimeFormat(`${locale}-u-nu-latn`, { ...options, timeZone: 'UTC' });
}

/** Weekday name for `0 = Sunday … 6 = Saturday`. */
export function weekdayName(weekday: number, locale: string, style: 'long' | 'short'): string {
  // 2024-01-07 was a Sunday.
  return intlFor(locale, { weekday: style }).format(new Date(Date.UTC(2024, 0, 7 + weekday)));
}

/** `2026-12-13` → `Sunday 13 December` / `الأحد 13 ديسمبر`. */
export function formatDate(date: string, locale: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const instant = new Date(Date.UTC(year, month - 1, day));
  const weekday = intlFor(locale, { weekday: 'long' }).format(instant);
  const monthName = intlFor(locale, { month: 'long' }).format(instant);
  return `${weekday} ${String(day)} ${monthName}`;
}
