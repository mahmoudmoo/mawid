import type { WorkingHours } from '@mawid/shared';

import { formatHm, weekdayName, type MeridiemLabels } from './format';

/** The week as the clinic reads it: Saturday first (Egypt's working week). */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5] as const;

export interface HoursSummaryLine {
  days: string;
  ranges: string;
}

/** Splits weekdays (already in week order) into runs of consecutive days. */
function dayRuns(days: readonly number[]): number[][] {
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    const previous = run?.at(-1);
    const consecutive =
      previous !== undefined &&
      WEEK_ORDER.indexOf(day as (typeof WEEK_ORDER)[number]) ===
        WEEK_ORDER.indexOf(previous as (typeof WEEK_ORDER)[number]) + 1;
    if (run && consecutive) run.push(day);
    else runs.push([day]);
  }
  return runs;
}

/**
 * One line per distinct set of ranges: days that share the same hours are grouped
 * ("Sat, Sun · 4:00 PM – 8:00 PM"), as in the dashboard design.
 */
export function summarizeHours(
  hours: WorkingHours,
  locale: string,
  labels: MeridiemLabels,
): HoursSummaryLine[] {
  const groups = new Map<string, { days: number[]; ranges: string }>();
  for (const weekday of WEEK_ORDER) {
    const ofDay = hours.filter((range) => range.weekday === weekday);
    if (ofDay.length === 0) continue;
    const ranges = ofDay
      .map((range) => `${formatHm(range.start, labels)} – ${formatHm(range.end, labels)}`)
      .join(' · ');
    const group = groups.get(ranges) ?? { days: [], ranges };
    group.days.push(weekday);
    groups.set(ranges, group);
  }
  const separator = locale === 'ar' ? '، ' : ', ';
  const short = (day: number) => weekdayName(day, locale, 'short');
  return [...groups.values()].map((group) => ({
    days: dayRuns(group.days)
      .map((run) =>
        run.length >= 3
          ? `${short(run[0] ?? 0)}–${short(run.at(-1) ?? 0)}`
          : run.map(short).join(separator),
      )
      .join(separator),
    ranges: group.ranges,
  }));
}
