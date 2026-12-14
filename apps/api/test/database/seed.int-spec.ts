import { verify } from 'argon2';

import {
  DEMO_ADMIN,
  DEMO_CLINIC,
  DEMO_DOCTOR_USER,
  DEMO_DOCTORS,
  DEMO_PATIENTS,
} from '../../prisma/seed/demo-data';
import { clinicWeekStart, seedDemo } from '../../prisma/seed/seed-demo';
import { toZonedParts } from '../../src/common/time/zoned-time';
import { useTestDatabase } from '../db';

// Generated per run: proves the password comes from the caller, not from the code.
const PASSWORD = `test-${Math.random().toString(36).slice(2)}-pw`;
// Wednesday 9 Dec 2026, 17:00 in Cairo: the clinic week runs Sat 5 – Thu 10 Dec.
const NOW = new Date('2026-12-09T15:00:00Z');

describe('seedDemo (integration)', () => {
  const db = useTestDatabase();
  const run = (): ReturnType<typeof seedDemo> =>
    seedDemo({ prisma: db.prisma, password: PASSWORD, now: NOW });

  const counts = async (): Promise<number[]> =>
    Promise.all([
      db.prisma.clinic.count(),
      db.prisma.specialty.count(),
      db.prisma.user.count(),
      db.prisma.doctor.count(),
      db.prisma.workingHours.count(),
      db.prisma.timeOff.count(),
      db.prisma.booking.count(),
    ]);

  it('seeds the Smile Care clinic, specialties and the five prototype doctors', async () => {
    await expect(run()).resolves.toEqual({ created: true });

    const clinic = await db.prisma.clinic.findFirstOrThrow({
      include: { doctors: { include: { specialty: true, workingHours: true } } },
    });
    expect(clinic).toMatchObject({ name: 'Smile Care Clinic', nameAr: 'عيادة سمايل كير' });
    expect(clinic.timeZone).toBe('Africa/Cairo');
    await expect(db.prisma.specialty.count()).resolves.toBe(4);

    const { doctors } = clinic;
    expect(doctors.map((doctor) => doctor.nameEn).sort()).toEqual(
      DEMO_DOCTORS.map((doctor) => doctor.nameEn).sort(),
    );
    for (const doctor of doctors) {
      expect(doctor.nameAr).toMatch(/^د\. /);
      expect(doctor.feeEgp).toBeGreaterThanOrEqual(300);
      expect(doctor.feeEgp).toBeLessThanOrEqual(450);
      // Saturday–Thursday 16:00–20:00, Friday (5) closed.
      expect(doctor.workingHours.map((hours) => hours.weekday).sort()).toEqual([0, 1, 2, 3, 4, 6]);
      expect(
        doctor.workingHours.every((hours) => hours.startMinute === 960 && hours.endMinute === 1200),
      ).toBe(true);
    }
    await expect(db.prisma.timeOff.count()).resolves.toBe(1);
  });

  it('creates the demo logins with argon2id hashes of the given password', async () => {
    await run();

    const admin = await db.prisma.user.findUniqueOrThrow({ where: { email: DEMO_ADMIN.email } });
    const doctorUser = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_DOCTOR_USER.email },
      include: { doctor: true },
    });
    const patient = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_PATIENTS[0].email },
    });

    expect(admin.role).toBe('CLINIC_ADMIN');
    expect(doctorUser.role).toBe('DOCTOR');
    expect(doctorUser.doctor?.nameEn).toBe('Dr. Ahmed Samir');
    expect(patient).toMatchObject({ role: 'PATIENT', fullName: 'Youssef Ali', clinicId: null });
    for (const user of [admin, doctorUser, patient]) {
      expect(user.passwordHash?.startsWith('$argon2id$')).toBe(true);
      await expect(verify(user.passwordHash ?? '', PASSWORD)).resolves.toBe(true);
    }
  });

  it('flags exactly the three demo logins as demo accounts', async () => {
    await run();

    const demo = await db.prisma.user.findMany({
      where: { isDemo: true },
      select: { email: true },
    });

    expect(demo.map((user) => user.email).sort()).toEqual(
      [DEMO_ADMIN.email, DEMO_DOCTOR_USER.email, DEMO_PATIENTS[0].email].sort(),
    );
  });

  it('spreads bookings over the open days of the current clinic week', async () => {
    await run();
    const bookings = await db.prisma.booking.findMany();
    const weekStart = clinicWeekStart(NOW, DEMO_CLINIC.timeZone);

    expect(weekStart).toEqual({ year: 2026, month: 12, day: 5 });
    expect(bookings.length).toBeGreaterThanOrEqual(30);
    for (const booking of bookings) {
      const local = toZonedParts(booking.startsAt, DEMO_CLINIC.timeZone);
      expect(local).toMatchObject({ year: 2026, month: 12 });
      expect(local.day).toBeGreaterThanOrEqual(5);
      expect(local.day).toBeLessThanOrEqual(10);
      expect(local.weekday).not.toBe(5);
      expect(local.minuteOfDay).toBeGreaterThanOrEqual(960);
      // Past visits are history; only upcoming ones are still confirmed or cancelled.
      if (booking.startsAt < NOW) {
        expect(['ATTENDED', 'NO_SHOW']).toContain(booking.status);
      } else {
        expect(['CONFIRMED', 'CANCELLED']).toContain(booking.status);
      }
    }
    const statuses = new Set(bookings.map((booking) => booking.status));
    expect([...statuses].sort()).toEqual(['ATTENDED', 'CANCELLED', 'CONFIRMED', 'NO_SHOW']);
    const youssef = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_PATIENTS[0].email },
    });
    expect(bookings.some((booking) => booking.patientId === youssef.id)).toBe(true);
  });

  it('starts the week on the previous Saturday, also when today is Friday', () => {
    expect(clinicWeekStart(new Date('2026-12-11T10:00:00Z'), DEMO_CLINIC.timeZone)).toEqual({
      year: 2026,
      month: 12,
      day: 5,
    });
    expect(clinicWeekStart(new Date('2026-12-12T10:00:00Z'), DEMO_CLINIC.timeZone)).toEqual({
      year: 2026,
      month: 12,
      day: 12,
    });
  });

  it('is idempotent: a second run writes nothing', async () => {
    await run();
    const before = await counts();

    await expect(run()).resolves.toEqual({ created: false });

    await expect(counts()).resolves.toEqual(before);
  });
});
