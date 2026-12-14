import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import {
  type CreatedTimeOff,
  type CreateTimeOffInput,
  ErrorCode,
  hmToMinutes,
  minutesToHm,
  type ReplaceHoursInput,
  TIME_OFF_MAX_DAYS_AHEAD,
  type TimeOff,
  type TimeOffDays,
  type WorkingHours,
} from '@mawid/shared';

import { AvailabilityCache } from '../availability/availability.cache';
import {
  addDays,
  formatLocalDate,
  formatOffset,
  toIsoWithOffset,
  toZonedParts,
  utcOffsetMs,
  zonedTimeToUtc,
} from '../common/time/zoned-time';
import { needsRescheduleNotification } from '../notifications/notification-content';
import {
  type HoursRow,
  ScheduleRepository,
  type ScheduleTarget,
  type TimeOffRecord,
} from './schedule.repository';

import type { AuthPrincipal } from '../auth/principal';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOON = 12 * 60;

function notFound(what: string): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: `${what} not found` });
}

function invalid(path: string, message: string): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.VALIDATION_ERROR,
    message: 'Invalid request',
    details: [{ path, message }],
  });
}

function toWorkingHours(rows: HoursRow[]): WorkingHours {
  return rows.map((row) => ({
    weekday: row.weekday,
    start: minutesToHm(row.startMinute),
    end: minutesToHm(row.endMinute),
  }));
}

function toTimeOff(record: TimeOffRecord, timeZone: string): TimeOff {
  return {
    id: record.id,
    startsAt: toIsoWithOffset(record.startsAt, timeZone),
    endsAt: toIsoWithOffset(record.endsAt, timeZone),
    reason: record.reason,
  };
}

/**
 * Working hours and time off. Every method acts on a `ScheduleTarget` resolved from the token
 * (`adminTarget` / `ownTarget`), never from a client-supplied doctor id alone: an admin's id is
 * checked against their clinic, a doctor's own profile comes from their account. Another clinic's
 * doctor, or another doctor's block, is reported as 404 so ids cannot be probed.
 *
 * Hours are clinic-local wall clock (minutes since midnight); time off is an instant. Instants are
 * answered in the clinic's offset so web and app show identical times.
 */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly schedule: ScheduleRepository,
    private readonly availability: AvailabilityCache,
  ) {}

  /** @throws NotFoundException when the doctor is not in the admin's clinic. */
  async adminTarget(clinicId: string, doctorId: string): Promise<ScheduleTarget> {
    const target = await this.schedule.findTargetInClinic(doctorId, clinicId);
    if (!target) throw notFound('Doctor');
    return target;
  }

  /** @throws NotFoundException when the signed-in doctor has no linked profile. */
  async ownTarget(principal: AuthPrincipal): Promise<ScheduleTarget> {
    const target = await this.schedule.findTargetByUser(principal.userId);
    if (!target) throw notFound('Doctor profile');
    return target;
  }

  async getHours(target: ScheduleTarget): Promise<WorkingHours> {
    return toWorkingHours(await this.schedule.listHours(target.doctorId));
  }

  async replaceHours(target: ScheduleTarget, input: ReplaceHoursInput): Promise<WorkingHours> {
    const rows = input.map((range) => ({
      weekday: range.weekday,
      startMinute: hmToMinutes(range.start) ?? 0,
      endMinute: hmToMinutes(range.end) ?? 0,
    }));
    await this.schedule.replaceHours(target.doctorId, rows);
    this.availability.invalidateDoctor(target.doctorId);
    return this.getHours(target);
  }

  /** Upcoming blocks (those that have not ended yet). */
  async listTimeOff(target: ScheduleTarget): Promise<TimeOff[]> {
    const records = await this.schedule.listTimeOff(target.doctorId, new Date());
    return records.map((record) => toTimeOff(record, target.timeZone));
  }

  /**
   * Blocks a period. Overlapping CONFIRMED bookings are allowed but flagged `needsReschedule`
   * and listed in the answer; each patient gets an in-app notification in the same transaction.
   *
   * @throws BadRequestException (`VALIDATION_ERROR`) when the block already ended or starts or
   * ends more than 60 days from now.
   */
  async createTimeOff(target: ScheduleTarget, input: CreateTimeOffInput): Promise<CreatedTimeOff> {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const now = Date.now();
    if (endsAt.getTime() <= now) throw invalid('endsAt', 'timeOffInPast');
    const horizon = now + TIME_OFF_MAX_DAYS_AHEAD * DAY_MS;
    if (startsAt.getTime() > horizon || endsAt.getTime() > horizon) {
      throw invalid('endsAt', 'timeOffTooFarAhead');
    }

    const { timeOff, affected } = await this.schedule.createTimeOff(
      target.doctorId,
      {
        startsAt,
        endsAt,
        reason: input.reason && input.reason.length > 0 ? input.reason : null,
      },
      (booking) => needsRescheduleNotification(booking, target.timeZone),
    );
    this.availability.invalidateDoctor(target.doctorId);
    return {
      ...toTimeOff(timeOff, target.timeZone),
      affectedBookings: affected.map((booking) => ({
        id: booking.id,
        code: booking.code,
        startsAt: toIsoWithOffset(booking.startsAt, target.timeZone),
        endsAt: toIsoWithOffset(booking.endsAt, target.timeZone),
      })),
    };
  }

  /** @throws NotFoundException when the block is not this doctor's. */
  async deleteTimeOff(target: ScheduleTarget, timeOffId: string): Promise<void> {
    if (!(await this.schedule.deleteTimeOff(target.doctorId, timeOffId))) {
      throw notFound('Time off');
    }
    this.availability.invalidateDoctor(target.doctorId);
  }

  /**
   * The next 60 clinic-local days with the clinic's UTC offset on each, so a client can build
   * `startsAt`/`endsAt` (`${date}T${HH:MM}:00${offset}`) without any time-zone logic of its own.
   * The offset is taken at noon, which is DST-safe except for the hour of a transition itself.
   */
  async timeOffDays(target: ScheduleTarget): Promise<TimeOffDays> {
    const openWeekdays = new Set(
      (await this.schedule.listHours(target.doctorId)).map((r) => r.weekday),
    );
    const today = toZonedParts(new Date(), target.timeZone);
    const days = Array.from({ length: TIME_OFF_MAX_DAYS_AHEAD }, (_, index) => {
      const date = addDays(today, index);
      const weekday = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
      const noon = zonedTimeToUtc(date, NOON, target.timeZone);
      return {
        date: formatLocalDate(date),
        weekday,
        offset: formatOffset(utcOffsetMs(noon, target.timeZone)),
        open: openWeekdays.has(weekday),
      };
    });
    return { timeZone: target.timeZone, days };
  }
}
