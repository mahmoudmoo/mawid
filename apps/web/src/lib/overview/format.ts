/**
 * Formatting of the overview. Digits are always Latin (`-u-nu-latn`), like the rest of the
 * dashboard, so a time reads the same in the calendar and here. Dates arrive as clinic-local
 * wall-clock values, so they are formatted in UTC to keep them from shifting with the browser.
 */
function intlFor(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(`${locale}-u-nu-latn`, { ...options, timeZone: 'UTC' });
}

/** `4:00 PM` / `4:00 م` from `2026-12-09T16:00:00+02:00` (the clock part is the clinic's). */
export function clockLabel(iso: string, locale: string): string {
  const [hours = 0, minutes = 0] = iso.slice(11, 16).split(':').map(Number);
  return intlFor(locale, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(Date.UTC(1970, 0, 1, hours, minutes)),
  );
}

const atNoonUtc = (date: string) => new Date(`${date}T12:00:00Z`);

/** `Wednesday 9 Dec` for the subtitle. */
export function longDateLabel(date: string, locale: string): string {
  return intlFor(locale, { weekday: 'long', day: 'numeric', month: 'short' }).format(
    atNoonUtc(date),
  );
}

/** `Mon` under a bar. */
export function weekdayLabel(date: string, locale: string): string {
  return intlFor(locale, { weekday: 'short' }).format(atNoonUtc(date));
}

/** `54%`, `4.2%`; null (nothing to divide) is an em dash. */
export function percentLabel(value: number | null, locale: string): string {
  if (value === null) return '—';
  return new Intl.NumberFormat(`${locale}-u-nu-latn`, {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value / 100);
}

export function numberLabel(value: number, locale: string): string {
  return new Intl.NumberFormat(`${locale}-u-nu-latn`).format(value);
}
