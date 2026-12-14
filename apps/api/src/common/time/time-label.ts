import type { Locale } from '@mawid/shared';

/**
 * A time as the patient should hear it, computed by the server in the clinic's zone.
 *
 * Why (issue MAW-36): a model asked to say "Thursday 17 December" from `2026-12-17T17:00:00+02:00`
 * works the weekday out itself, and gets it wrong. Every time a tool hands the model therefore
 * comes with these ready-made words, and the prompt tells it to copy them.
 */
export interface TimeLabel {
  /** Clinic-local calendar date, `YYYY-MM-DD` (what `get_availability` takes as `date`). */
  date: string;
  /** `Thursday` / `الخميس`. */
  weekday: string;
  /** `December 17, 2026` / `17 ديسمبر 2026`. */
  day: string;
  /** `5:00 PM` / `5:00 م`. */
  time: string;
  /** Everything together, to be said as is: `Thursday, December 17, 2026, 5:00 PM`. */
  label: string;
}

/** Latin digits in Arabic too, as everywhere else in the product (Standards §11). */
const intlLocale = (locale: Locale) => (locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US');

// Intl puts a narrow no-break space before AM/PM; a plain space is what people read and type.
const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');

function format(
  instant: Date,
  locale: Locale,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
) {
  return plain(
    new Intl.DateTimeFormat(intlLocale(locale), { timeZone, ...options }).format(instant),
  );
}

function weekdayAndDay(instant: Date, locale: Locale, timeZone: string) {
  return {
    weekday: format(instant, locale, timeZone, { weekday: 'long' }),
    day: format(instant, locale, timeZone, { day: 'numeric', month: 'long', year: 'numeric' }),
  };
}

/** `Thursday, December 17, 2026` / `الخميس 17 ديسمبر 2026`. */
function joinDay(weekday: string, day: string, locale: Locale) {
  return locale === 'ar' ? `${weekday} ${day}` : `${weekday}, ${day}`;
}

/** Display words for an ISO-8601 instant, in the clinic's zone and the patient's language. */
export function timeLabel(iso: string, locale: Locale, timeZone: string): TimeLabel {
  const instant = new Date(iso);
  const { weekday, day } = weekdayAndDay(instant, locale, timeZone);
  const time = format(instant, locale, timeZone, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
  const separator = locale === 'ar' ? '، الساعة ' : ', ';
  return { date, weekday, day, time, label: `${joinDay(weekday, day, locale)}${separator}${time}` };
}

/** One day of the calendar the system prompt carries. */
export interface CalendarDay {
  /** `YYYY-MM-DD`. */
  date: string;
  /** `Thursday, December 17, 2026` / `الخميس 17 ديسمبر 2026`. */
  label: string;
}

/**
 * `count` consecutive days starting at the clinic-local date `today` (`YYYY-MM-DD`).
 *
 * Calendar arithmetic is done on the date itself (noon UTC, formatted in UTC), not by adding
 * 24 hours to "now", so a daylight-saving change at midnight can't skip or repeat a day.
 */
export function calendarDays(today: string, count: number, locale: Locale): CalendarDay[] {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  return Array.from({ length: count }, (_, offset) => {
    const instant = new Date(Date.UTC(year, month - 1, day + offset, 12));
    const parts = weekdayAndDay(instant, locale, 'UTC');
    return {
      date: instant.toISOString().slice(0, 10),
      label: joinDay(parts.weekday, parts.day, locale),
    };
  });
}

/**
 * The compact form the app's booking cards use: `Mon 14 Dec · 4:30 PM` / `الاثنين 14 ديسمبر · 4:30 م`
 * (weekday, day, month, time; clinic zone, Latin digits). Notifications use it so they read like
 * My bookings and the assistant (issue MAW-39).
 */
export function shortTimeLabel(iso: string, locale: Locale, timeZone: string): string {
  const instant = new Date(iso);
  const part = (options: Intl.DateTimeFormatOptions) => format(instant, locale, timeZone, options);
  const time = part({ hour: 'numeric', minute: '2-digit', hour12: true });
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })} · ${time}`;
}
