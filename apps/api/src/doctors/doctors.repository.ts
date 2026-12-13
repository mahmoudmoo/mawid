import { Injectable } from '@nestjs/common';

import { isUniqueViolation } from '../database/prisma-errors';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

/** Every column the API ever returns about a doctor; `userId` and `clinicId` stay inside. */
const DOCTOR_SELECT = {
  id: true,
  nameEn: true,
  nameAr: true,
  bioEn: true,
  bioAr: true,
  feeEgp: true,
  visitMinutes: true,
  ratingAvg: true,
  ratingCount: true,
  acceptingBookings: true,
  specialty: { select: { key: true, nameEn: true, nameAr: true } },
  user: { select: { email: true, fullName: true } },
  workingHours: {
    select: { weekday: true, startMinute: true, endMinute: true },
    orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  },
} satisfies Prisma.DoctorSelect;

export type DoctorRecord = Prisma.DoctorGetPayload<{ select: typeof DOCTOR_SELECT }>;

export interface SpecialtyRecord {
  id: string;
  key: string;
  nameEn: string;
  nameAr: string;
}

export interface NewDoctor {
  specialtyId: string;
  nameEn: string;
  nameAr: string;
  feeEgp: number;
  visitMinutes: number;
  bioEn?: string | undefined;
  bioAr?: string | undefined;
}

export interface DoctorChanges {
  specialtyId?: string | undefined;
  nameEn?: string | undefined;
  nameAr?: string | undefined;
  feeEgp?: number | undefined;
  visitMinutes?: number | undefined;
  bioEn?: string | undefined;
  bioAr?: string | undefined;
  acceptingBookings?: boolean | undefined;
}

/** Outcome of `linkUser`; everything except `linked` leaves the database untouched. */
export type LinkResult = 'linked' | 'DOCTOR_NOT_FOUND' | 'USER_NOT_FOUND' | 'ALREADY_LINKED';

/** Aborts the link transaction so a half-done promotion is rolled back. */
class LinkRejected extends Error {}

/** Database access for doctors and specialties (module pattern: the only layer that touches Prisma). */
@Injectable()
export class DoctorsRepository {
  constructor(private readonly prisma: PrismaService) {}

  listSpecialties(): Promise<SpecialtyRecord[]> {
    return this.prisma.specialty.findMany({
      select: { id: true, key: true, nameEn: true, nameAr: true },
      orderBy: { nameEn: 'asc' },
    });
  }

  findSpecialtyByKey(key: string): Promise<SpecialtyRecord | null> {
    return this.prisma.specialty.findUnique({
      where: { key },
      select: { id: true, key: true, nameEn: true, nameAr: true },
    });
  }

  /**
   * Doctors patients may book. `clinicId` is only given for staff accounts (patients belong to no
   * clinic), so a doctor of another clinic never leaks to that clinic's staff. `name` is a
   * case-insensitive fragment of the English or Arabic name (the agent's `search_doctors`).
   */
  listAccepting(filter: {
    clinicId?: string | undefined;
    specialtyKey?: string | undefined;
    name?: string | undefined;
  }): Promise<DoctorRecord[]> {
    return this.prisma.doctor.findMany({
      where: {
        acceptingBookings: true,
        ...(filter.clinicId === undefined ? {} : { clinicId: filter.clinicId }),
        ...(filter.specialtyKey === undefined ? {} : { specialty: { key: filter.specialtyKey } }),
        ...(filter.name === undefined
          ? {}
          : {
              OR: [
                { nameEn: { contains: filter.name, mode: 'insensitive' as const } },
                { nameAr: { contains: filter.name, mode: 'insensitive' as const } },
              ],
            }),
      },
      select: DOCTOR_SELECT,
      orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
    });
  }

  findAcceptingById(id: string, clinicId?: string): Promise<DoctorRecord | null> {
    return this.prisma.doctor.findFirst({
      where: { id, acceptingBookings: true, ...(clinicId === undefined ? {} : { clinicId }) },
      select: DOCTOR_SELECT,
    });
  }

  listByClinic(clinicId: string): Promise<DoctorRecord[]> {
    return this.prisma.doctor.findMany({
      where: { clinicId },
      select: DOCTOR_SELECT,
      orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
    });
  }

  findInClinic(id: string, clinicId: string): Promise<DoctorRecord | null> {
    return this.prisma.doctor.findFirst({ where: { id, clinicId }, select: DOCTOR_SELECT });
  }

  create(clinicId: string, doctor: NewDoctor): Promise<DoctorRecord> {
    return this.prisma.doctor.create({
      data: {
        clinicId,
        specialtyId: doctor.specialtyId,
        nameEn: doctor.nameEn,
        nameAr: doctor.nameAr,
        feeEgp: doctor.feeEgp,
        visitMinutes: doctor.visitMinutes,
        ...(doctor.bioEn === undefined ? {} : { bioEn: doctor.bioEn }),
        ...(doctor.bioAr === undefined ? {} : { bioAr: doctor.bioAr }),
      },
      select: DOCTOR_SELECT,
    });
  }

  /**
   * Applies `changes` to a doctor of `clinicId`. The clinic is part of the `WHERE`, so another
   * clinic's doctor is simply not found.
   *
   * @returns the updated doctor, or `null` when there is no such doctor in this clinic.
   */
  async update(id: string, clinicId: string, changes: DoctorChanges): Promise<DoctorRecord | null> {
    // Spelled out so an absent field is left alone (and never written as NULL).
    const data = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    ) as Prisma.DoctorUncheckedUpdateManyInput;
    const { count } = await this.prisma.doctor.updateMany({ where: { id, clinicId }, data });
    return count === 1 ? this.findInClinic(id, clinicId) : null;
  }

  /**
   * Makes the existing `PATIENT` account with `email` the login of the doctor profile, in one
   * transaction: the account becomes a `DOCTOR` of the profile's clinic and the profile points at
   * it. This is the only place the doctor role is ever granted (privilege escalation, §10).
   *
   * Both writes are conditional (`role = PATIENT`, `userId IS NULL`), so two admins racing for the
   * same account or profile cannot both win; the loser rolls back and gets `ALREADY_LINKED`.
   */
  async linkUser(doctorId: string, clinicId: string, email: string): Promise<LinkResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const doctor = await tx.doctor.findFirst({ where: { id: doctorId, clinicId } });
        if (!doctor) return 'DOCTOR_NOT_FOUND';
        const user = await tx.user.findUnique({ where: { email }, select: { id: true } });
        if (!user) return 'USER_NOT_FOUND';

        const promoted = await tx.user.updateMany({
          where: { id: user.id, role: 'PATIENT' },
          data: { role: 'DOCTOR', clinicId },
        });
        const claimed = await tx.doctor.updateMany({
          where: { id: doctorId, clinicId, userId: null },
          data: { userId: user.id },
        });
        if (promoted.count !== 1 || claimed.count !== 1) throw new LinkRejected();
        return 'linked';
      });
    } catch (error) {
      // Unique violation: the account already owns another doctor profile.
      if (error instanceof LinkRejected || isUniqueViolation(error)) return 'ALREADY_LINKED';
      throw error;
    }
  }
}
