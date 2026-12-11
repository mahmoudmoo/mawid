import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

import type { Interval, WeeklyRange } from './availability.engine';

const BOOKABLE_DOCTOR_SELECT = {
  id: true,
  nameEn: true,
  nameAr: true,
  feeEgp: true,
  visitMinutes: true,
  specialty: { select: { key: true, nameEn: true, nameAr: true } },
  clinic: { select: { timeZone: true } },
} satisfies Prisma.DoctorSelect;

type BookableDoctorRow = Prisma.DoctorGetPayload<{ select: typeof BOOKABLE_DOCTOR_SELECT }>;

/** A doctor that accepts bookings, with what the engine and the search answer need. */
export interface BookableDoctor {
  id: string;
  nameEn: string;
  nameAr: string;
  feeEgp: number;
  visitMinutes: number;
  specialty: { key: string; nameEn: string; nameAr: string };
  timeZone: string;
}

/** Everything that shapes a doctor's slots inside a load window. */
export interface ScheduleInputs {
  hours: WeeklyRange[];
  timeOff: Interval[];
  bookings: Interval[];
}

function toBookable({ clinic, ...doctor }: BookableDoctorRow): BookableDoctor {
  return { ...doctor, timeZone: clinic.timeZone };
}

/** `clinicId` undefined = every clinic (patients); otherwise that clinic only (staff). */
const clinicFilter = (clinicId: string | undefined) => (clinicId === undefined ? {} : { clinicId });

/** Database access for availability (module pattern: the only Prisma layer). */
@Injectable()
export class AvailabilityRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findBookable(id: string, clinicId: string | undefined): Promise<BookableDoctor | null> {
    const row = await this.prisma.doctor.findFirst({
      where: { id, acceptingBookings: true, ...clinicFilter(clinicId) },
      select: BOOKABLE_DOCTOR_SELECT,
    });
    return row ? toBookable(row) : null;
  }

  async listBookable(
    clinicId: string | undefined,
    specialtyKey: string | undefined,
  ): Promise<BookableDoctor[]> {
    const rows = await this.prisma.doctor.findMany({
      where: {
        acceptingBookings: true,
        ...clinicFilter(clinicId),
        ...(specialtyKey === undefined ? {} : { specialty: { key: specialtyKey } }),
      },
      select: BOOKABLE_DOCTOR_SELECT,
      orderBy: { id: 'asc' },
    });
    return rows.map(toBookable);
  }

  /**
   * Hours, time off and CONFIRMED bookings of several doctors that touch `window`, in three
   * queries whatever the number of doctors (no N+1 when the agent searches a whole specialty).
   * `excludeBookingId` leaves one booking out (a reschedule may move into its own old slot).
   */
  async loadInputs(
    doctorIds: string[],
    window: Interval,
    excludeBookingId?: string,
  ): Promise<Map<string, ScheduleInputs>> {
    const inputs = new Map<string, ScheduleInputs>(
      doctorIds.map((id) => [id, { hours: [], timeOff: [], bookings: [] }]),
    );
    if (doctorIds.length === 0) return inputs;
    const overlapping = {
      startsAt: { lt: window.endsAt },
      endsAt: { gt: window.startsAt },
    };
    const [hours, timeOff, bookings] = await Promise.all([
      this.prisma.workingHours.findMany({
        where: { doctorId: { in: doctorIds } },
        select: { doctorId: true, weekday: true, startMinute: true, endMinute: true },
      }),
      this.prisma.timeOff.findMany({
        where: { doctorId: { in: doctorIds }, ...overlapping },
        select: { doctorId: true, startsAt: true, endsAt: true },
      }),
      this.prisma.booking.findMany({
        where: {
          doctorId: { in: doctorIds },
          status: 'CONFIRMED',
          ...overlapping,
          ...(excludeBookingId === undefined ? {} : { id: { not: excludeBookingId } }),
        },
        select: { doctorId: true, startsAt: true, endsAt: true },
      }),
    ]);
    for (const { doctorId, ...range } of hours) inputs.get(doctorId)?.hours.push(range);
    for (const { doctorId, ...block } of timeOff) inputs.get(doctorId)?.timeOff.push(block);
    for (const { doctorId, ...booking } of bookings) inputs.get(doctorId)?.bookings.push(booking);
    return inputs;
  }
}
