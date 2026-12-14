import { argon2id, hash } from 'argon2';

import {
  addDays,
  type LocalDate,
  toZonedParts,
  zonedTimeToUtc,
} from '../../src/common/time/zoned-time';
import {
  BOOKING_SLOT_MINUTES,
  DEMO_ADMIN,
  DEMO_CLINIC,
  DEMO_DOCTOR_USER,
  DEMO_DOCTORS,
  DEMO_PATIENTS,
  DEMO_SPECIALTIES,
  LINKED_DOCTOR_INDEX,
  OPEN_FROM_MINUTE,
  OPEN_TO_MINUTE,
  OPEN_WEEKDAYS,
  TIME_OFF_DOCTOR_INDEX,
} from './demo-data';

import type {
  BookingSource,
  BookingStatus,
  Prisma,
  PrismaClient,
} from '../../src/generated/prisma/client';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const SATURDAY = 6;
const SOURCES: readonly BookingSource[] = ['APP', 'AGENT', 'PHONE'];

export interface SeedDemoOptions {
  prisma: PrismaClient;
  /** Comes from `SEED_DEMO_PASSWORD`; never hard-coded. */
  password: string;
  /** Reference time for "the current week"; injectable for tests. */
  now?: Date;
}

export interface SeedDemoResult {
  created: boolean;
}

/** The Saturday that starts the clinic week containing `now` (clinic-local date). */
export function clinicWeekStart(now: Date, timeZone: string): LocalDate {
  const today = toZonedParts(now, timeZone);
  return addDays(today, -((today.weekday - SATURDAY + 7) % 7));
}

interface DemoBookingContext {
  clinicId: string;
  doctors: readonly { id: string; visitMinutes: number }[];
  patientIds: readonly string[];
  weekStart: LocalDate;
  now: Date;
}

/**
 * A deterministic spread of visits over the six open days of the current week: about half of
 * the slots filled, past visits marked attended (some no-shows), upcoming ones confirmed (a few
 * cancelled). At any one time each patient sees at most one doctor.
 */
export function demoBookings(context: DemoBookingContext): Prisma.BookingCreateManyInput[] {
  const { clinicId, doctors, patientIds, weekStart, now } = context;
  const bookings: Prisma.BookingCreateManyInput[] = [];

  OPEN_WEEKDAYS.forEach((_weekday, dayIndex) => {
    const date = addDays(weekStart, dayIndex);
    BOOKING_SLOT_MINUTES.forEach((minute, slotIndex) => {
      doctors.forEach((doctor, doctorIndex) => {
        if ((dayIndex + slotIndex + doctorIndex) % 2 !== 0) {
          return;
        }
        const n = bookings.length;
        const startsAt = zonedTimeToUtc(date, minute, DEMO_CLINIC.timeZone);
        const source = SOURCES[n % SOURCES.length] ?? 'APP';
        let status: BookingStatus;
        if (startsAt < now) {
          status = n % 7 === 4 ? 'NO_SHOW' : 'ATTENDED';
        } else {
          status = n % 5 === 3 ? 'CANCELLED' : 'CONFIRMED';
        }
        bookings.push({
          clinicId,
          doctorId: doctor.id,
          patientId:
            patientIds[(dayIndex * 3 + slotIndex * 5 + doctorIndex) % patientIds.length] ?? '',
          startsAt,
          endsAt: new Date(startsAt.getTime() + doctor.visitMinutes * MINUTE_MS),
          status,
          source,
          // Staff-entered phone bookings carry no client idempotency key.
          idempotencyKey: source === 'PHONE' ? null : `seed-${n}`,
          cancelledAt: status === 'CANCELLED' ? new Date(now.getTime() - DAY_MS) : null,
        });
      });
    });
  });
  return bookings;
}

/**
 * Seeds the Smile Care demo: specialties, the clinic, its five doctors with working hours and
 * one time-off block, the demo admin / doctor / patient logins (flagged `isDemo`, MAW-25) plus a few patients, and a
 * realistic week of bookings.
 *
 * Idempotent: specialties are upserted; if the demo admin already exists nothing else is
 * written, and everything else is written in one transaction so a failed run never leaves a
 * half-seeded clinic that a re-run would then skip.
 */
export async function seedDemo(options: SeedDemoOptions): Promise<SeedDemoResult> {
  const { prisma, password } = options;
  const now = options.now ?? new Date();

  for (const specialty of DEMO_SPECIALTIES) {
    await prisma.specialty.upsert({
      where: { key: specialty.key },
      create: specialty,
      update: {},
    });
  }

  const existing = await prisma.user.findUnique({ where: { email: DEMO_ADMIN.email } });
  if (existing) {
    return { created: false };
  }

  // Hashed once, outside the transaction (argon2 is deliberately slow).
  const passwordHash = await hash(password, { type: argon2id });
  const weekStart = clinicWeekStart(now, DEMO_CLINIC.timeZone);

  await prisma.$transaction(async (tx) => {
    const clinic = await tx.clinic.create({ data: DEMO_CLINIC });
    await tx.user.create({
      data: {
        ...DEMO_ADMIN,
        passwordHash,
        role: 'CLINIC_ADMIN',
        clinicId: clinic.id,
        isDemo: true,
      },
    });
    const doctorUser = await tx.user.create({
      data: {
        ...DEMO_DOCTOR_USER,
        passwordHash,
        role: 'DOCTOR',
        clinicId: clinic.id,
        isDemo: true,
      },
    });

    const patientIds: string[] = [];
    for (const [index, patient] of DEMO_PATIENTS.entries()) {
      // Only the first patient is a demo login; the rest have no password.
      const created = await tx.user.create({
        data: {
          ...patient,
          passwordHash: index === 0 ? passwordHash : null,
          role: 'PATIENT',
          isDemo: index === 0,
        },
      });
      patientIds.push(created.id);
    }

    // Next week's Sunday, the whole evening: visible in the dashboard, clear of this week's bookings.
    const timeOffDay = addDays(weekStart, 8);
    const timeOffBlock = {
      startsAt: zonedTimeToUtc(timeOffDay, OPEN_FROM_MINUTE, DEMO_CLINIC.timeZone),
      endsAt: zonedTimeToUtc(timeOffDay, OPEN_TO_MINUTE, DEMO_CLINIC.timeZone),
      reason: 'Dental conference',
    };

    const doctors = [];
    for (const [index, { specialty, ...doctor }] of DEMO_DOCTORS.entries()) {
      doctors.push(
        await tx.doctor.create({
          data: {
            ...doctor,
            clinic: { connect: { id: clinic.id } },
            specialty: { connect: { key: specialty } },
            ...(index === LINKED_DOCTOR_INDEX ? { user: { connect: { id: doctorUser.id } } } : {}),
            ...(index === TIME_OFF_DOCTOR_INDEX ? { timeOff: { create: timeOffBlock } } : {}),
            workingHours: {
              create: OPEN_WEEKDAYS.map((weekday) => ({
                weekday,
                startMinute: OPEN_FROM_MINUTE,
                endMinute: OPEN_TO_MINUTE,
              })),
            },
          },
        }),
      );
    }

    await tx.booking.createMany({
      data: demoBookings({ clinicId: clinic.id, doctors, patientIds, weekStart, now }),
    });
  });

  return { created: true };
}
