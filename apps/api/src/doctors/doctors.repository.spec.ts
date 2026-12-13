import { PG_UNIQUE_VIOLATION } from '../database/prisma-errors';
import { Prisma } from '../generated/prisma/client';
import { DoctorsRepository } from './doctors.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const doctor = {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue({ id: 'd1' }),
    create: jest.fn().mockResolvedValue({ id: 'd1' }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const user = {
    findUnique: jest.fn().mockResolvedValue({ id: 'u1' }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const specialty = { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn() };
  const tx = { doctor, user };
  const prisma = {
    doctor,
    user,
    specialty,
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return {
    doctor,
    user,
    specialty,
    prisma,
    repo: new DoctorsRepository(prisma as unknown as PrismaService),
  };
}

describe('DoctorsRepository (unit)', () => {
  it('lists accepting doctors with and without filters', async () => {
    const { doctor, repo } = setup();
    await repo.listAccepting({});
    await repo.listAccepting({ clinicId: 'c1', specialtyKey: 'dent' });
    expect(doctor.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { acceptingBookings: true } }),
    );
    expect(doctor.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { acceptingBookings: true, clinicId: 'c1', specialty: { key: 'dent' } },
      }),
    );
  });

  it('matches a name fragment in English or Arabic, case-insensitively', async () => {
    const { doctor, repo } = setup();
    await repo.listAccepting({ name: 'sara' });
    expect(doctor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          acceptingBookings: true,
          OR: [
            { nameEn: { contains: 'sara', mode: 'insensitive' } },
            { nameAr: { contains: 'sara', mode: 'insensitive' } },
          ],
        },
      }),
    );
  });

  it('finds an accepting doctor, optionally within a clinic', async () => {
    const { doctor, repo } = setup();
    await repo.findAcceptingById('d1');
    await repo.findAcceptingById('d1', 'c1');
    expect(doctor.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { id: 'd1', acceptingBookings: true } }),
    );
    expect(doctor.findFirst).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: 'd1', acceptingBookings: true, clinicId: 'c1' } }),
    );
  });

  it('scopes admin reads and writes by clinic', async () => {
    const { doctor, repo } = setup();
    await repo.listByClinic('c1');
    await repo.findInClinic('d1', 'c1');
    expect(doctor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicId: 'c1' } }),
    );
    expect(doctor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd1', clinicId: 'c1' } }),
    );
  });

  it('creates in the given clinic, omitting absent bios', async () => {
    const { doctor, repo } = setup();
    await repo.create('c1', {
      specialtyId: 's1',
      nameEn: 'a',
      nameAr: 'ب',
      feeEgp: 1,
      visitMinutes: 15,
    });
    await repo.create('c1', {
      specialtyId: 's1',
      nameEn: 'a',
      nameAr: 'ب',
      feeEgp: 1,
      visitMinutes: 15,
      bioEn: 'x',
      bioAr: 'y',
    });
    const first = (doctor.create.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data;
    const second = (doctor.create.mock.calls[1] as [{ data: Record<string, unknown> }])[0].data;
    expect(first).toMatchObject({ clinicId: 'c1' });
    expect(first).not.toHaveProperty('bioEn');
    expect(second).toMatchObject({ bioEn: 'x', bioAr: 'y' });
  });

  it('updates only the defined fields, inside the clinic', async () => {
    const { doctor, repo } = setup();
    await expect(
      repo.update('d1', 'c1', { feeEgp: 500, nameEn: undefined, acceptingBookings: false }),
    ).resolves.toEqual({ id: 'd1' });
    expect(doctor.updateMany).toHaveBeenCalledWith({
      where: { id: 'd1', clinicId: 'c1' },
      data: { feeEgp: 500, acceptingBookings: false },
    });
  });

  it('returns null when no row of the clinic matched', async () => {
    const { doctor, repo } = setup();
    doctor.updateMany.mockResolvedValue({ count: 0 });
    await expect(repo.update('d1', 'c2', { feeEgp: 1 })).resolves.toBeNull();
  });

  it('lists and finds specialties', async () => {
    const { specialty, repo } = setup();
    await repo.listSpecialties();
    await repo.findSpecialtyByKey('dent');
    expect(specialty.findMany).toHaveBeenCalled();
    expect(specialty.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: 'dent' } }),
    );
  });

  describe('linkUser', () => {
    it('promotes the patient and claims the profile in one transaction', async () => {
      const { user, doctor, prisma, repo } = setup();
      await expect(repo.linkUser('d1', 'c1', 'a@b.eg')).resolves.toBe('linked');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(user.updateMany).toHaveBeenCalledWith({
        where: { id: 'u1', role: 'PATIENT' },
        data: { role: 'DOCTOR', clinicId: 'c1' },
      });
      expect(doctor.updateMany).toHaveBeenCalledWith({
        where: { id: 'd1', clinicId: 'c1', userId: null },
        data: { userId: 'u1' },
      });
    });

    it('reports a missing doctor or user without writing', async () => {
      const { user, doctor, repo } = setup();
      doctor.findFirst.mockResolvedValueOnce(null);
      await expect(repo.linkUser('d9', 'c1', 'a@b.eg')).resolves.toBe('DOCTOR_NOT_FOUND');
      user.findUnique.mockResolvedValueOnce(null);
      await expect(repo.linkUser('d1', 'c1', 'x@b.eg')).resolves.toBe('USER_NOT_FOUND');
      expect(user.updateMany).not.toHaveBeenCalled();
    });

    it('rolls back when the account is not a patient or the profile is taken', async () => {
      const { user, doctor, repo } = setup();
      user.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(repo.linkUser('d1', 'c1', 'a@b.eg')).resolves.toBe('ALREADY_LINKED');
      doctor.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(repo.linkUser('d1', 'c1', 'a@b.eg')).resolves.toBe('ALREADY_LINKED');
    });

    it('maps a unique violation (account owns another profile) to ALREADY_LINKED', async () => {
      const { doctor, repo } = setup();
      doctor.updateMany.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { driverAdapterError: { cause: { originalCode: PG_UNIQUE_VIOLATION } } },
        }),
      );
      await expect(repo.linkUser('d1', 'c1', 'a@b.eg')).resolves.toBe('ALREADY_LINKED');
    });

    it('rethrows unexpected errors', async () => {
      const { doctor, repo } = setup();
      doctor.findFirst.mockRejectedValueOnce(new Error('db down'));
      await expect(repo.linkUser('d1', 'c1', 'a@b.eg')).rejects.toThrow('db down');
    });
  });
});
