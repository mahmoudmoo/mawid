import { Injectable, NotFoundException } from '@nestjs/common';

import {
  type AssistantTopic,
  type DoctorWeekStats,
  ErrorCode,
  type Overview,
  type OverviewQuery,
  formatIsoWeek,
  isoWeekStart,
} from '@mawid/shared';

import { requireClinicId } from '../auth/clinic-scope';
import { Clock } from '../common/time/clock';
import {
  addDays,
  formatLocalDate,
  type LocalDate,
  toIsoWithOffset,
  toZonedParts,
  zonedTimeToUtc,
} from '../common/time/zoned-time';
import { type StatusSourceCount, StatsRepository, type Window } from './stats.repository';

import type { AuthPrincipal } from '../auth/principal';

/** How long a computed answer is reused (the issue's "cached 60 s"). */
export const STATS_CACHE_TTL_MS = 60_000;
/** Upper bound on cached answers, so a long-lived instance cannot grow without limit. */
const CACHE_MAX_ENTRIES = 200;

const TOPIC_ORDER: readonly AssistantTopic[] = ['book', 'prices', 'reschedule', 'other'];

const percent = (part: number, whole: number, decimals = 0): number | null => {
  if (whole === 0) return null;
  const factor = 10 ** decimals;
  return Math.round((part / whole) * 100 * factor) / factor;
};

interface Tally {
  bookings: number;
  assistant: number;
  noShows: number;
  resolved: number;
}

/** Cancelled visits are not bookings of the week; "resolved" are those with an outcome. */
function tally(rows: StatusSourceCount[]): Tally {
  const result: Tally = { bookings: 0, assistant: 0, noShows: 0, resolved: 0 };
  for (const row of rows) {
    if (row.status === 'CANCELLED') continue;
    result.bookings += row.count;
    if (row.source === 'AGENT') result.assistant += row.count;
    if (row.status === 'NO_SHOW') result.noShows += row.count;
    if (row.status !== 'CONFIRMED') result.resolved += row.count;
  }
  return result;
}

/** UTC instants of the local days `[first, first + days)` in the clinic zone. */
function windowOf(first: LocalDate, days: number, timeZone: string): Window {
  return {
    startsAt: zonedTimeToUtc(first, 0, timeZone),
    endsAt: zonedTimeToUtc(addDays(first, days), 0, timeZone),
  };
}

/**
 * The clinic overview and the doctor's weekly card.
 *
 * Weeks are ISO weeks (Monday to Sunday) cut in the clinic's own time zone, never UTC: a visit at
 * 00:30 on Monday in Cairo belongs to that Monday. Window edges come from `zonedTimeToUtc`, so a
 * week that contains a DST change is 167 or 169 hours long and still holds the right visits.
 *
 * Caching: answers are kept in memory for 60 seconds per clinic (and week). The key always
 * includes the clinic taken from the token, so a cached answer can never be served to another
 * clinic; staleness is bounded by the TTL and is acceptable for a dashboard summary.
 */
@Injectable()
export class StatsService {
  private readonly cache = new Map<string, { expiresAt: number; value: unknown }>();

  constructor(
    private readonly repo: StatsRepository,
    private readonly clock: Clock,
  ) {}

