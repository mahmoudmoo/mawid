import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  type AdminDoctor,
  type CreateDoctorInput,
  type Doctor,
  ErrorCode,
  type LinkUserInput,
  minutesToHm,
  type Specialty,
  type UpdateDoctorInput,
} from '@mawid/shared';

import { AvailabilityCache } from '../availability/availability.cache';
import { type DoctorRecord, DoctorsRepository } from './doctors.repository';

import type { AuthPrincipal } from '../auth/principal';

function notFound(what: string): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: `${what} not found` });
}

/** The fields patients may see; login, clinic and booking state never leave through here. */
export function toDoctor(record: DoctorRecord): Doctor {
  return {
    id: record.id,
    nameEn: record.nameEn,
    nameAr: record.nameAr,
    specialty: record.specialty,
    bioEn: record.bioEn,
    bioAr: record.bioAr,
    feeEgp: record.feeEgp,
    visitMinutes: record.visitMinutes,
    ratingAvg: record.ratingAvg,
    ratingCount: record.ratingCount,
  };
}

export function toAdminDoctor(record: DoctorRecord): AdminDoctor {
  return {
    ...toDoctor(record),
    acceptingBookings: record.acceptingBookings,
    linkedUser: record.user,
    workingHours: record.workingHours.map((row) => ({
      weekday: row.weekday,
      start: minutesToHm(row.startMinute),
      end: minutesToHm(row.endMinute),
    })),
  };
}

/**
 * Doctors and specialties. Clinic scoping always uses the token's `clinicId`; a doctor of another
 * clinic is reported as 404, never 403, so ids of other tenants cannot be probed.
 */
@Injectable()
export class DoctorsService {
  constructor(
    private readonly doctors: DoctorsRepository,
    private readonly availability: AvailabilityCache,
  ) {}

  async listSpecialties(): Promise<Specialty[]> {
    const specialties = await this.doctors.listSpecialties();
    return specialties.map(({ key, nameEn, nameAr }) => ({ key, nameEn, nameAr }));
  }

  /**
   * Bookable doctors. Staff see their own clinic's; patients belong to no clinic, so they see
   * every clinic's (the product is single-clinic today). Never includes non-accepting doctors.
   */
  async listBookable(principal: AuthPrincipal, specialtyKey?: string): Promise<Doctor[]> {
    const records = await this.doctors.listAccepting({
      clinicId: principal.clinicId ?? undefined,
      specialtyKey,
    });
    return records.map(toDoctor);
  }

  /** @throws NotFoundException when the doctor is not accepting bookings or is another clinic's. */
  async getBookable(principal: AuthPrincipal, id: string): Promise<Doctor> {
    const record = await this.doctors.findAcceptingById(id, principal.clinicId ?? undefined);
    if (!record) throw notFound('Doctor');
    return toDoctor(record);
  }

  async listForAdmin(clinicId: string): Promise<AdminDoctor[]> {
    return (await this.doctors.listByClinic(clinicId)).map(toAdminDoctor);
  }

  /** @throws BadRequestException (`VALIDATION_ERROR`) when `specialtyKey` is not a known specialty. */
  async create(clinicId: string, input: CreateDoctorInput): Promise<AdminDoctor> {
    const { specialtyKey, ...fields } = input;
    const specialtyId = await this.specialtyId(specialtyKey);
    return toAdminDoctor(await this.doctors.create(clinicId, { ...fields, specialtyId }));
  }

  /**
   * @throws NotFoundException when the doctor is not in this clinic.
   * @throws BadRequestException (`VALIDATION_ERROR`) when `specialtyKey` is unknown.
   */
  async update(clinicId: string, id: string, input: UpdateDoctorInput): Promise<AdminDoctor> {
    const { specialtyKey, ...fields } = input;
    const specialtyId =
      specialtyKey === undefined ? undefined : await this.specialtyId(specialtyKey);
    const record = await this.doctors.update(id, clinicId, { ...fields, specialtyId });
    if (!record) throw notFound('Doctor');
    // Visit length and the booking toggle change the slots; drop this instance's cached days.
    this.availability.invalidateDoctor(id);
    return toAdminDoctor(record);
  }

  /**
   * Promotes an existing patient account to the doctor login of this profile.
   *
   * @throws NotFoundException when the doctor is not in this clinic or no account has the email.
   * @throws ConflictException (`USER_ALREADY_LINKED`) when the account is not a plain patient
   * (already a doctor or an admin) or the profile already has a login.
   */
  async linkUser(clinicId: string, id: string, input: LinkUserInput): Promise<AdminDoctor> {
    const result = await this.doctors.linkUser(id, clinicId, input.email);
    if (result === 'DOCTOR_NOT_FOUND') throw notFound('Doctor');
    if (result === 'USER_NOT_FOUND') throw notFound('User');
    if (result === 'ALREADY_LINKED') {
      throw new ConflictException({
        code: ErrorCode.USER_ALREADY_LINKED,
        message: 'This account or doctor profile is already linked',
      });
    }
    const record = await this.doctors.findInClinic(id, clinicId);
    if (!record) throw notFound('Doctor');
    return toAdminDoctor(record);
  }

  private async specialtyId(key: string): Promise<string> {
    const specialty = await this.doctors.findSpecialtyByKey(key);
    if (!specialty) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid request',
        details: [{ path: 'specialtyKey', message: 'specialtyInvalid' }],
      });
    }
    return specialty.id;
  }
}
