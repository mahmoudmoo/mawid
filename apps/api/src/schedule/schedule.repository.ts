import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { type NotificationDraft } from '../notifications/notification-content';

/** The doctor a schedule request acts on, plus the zone its wall-clock hours are written in. */
export interface ScheduleTarget {
  doctorId: string;
  timeZone: string;
}

export interface HoursRow {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface TimeOffRecord {
  id: string;
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
}

export interface AffectedBookingRecord {
  id: string;
  code: string;
  patientId: string;
  startsAt: Date;
  endsAt: Date;
  doctor: { nameEn: string; nameAr: string };
}

export interface NewTimeOff {
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
}

const TARGET_SELECT = { id: true, clinic: { select: { timeZone: true } } } as const;
const TIME_OFF_SELECT = { id: true, startsAt: true, endsAt: true, reason: true } as const;

/** Database access for working hours and time off (module pattern: the only Prisma layer). */
@Injectable()
export class ScheduleRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** A doctor of `clinicId`; another clinic's doctor is simply not found. */
  async findTargetInClinic(doctorId: string, clinicId: string): Promise<ScheduleTarget | null> {
    const doctor = await this.prisma.doctor.findFirst({
      where: { id: doctorId, clinicId },
      select: TARGET_SELECT,
    });
    return doctor ? { doctorId: doctor.id, timeZone: doctor.clinic.timeZone } : null;
  }

  /** The profile linked to the signed-in doctor's account. */
  async findTargetByUser(userId: string): Promise<ScheduleTarget | null> {
    const doctor = await this.prisma.doctor.findUnique({
      where: { userId },
      select: TARGET_SELECT,
    });
    return doctor ? { doctorId: doctor.id, timeZone: doctor.clinic.timeZone } : null;
  }

  listHours(doctorId: string): Promise<HoursRow[]> {
    return this.prisma.workingHours.findMany({
      where: { doctorId },
      select: { weekday: true, startMinute: true, endMinute: true },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
    });
  }

  /** Replaces the whole week atomically, so a failure never leaves a half-written schedule. */
  async replaceHours(doctorId: string, rows: HoursRow[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.workingHours.deleteMany({ where: { doctorId } }),
      this.prisma.workingHours.createMany({ data: rows.map((row) => ({ doctorId, ...row })) }),
    ]);
  }

  /** Blocks that have not ended yet, soonest first. */
  listTimeOff(doctorId: string, endsAfter: Date): Promise<TimeOffRecord[]> {
    return this.prisma.timeOff.findMany({
      where: { doctorId, endsAt: { gt: endsAfter } },
      select: TIME_OFF_SELECT,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Creates the block and flags the doctor's CONFIRMED bookings that overlap it
   * (`needsReschedule`), in one transaction so the two never disagree. Overlap is the half-open
   * test `booking.start < block.end AND booking.end > block.start`, so a visit that ends exactly
   * when the block starts is untouched.
   *
   * The patients' notifications (`notify`) are written in the same transaction: a booking is never
   * flagged without its patient being told, and never told without being flagged. Phone bookings
   * belong to a lightweight record nobody can sign in as, so they get no notification.
   */
  createTimeOff(
    doctorId: string,
    input: NewTimeOff,
    notify: (booking: AffectedBookingRecord) => NotificationDraft,
  ): Promise<{ timeOff: TimeOffRecord; affected: AffectedBookingRecord[] }> {
    return this.prisma.$transaction(async (tx) => {
      const timeOff = await tx.timeOff.create({
        data: { doctorId, ...input },
        select: TIME_OFF_SELECT,
      });
      const affected = await tx.booking.findMany({
        where: {
          doctorId,
          status: 'CONFIRMED',
          startsAt: { lt: input.endsAt },
          endsAt: { gt: input.startsAt },
        },
        select: {
          id: true,
          code: true,
          patientId: true,
          source: true,
          startsAt: true,
          endsAt: true,
          doctor: { select: { nameEn: true, nameAr: true } },
        },
        orderBy: { startsAt: 'asc' },
      });
      if (affected.length > 0) {
        await tx.booking.updateMany({
          where: { id: { in: affected.map((booking) => booking.id) } },
          data: { needsReschedule: true },
        });
        const drafts = affected.filter((booking) => booking.source !== 'PHONE').map(notify);
        if (drafts.length > 0) {
          await tx.notification.createMany({
            data: drafts.map((draft) => ({ ...draft, payload: draft.payload })),
          });
        }
      }
      return { timeOff, affected };
    });
  }

  /** @returns whether a block of this doctor was deleted (the doctor is part of the `WHERE`). */
  async deleteTimeOff(doctorId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.timeOff.deleteMany({ where: { id, doctorId } });
    return count === 1;
  }
}
