import type { WorkingHours } from '@mawid/shared';

import { formatHm, weekdayName, type MeridiemLabels } from './format';

/** The week as the clinic reads it: Saturday first (Egypt's working week). */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5] as const;

export interface HoursSummaryLine {
  days: string;
  ranges: string;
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
  return [...groups.values()].map((group) => ({
    days: group.days
      .map((day) => weekdayName(day, locale, 'short'))
      .join(locale === 'ar' ? '، ' : ', '),
    ranges: group.ranges,
  }));
}
