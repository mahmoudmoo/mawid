const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** "12 min ago" / "منذ ١٢ دقيقة": coarse on purpose, an audit list needs "roughly when". */
export function relativeTime(iso: string, now: Date, locale: string): string {
  const age = Math.max(0, now.getTime() - new Date(iso).getTime());
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (age < HOUR_MS) return formatter.format(-Math.floor(age / MINUTE_MS), 'minute');
  if (age < DAY_MS) return formatter.format(-Math.floor(age / HOUR_MS), 'hour');
  return formatter.format(-Math.floor(age / DAY_MS), 'day');
}

function show(value: unknown): string {
  // JSON.stringify yields undefined only for values JSON cannot hold; args come from JSON, so never.
  return JSON.stringify(value);
}

/**
 * `search_doctors(specialty: "dent")`: the tool call as one line of plain text. Values are
 * JSON-encoded, so stored text can never become markup; React renders the result as text.
 */
export function toolCallLine(name: string, args: Record<string, unknown>): string {
  const list = Object.entries(args)
    .map(([key, value]) => `${key}: ${show(value)}`)
    .join(', ');
  return `${name}(${list})`;
}
