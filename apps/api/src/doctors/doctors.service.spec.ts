import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { type AvailabilityCache } from '../availability/availability.cache';
import { type DoctorRecord, type DoctorsRepository } from './doctors.repository';
import { DoctorsService, toAdminDoctor, toDoctor } from './doctors.service';

const patient = { userId: 'u1', role: 'PATIENT' as const, clinicId: null };
const staff = { userId: 'u2', role: 'DOCTOR' as const, clinicId: 'c1' };

const record: DoctorRecord = {
  id: 'd1',
  nameEn: 'Dr. Ahmed Samir',
  nameAr: 'د. أحمد سمير',
  bioEn: 'bio',
  bioAr: 'نبذة',
  feeEgp: 300,
  visitMinutes: 30,
  ratingAvg: 4.9,
  ratingCount: 12,
  acceptingBookings: true,
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  user: { email: 'ahmed@smilecare.example', fullName: 'Ahmed Samir' },
  workingHours: [{ weekday: 0, startMinute: 960, endMinute: 1200 }],
};

function setup() {
  const repo = {
    listSpecialties: jest
      .fn()
      .mockResolvedValue([{ id: 's1', key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' }]),
    findSpecialtyByKey: jest.fn().mockResolvedValue({ id: 's1', key: 'dent' }),
    listAccepting: jest.fn().mockResolvedValue([record]),
    findAcceptingById: jest.fn().mockResolvedValue(record),
    listByClinic: jest.fn().mockResolvedValue([record]),
    findInClinic: jest.fn().mockResolvedValue(record),
    create: jest.fn().mockResolvedValue(record),
    update: jest.fn().mockResolvedValue(record),
    linkUser: jest.fn().mockResolvedValue('linked'),
  };
  const cache = { invalidateDoctor: jest.fn() };
  return {
    repo,
    cache,
    service: new DoctorsService(
      repo as unknown as DoctorsRepository,
      cache as unknown as AvailabilityCache,
    ),
  };
}

describe('DoctorsService', () => {
  it('lists specialties without internal ids', async () => {
    const { service } = setup();
    await expect(service.listSpecialties()).resolves.toEqual([
      { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
    ]);
  });

  describe('public view', () => {
    it('never exposes the login, clinic or booking state', () => {
      const view = toDoctor(record);
      expect(view).not.toHaveProperty('user');
      expect(view).not.toHaveProperty('acceptingBookings');
      expect(view).not.toHaveProperty('clinicId');
      expect(view.specialty.key).toBe('dent');
    });

    it('lists for a patient across clinics and for staff within their clinic', async () => {
      const { repo, service } = setup();
      await service.listBookable(patient, 'dent');
      await service.listBookable(staff);
      expect(repo.listAccepting).toHaveBeenNthCalledWith(1, {
        clinicId: undefined,
        specialtyKey: 'dent',
      });
      expect(repo.listAccepting).toHaveBeenNthCalledWith(2, {
        clinicId: 'c1',
        specialtyKey: undefined,
      });
    });

    it('gets one bookable doctor, 404 when absent', async () => {
      const { repo, service } = setup();
      await expect(service.getBookable(staff, 'd1')).resolves.toMatchObject({ id: 'd1' });
      expect(repo.findAcceptingById).toHaveBeenCalledWith('d1', 'c1');
      repo.findAcceptingById.mockResolvedValue(null);
      await expect(service.getBookable(patient, 'nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('admin', () => {
    it('shows booking state and linked login', () => {
      expect(toAdminDoctor(record)).toMatchObject({
        acceptingBookings: true,
        linkedUser: { email: 'ahmed@smilecare.example' },
        workingHours: [{ weekday: 0, start: '16:00', end: '20:00' }],
      });
    });

    it('lists only the given clinic', async () => {
      const { repo, service } = setup();
      await expect(service.listForAdmin('c1')).resolves.toHaveLength(1);
      expect(repo.listByClinic).toHaveBeenCalledWith('c1');
    });

    it('creates with the resolved specialty id in the token clinic', async () => {
      const { repo, service } = setup();
      await service.create('c1', {
        nameEn: 'Dr. A',
        nameAr: 'د. ا',
        specialtyKey: 'dent',
        feeEgp: 300,
        visitMinutes: 30,
      });
      expect(repo.create).toHaveBeenCalledWith('c1', {
        nameEn: 'Dr. A',
        nameAr: 'د. ا',
        specialtyId: 's1',
        feeEgp: 300,
        visitMinutes: 30,
      });
    });

    it('rejects an unknown specialty with a field error', async () => {
      const { repo, service } = setup();
      repo.findSpecialtyByKey.mockResolvedValue(null);
      const input = {
        nameEn: 'Dr. A',
        nameAr: 'د. ا',
        specialtyKey: 'nope',
        feeEgp: 300,
        visitMinutes: 30,
      };
      const error: unknown = await service.create('c1', input).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        details: [{ path: 'specialtyKey' }],
      });
      await expect(service.update('c1', 'd1', { specialtyKey: 'nope' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('updates without a specialty lookup when none is given', async () => {
      const { repo, cache, service } = setup();
      await service.update('c1', 'd1', { acceptingBookings: false });
      expect(repo.findSpecialtyByKey).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalledWith('d1', 'c1', {
        acceptingBookings: false,
        specialtyId: undefined,
      });
      expect(cache.invalidateDoctor).toHaveBeenCalledWith('d1');
    });

    it('updates the specialty through its key', async () => {
      const { repo, service } = setup();
      await service.update('c1', 'd1', { specialtyKey: 'dent' });
      expect(repo.update).toHaveBeenCalledWith('d1', 'c1', { specialtyId: 's1' });
    });

    it('404s an update of a doctor outside the clinic', async () => {
      const { repo, cache, service } = setup();
      repo.update.mockResolvedValue(null);
      await expect(service.update('c1', 'd9', { feeEgp: 10 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(cache.invalidateDoctor).not.toHaveBeenCalled();
    });
  });

  describe('linkUser', () => {
    it('returns the refreshed doctor after linking', async () => {
      const { repo, service } = setup();
      await expect(service.linkUser('c1', 'd1', { email: 'a@b.eg' })).resolves.toMatchObject({
        id: 'd1',
      });
      expect(repo.linkUser).toHaveBeenCalledWith('d1', 'c1', 'a@b.eg');
    });

    it.each([['DOCTOR_NOT_FOUND'], ['USER_NOT_FOUND']])('404s on %s', async (result) => {
      const { repo, service } = setup();
      repo.linkUser.mockResolvedValue(result);
      await expect(service.linkUser('c1', 'd1', { email: 'a@b.eg' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('409s USER_ALREADY_LINKED', async () => {
      const { repo, service } = setup();
      repo.linkUser.mockResolvedValue('ALREADY_LINKED');
      const error: unknown = await service
        .linkUser('c1', 'd1', { email: 'a@b.eg' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: ErrorCode.USER_ALREADY_LINKED,
      });
    });

    it('404s when the doctor vanished right after linking', async () => {
      const { repo, service } = setup();
      repo.findInClinic.mockResolvedValue(null);
      await expect(service.linkUser('c1', 'd1', { email: 'a@b.eg' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
