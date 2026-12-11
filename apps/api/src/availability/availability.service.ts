import { Injectable, NotFoundException } from '@nestjs/common';

import {
  AVAILABILITY_DEFAULT_DAYS,
  AVAILABILITY_SEARCH_DEFAULT_LIMIT,
  type AvailabilityQuery,
  type AvailabilitySearchQuery,
  type AvailabilitySearchResult,
  type DoctorAvailability,
  ErrorCode,
  hmToMinutes,
} from '@mawid/shared';

import { Clock } from '../common/time/clock';
import { addDays, formatLocalDate, type LocalDate, toZonedParts } from '../common/time/zoned-time';
import { AvailabilityCache } from './availability.cache';
import {
  computeDays,
  earliestFreeSlots,
  type EngineDay,
  type Interval,
  loadWindow,
} from './availability.engine';
import { AvailabilityRepository, type BookableDoctor } from './availability.repository';

import type { AuthPrincipal } from '../auth/principal';

/** What `slotStatus` needs to know about the doctor. */
export interface SlotDoctor {
  id: string;
  timeZone: string;
  visitMinutes: number;
}

export type SlotStatus = 'FREE' | 'TAKEN' | 'OUTSIDE_HOURS';

/** `2026-12-10` → local date. The query schema has already checked it is a real date. */
function parseLocalDate(value: string): LocalDate {
  const [year, month, day] = value.split('-').map(Number);
  return { year: year ?? 0, month: month ?? 0, day: day ?? 0 };
}

function today(timeZone: string, now: Date): LocalDate {
  const { year, month, day } = toZonedParts(now, timeZone);
  return { year, month, day };
}

/** Smallest window covering every doctor's load window. */
function union(windows: Interval[]): Interval {
  return {
    startsAt: new Date(Math.min(...windows.map((w) => w.startsAt.getTime()))),
    endsAt: new Date(Math.max(...windows.map((w) => w.endsAt.getTime()))),
  };
}

