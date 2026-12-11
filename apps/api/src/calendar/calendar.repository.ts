import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

import type { Interval, WeeklyRange } from '../availability/availability.engine';

const CALENDAR_DOCTOR_SELECT = {
  id: true,
  nameEn: true,
  nameAr: true,
  visitMinutes: true,
  specialty: { select: { key: true, nameEn: true, nameAr: true } },
  clinic: { select: { timeZone: true } },
  workingHours: { select: { weekday: true, startMinute: true, endMinute: true } },
} satisfies Prisma.DoctorSelect;

type CalendarDoctorRow = Prisma.DoctorGetPayload<{ select: typeof CALENDAR_DOCTOR_SELECT }>;

/** A doctor column of the calendar with the weekly hours the grid is laid from. */
export interface CalendarDoctorRecord {
  id: string;
  nameEn: string;
  nameAr: string;
  visitMinutes: number;
  specialty: { key: string; nameEn: string; nameAr: string };
  timeZone: string;
  hours: WeeklyRange[];
}

export interface TimeOffRecord extends Interval {
  doctorId: string;
  reason: string | null;
}

function toRecord({ clinic, workingHours, ...doctor }: CalendarDoctorRow): CalendarDoctorRecord {
  return { ...doctor, timeZone: clinic.timeZone, hours: workingHours };
}

/** Database access of the clinic calendar (module pattern: the only Prisma layer). */
@Injectable()
export class CalendarRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The clinic's doctors that take bookings, in a stable order (the grid's column order). */
  async listColumns(clinicId: string): Promise<CalendarDoctorRecord[]> {
    const rows = await this.prisma.doctor.findMany({
      where: { clinicId, acceptingBookings: true },
      select: CALENDAR_DOCTOR_SELECT,
      orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toRecord);
  }

  /** Time off of the given doctors that touches `window`, with the admin's reason. */
  listTimeOff(doctorIds: string[], window: Interval): Promise<TimeOffRecord[]> {
    if (doctorIds.length === 0) return Promise.resolve([]);
    return this.prisma.timeOff.findMany({
      where: {
        doctorId: { in: doctorIds },
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      },
      select: { doctorId: true, startsAt: true, endsAt: true, reason: true },
      orderBy: { startsAt: 'asc' },
    });
  }

  async clinicTimeZone(clinicId: string): Promise<string | null> {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { timeZone: true },
    });
    return clinic?.timeZone ?? null;
  }
}
