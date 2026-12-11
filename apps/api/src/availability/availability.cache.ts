import { Injectable } from '@nestjs/common';

import { Clock } from '../common/time/clock';

import type { EngineDay } from './availability.engine';

/** How long a computed day is reused before it is recomputed. */
export const AVAILABILITY_CACHE_TTL_MS = 30_000;
/**
 * Upper bound on cached days. Dates come from the query string, so without a cap a client could
 * grow this map without limit (memory exhaustion); when it is full, expired entries are dropped
 * and, if that is not enough, the whole cache is cleared — it is only a cache.
 */
export const AVAILABILITY_CACHE_MAX_ENTRIES = 10_000;

interface Entry {
  day: EngineDay;
  expiresAt: number;
}

/**
 * Per-instance, in-memory cache of computed days, keyed by doctor and clinic-local date.
 *
 * Why only 30 s and per instance: the API runs as serverless functions, so instances neither
 * share memory nor live long. The cache absorbs bursts (the app polling the day picker, the agent
 * asking several times in one turn) without a shared store. Anything that changes a doctor's
 * slots in this instance calls `invalidateDoctor`; changes made by another instance show up
 * within the TTL, and the booking itself is re-checked against the database (MAW-14), so a stale
 * "free" slot can never be double-booked.
 */
@Injectable()
export class AvailabilityCache {
  private readonly doctors = new Map<string, Map<string, Entry>>();
  private size = 0;

  constructor(private readonly clock: Clock) {}

  get(doctorId: string, date: string): EngineDay | undefined {
    const days = this.doctors.get(doctorId);
    const entry = days?.get(date);
    if (!days || !entry) return undefined;
    if (entry.expiresAt <= this.clock.now().getTime()) {
      days.delete(date);
      this.size -= 1;
      return undefined;
    }
    return entry.day;
  }

  set(doctorId: string, day: EngineDay): void {
    if (this.size >= AVAILABILITY_CACHE_MAX_ENTRIES) this.evict();
    let days = this.doctors.get(doctorId);
    if (!days) {
      days = new Map();
      this.doctors.set(doctorId, days);
    }
    if (!days.has(day.date)) this.size += 1;
    days.set(day.date, { day, expiresAt: this.clock.now().getTime() + AVAILABILITY_CACHE_TTL_MS });
  }

  /** Drops every cached day of a doctor (hours, time off, visit length or bookings changed). */
  invalidateDoctor(doctorId: string): void {
    const days = this.doctors.get(doctorId);
    if (!days) return;
    this.size -= days.size;
    this.doctors.delete(doctorId);
  }

  private evict(): void {
    const now = this.clock.now().getTime();
    for (const [doctorId, days] of this.doctors) {
      for (const [date, entry] of days) {
        if (entry.expiresAt <= now) {
          days.delete(date);
          this.size -= 1;
        }
      }
      if (days.size === 0) this.doctors.delete(doctorId);
    }
    if (this.size >= AVAILABILITY_CACHE_MAX_ENTRIES) {
      this.doctors.clear();
      this.size = 0;
    }
  }
}