/**
 * "When is this doctor free?" — one answer for the app's day picker, the dashboard calendar and
 * the AI agent. The slot rules live in the pure engine (`availability.engine.ts`); this service
 * loads its inputs, applies the caller's scope, keeps the 30-second cache and shapes the answer.
 *
 * Scoping mirrors `GET /doctors/:id`: staff only ever see their own clinic's doctors (the clinic
 * comes from the token, so another clinic's doctor is a 404, not a 403 — ids cannot be probed);
 * patients see every bookable doctor. Doctors not accepting bookings are not found.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly repo: AvailabilityRepository,
    private readonly cache: AvailabilityCache,
    private readonly clock: Clock,
  ) {}

  /** @throws NotFoundException when the doctor is unknown, not bookable, or another clinic's. */
  async forDoctor(
    principal: AuthPrincipal,
    doctorId: string,
    query: AvailabilityQuery,
  ): Promise<DoctorAvailability> {
    const doctor = await this.repo.findBookable(doctorId, principal.clinicId ?? undefined);
    if (!doctor) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Doctor not found' });
    }
    const now = this.clock.now();
    const from = query.from ? parseLocalDate(query.from) : today(doctor.timeZone, now);
    const days = await this.daysOf(
      [doctor],
      () => from,
      query.days ?? AVAILABILITY_DEFAULT_DAYS,
      now,
    );
    return {
      doctorId: doctor.id,
      timeZone: doctor.timeZone,
      visitMinutes: doctor.visitMinutes,
      days: (days.get(doctor.id) ?? []).map((day) => ({
        date: day.date,
        closed: day.closed,
        slots: day.slots.map((slot) => ({
          startsAt: slot.startsAtIso,
          endsAt: slot.endsAtIso,
          available: slot.available,
        })),
      })),
    };
  }

  /**
   * The earliest free slots across bookable doctors, optionally of one specialty. `date`,
   * `after` and `before` are read on each doctor's clinic clock.
   */
  async search(
    principal: AuthPrincipal,
    query: AvailabilitySearchQuery,
  ): Promise<AvailabilitySearchResult> {
    const doctors = await this.repo.listBookable(principal.clinicId ?? undefined, query.specialty);
    const now = this.clock.now();
    const fromOf = (doctor: BookableDoctor) =>
      query.date ? parseLocalDate(query.date) : today(doctor.timeZone, now);
    const days = await this.daysOf(doctors, fromOf, query.days ?? 1, now);
    const found = earliestFreeSlots(
      doctors.map((doctor) => ({ doctor, days: days.get(doctor.id) ?? [] })),
      {
        afterMinute:
          query.after === undefined ? undefined : (hmToMinutes(query.after) ?? undefined),
        beforeMinute:
          query.before === undefined ? undefined : (hmToMinutes(query.before) ?? undefined),
      },
      query.limit ?? AVAILABILITY_SEARCH_DEFAULT_LIMIT,
    );
    return {
      slots: found.map(({ doctor, slot }) => ({
        doctor: {
          id: doctor.id,
          nameEn: doctor.nameEn,
          nameAr: doctor.nameAr,
          specialty: doctor.specialty,
          feeEgp: doctor.feeEgp,
        },
        startsAt: slot.startsAtIso,
        endsAt: slot.endsAtIso,
      })),
    };
  }

  /**
   * Is `startsAt` one of the doctor's slots, and is it free? Used by bookings to re-check a
   * requested time right before inserting it.
   *
   * Why not the cached days: the cache may be up to 30 s old (or come from another instance), and
   * a booking must never be accepted on a stale "free". This always reads the database and runs
   * the same engine as the day picker, so "a real slot" has exactly one definition. Lead time is
   * the caller's rule (patients and staff differ), so the engine runs with none here.
   *
   * - `OUTSIDE_HOURS`: no slot starts at that instant (closed day, outside the ranges, inside
   *   time off, off the visit grid, or already in the past).
   * - `TAKEN`: the slot exists but a CONFIRMED booking overlaps it.
   */
  async slotStatus(
    doctor: SlotDoctor,
    startsAt: Date,
    options: { excludeBookingId?: string } = {},
  ): Promise<SlotStatus> {
    const { year, month, day } = toZonedParts(startsAt, doctor.timeZone);
    const date = { year, month, day };
    const inputs = await this.repo.loadInputs(
      [doctor.id],
      loadWindow(date, 1),
      options.excludeBookingId,
    );
    const [computed] = computeDays(
      {
        timeZone: doctor.timeZone,
        visitMinutes: doctor.visitMinutes,
        hours: [],
        timeOff: [],
        bookings: [],
        ...inputs.get(doctor.id),
      },
      date,
      1,
      this.clock.now(),
      0,
    );
    const slot = computed?.slots.find((s) => s.startsAt.getTime() === startsAt.getTime());
    if (!slot) return 'OUTSIDE_HOURS';
    return slot.available ? 'FREE' : 'TAKEN';
  }

  /**
   * Computed days per doctor, from the cache when every requested day of a doctor is still
   * fresh; the rest are loaded together (three queries) and computed by the engine.
   */
  private async daysOf(
    doctors: BookableDoctor[],
    fromOf: (doctor: BookableDoctor) => LocalDate,
    count: number,
    now: Date,
  ): Promise<Map<string, EngineDay[]>> {
    const result = new Map<string, EngineDay[]>();
    const missing: BookableDoctor[] = [];
    for (const doctor of doctors) {
      const from = fromOf(doctor);
      const cached: EngineDay[] = [];
      for (let index = 0; index < count; index += 1) {
        const day = this.cache.get(doctor.id, formatLocalDate(addDays(from, index)));
        if (!day) break;
        cached.push(day);
      }
      if (cached.length === count) result.set(doctor.id, cached);
      else missing.push(doctor);
    }
    if (missing.length === 0) return result;

    const window = union(missing.map((doctor) => loadWindow(fromOf(doctor), count)));
    const inputs = await this.repo.loadInputs(
      missing.map((doctor) => doctor.id),
      window,
    );
    for (const doctor of missing) {
      const days = computeDays(
        {
          timeZone: doctor.timeZone,
          visitMinutes: doctor.visitMinutes,
          hours: [],
          timeOff: [],
          bookings: [],
          ...inputs.get(doctor.id),
        },
        fromOf(doctor),
        count,
        now,
      );
      days.forEach((day) => {
        this.cache.set(doctor.id, day);
      });
      result.set(doctor.id, days);
    }
    return result;
  }
}
