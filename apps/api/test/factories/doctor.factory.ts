import {
  type Doctor,
  type Prisma,
  type PrismaClient,
  type Specialty,
  type TimeOff,
  type WorkingHours,
} from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

export function createSpecialty(
  prisma: PrismaClient,
  overrides: Partial<Prisma.SpecialtyUncheckedCreateInput> = {},
): Promise<Specialty> {
  const n = nextSequence();
  return prisma.specialty.create({
    data: { key: `spec-${n}`, nameEn: `Specialty ${n}`, nameAr: `تخصص ${n}`, ...overrides },
  });
}

/** A doctor of `clinicId`; creates a specialty unless `specialtyId` is given. */
export async function createDoctor(
  prisma: PrismaClient,
  clinicId: string,
  overrides: Partial<Prisma.DoctorUncheckedCreateInput> = {},
): Promise<Doctor> {
  const n = nextSequence();
  const specialtyId = overrides.specialtyId ?? (await createSpecialty(prisma)).id;
  return prisma.doctor.create({
    data: {
      clinicId,
      specialtyId,
      nameEn: `Dr. Test ${n}`,
      nameAr: `د. تجربة ${n}`,
      bioEn: 'Test bio.',
      bioAr: 'نبذة تجريبية.',
      feeEgp: 300,
      ...overrides,
    },
  });
}

/** 16:00–20:00 on Sunday by default. */
export function createWorkingHours(
  prisma: PrismaClient,
  doctorId: string,
  overrides: Partial<Prisma.WorkingHoursUncheckedCreateInput> = {},
): Promise<WorkingHours> {
  return prisma.workingHours.create({
    data: { doctorId, weekday: 0, startMinute: 16 * 60, endMinute: 20 * 60, ...overrides },
  });
}

export function createTimeOff(
  prisma: PrismaClient,
  doctorId: string,
  overrides: Partial<Prisma.TimeOffUncheckedCreateInput> = {},
): Promise<TimeOff> {
  return prisma.timeOff.create({
    data: {
      doctorId,
      startsAt: new Date('2030-01-01T00:00:00Z'),
      endsAt: new Date('2030-01-02T00:00:00Z'),
      reason: 'Conference',
      ...overrides,
    },
  });
}