  /** @throws NotFoundException when the admin's clinic no longer exists. */
  async overview(principal: AuthPrincipal, query: OverviewQuery): Promise<Overview> {
    const clinicId = requireClinicId(principal);
    return this.cached(`overview:${clinicId}:${query.week ?? 'current'}`, async () => {
      const timeZone = await this.repo.clinicTimeZone(clinicId);
      if (!timeZone) {
        throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Clinic not found' });
      }
      const now = this.clock.now();
      const today = toZonedParts(now, timeZone);
      const week = query.week ?? formatIsoWeek(today.year, today.month, today.day);
      const monday = isoWeekStart(week);
      const current = windowOf(monday, 7, timeZone);
      const previous = windowOf(addDays(monday, -7), 7, timeZone);
      const todayWindow = windowOf(today, 1, timeZone);

      const [rows, previousRows, doctors, perDay, todayRows, topics] = await Promise.all([
        this.repo.countByStatusAndSource({ clinicId }, current),
        this.repo.countByStatusAndSource({ clinicId }, previous),
        this.repo.countByDoctor(clinicId, current),
        this.repo.countPerLocalDay(clinicId, current, timeZone),
        this.repo.listToday(clinicId, todayWindow),
        this.repo.countTopics(clinicId, current),
      ]);

      const now7 = tally(rows);
      const before = tally(previousRows);
      const top = [...doctors].sort(
        (a, b) => b.bookings - a.bookings || a.nameEn.localeCompare(b.nameEn),
      )[0];
      const conversations = topics.reduce((sum, topic) => sum + topic.conversations, 0);

      return {
        week,
        weekStart: formatLocalDate(monday),
        weekEnd: formatLocalDate(addDays(monday, 6)),
        today: formatLocalDate(today),
        timeZone,
        bookings: {
          total: now7.bookings,
          previous: before.bookings,
          changePct:
            before.bookings === 0
              ? null
              : Math.round(((now7.bookings - before.bookings) / before.bookings) * 100),
        },
        assistant: { count: now7.assistant, sharePct: percent(now7.assistant, now7.bookings) },
        noShow: {
          ratePct: percent(now7.noShows, now7.resolved, 1),
          previousRatePct: percent(before.noShows, before.resolved, 1),
        },
        topDoctor: top ?? null,
        perDay: Array.from({ length: 7 }, (_, index) => {
          const date = formatLocalDate(addDays(monday, index));
          return { date, count: perDay.find((day) => day.date === date)?.count ?? 0 };
        }),
        todayBookings: todayRows.map((row) => ({
          id: row.id,
          startsAt: toIsoWithOffset(row.startsAt, timeZone),
          patientName: row.patientName ?? row.patient.fullName,
          doctor: row.doctor,
          source: row.source,
          status: row.status,
        })),
        topics: TOPIC_ORDER.map((topic) => {
          const count = topics.find((t) => t.topic === topic)?.conversations ?? 0;
          return {
            topic,
            conversations: count,
            sharePct: percent(count, conversations) ?? 0,
          };
        }),
        conversations,
      };
    });
  }

  /**
   * The signed-in doctor's current week. The doctor comes from the token, never the request.
   * @throws NotFoundException when the login is not linked to a doctor profile.
   */
  async doctorWeek(principal: AuthPrincipal): Promise<DoctorWeekStats> {
    return this.cached(`doctor:${principal.userId}`, async () => {
      const doctor = await this.repo.findDoctorByUser(principal.userId);
      if (!doctor) {
        throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Doctor not found' });
      }
      const { timeZone } = doctor.clinic;
      const today = toZonedParts(this.clock.now(), timeZone);
      const week = formatIsoWeek(today.year, today.month, today.day);
      const rows = await this.repo.countByStatusAndSource(
        { clinicId: doctor.clinicId, doctorId: doctor.id },
        windowOf(isoWeekStart(week), 7, timeZone),
      );
      const stats = tally(rows);
      return {
        week,
        bookings: stats.bookings,
        viaAssistant: stats.assistant,
        noShowPct: percent(stats.noShows, stats.resolved, 1),
      };
    });
  }

  private async cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
    const now = this.clock.now().getTime();
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > now) return hit.value as T;
    const value = await compute();
    if (this.cache.size >= CACHE_MAX_ENTRIES) {
      for (const [k, entry] of this.cache) if (entry.expiresAt <= now) this.cache.delete(k);
      if (this.cache.size >= CACHE_MAX_ENTRIES) this.cache.clear();
    }
    this.cache.set(key, { expiresAt: now + STATS_CACHE_TTL_MS, value });
    return value;
  }
}
