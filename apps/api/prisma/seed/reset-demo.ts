import { addDays, zonedTimeToUtc } from '../../src/common/time/zoned-time';
import {
  DEMO_ADMIN,
  DEMO_CLINIC,
  DEMO_DOCTOR_USER,
  DEMO_DOCTORS,
  DEMO_PATIENTS,
  OPEN_FROM_MINUTE,
  OPEN_TO_MINUTE,
  TIME_OFF_DOCTOR_INDEX,
} from './demo-data';
import { clinicWeekStart, demoBookings } from './seed-demo';

import type { PrismaClient } from '../../src/generated/prisma/client';

export interface ResetDemoOptions {
  prisma: PrismaClient;
  /** Reference time for "the current week"; injectable for tests. */
  now?: Date;
}

export interface ResetDemoResult {
  /** False when the database holds no demo clinic (run `pnpm db:seed` first). */
  reset: boolean;
  bookings: number;
}

const DEMO_LOGINS = [DEMO_ADMIN, DEMO_DOCTOR_USER, DEMO_PATIENTS[0]] as const;

/**
 * Puts the demo clinic back to its fresh state (the nightly job, MAW-25): bookings, time off,
 * assistant conversations, notifications and sessions are wiped and the realistic week is
 * re-created around `now`; the three demo logins get their seed profile back and are re-flagged
 * `isDemo`. Doctors, specialties and the clinic row itself are kept, so ids stay stable.
 *
 * Scope: only rows reachable from the demo clinic (found through the demo admin) are touched —
 * never another clinic's data. Runs in one transaction, so a failure leaves yesterday's state.
 */
export async function resetDemo(options: ResetDemoOptions): Promise<ResetDemoResult> {
  const { prisma } = options;
  const now = options.now ?? new Date();

  const admin = await prisma.user.findUnique({
    where: { email: DEMO_ADMIN.email },
    select: { clinicId: true },
  });
  const clinicId = admin?.clinicId;
  if (!clinicId) {
    return { reset: false, bookings: 0 };
  }

  const weekStart = clinicWeekStart(now, DEMO_CLINIC.timeZone);
  const timeOffDay = addDays(weekStart, 8);

  const bookings = await prisma.$transaction(async (tx) => {
    // Everyone who held a visit here loses the notifications about it (they point at deleted rows).
    const involved = await tx.booking.findMany({
      where: { clinicId },
      distinct: ['patientId'],
      select: { patientId: true },
    });
    const demoLogins = await tx.user.findMany({
      where: { email: { in: DEMO_LOGINS.map((login) => login.email) } },
      select: { id: true },
    });
    const userIds = [...involved.map((b) => b.patientId), ...demoLogins.map((u) => u.id)];

    await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
    // Cascades to messages, tool calls and pending actions.
    await tx.agentConversation.deleteMany({ where: { clinicId } });
    await tx.booking.deleteMany({ where: { clinicId } });
    await tx.timeOff.deleteMany({ where: { doctor: { clinicId } } });
    // A fresh start also means signed out: refresh tokens of the shared logins are dropped.
    await tx.refreshToken.deleteMany({ where: { userId: { in: demoLogins.map((u) => u.id) } } });

    for (const login of DEMO_LOGINS) {
      await tx.user.update({
        where: { email: login.email },
        data: {
          fullName: login.fullName,
          phone: 'phone' in login ? login.phone : null,
          locale: login.locale,
          isDemo: true,
        },
      });
    }

    const rowsOfDoctors = await tx.doctor.findMany({
      where: { clinicId },
      select: { id: true, nameEn: true, visitMinutes: true },
    });
    // The seed's order (not creation time, which ties inside one transaction) keeps the spread stable.
    const doctors = DEMO_DOCTORS.flatMap(
      (demo) => rowsOfDoctors.find((row) => row.nameEn === demo.nameEn) ?? [],
    );
    const timeOffDoctor = doctors.find(
      (doctor) => doctor.nameEn === DEMO_DOCTORS.at(TIME_OFF_DOCTOR_INDEX)?.nameEn,
    );
    if (timeOffDoctor) {
      await tx.timeOff.create({
        data: {
          doctorId: timeOffDoctor.id,
          startsAt: zonedTimeToUtc(timeOffDay, OPEN_FROM_MINUTE, DEMO_CLINIC.timeZone),
          endsAt: zonedTimeToUtc(timeOffDay, OPEN_TO_MINUTE, DEMO_CLINIC.timeZone),
          reason: 'Dental conference',
        },
      });
    }

    const patients = await tx.user.findMany({
      where: { email: { in: DEMO_PATIENTS.map((patient) => patient.email) } },
      select: { id: true, email: true },
    });
    // Keep the seed's order so the booking spread is the same as on a fresh seed.
    const patientIds = DEMO_PATIENTS.flatMap(
      (patient) => patients.find((row) => row.email === patient.email)?.id ?? [],
    );
    if (doctors.length === 0 || patientIds.length === 0) {
      return 0;
    }

    const rows = demoBookings({ clinicId, doctors, patientIds, weekStart, now });
    await tx.booking.createMany({ data: rows });
    return rows.length;
  });

  return { reset: true, bookings };
}
