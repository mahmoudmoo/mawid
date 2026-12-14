import { PG_UNIQUE_VIOLATION } from '../database/prisma-errors';
import { Prisma } from '../generated/prisma/client';
import { EmailTakenError, UsersRepository } from './users.repository';

import type { PrismaService } from '../database/prisma.service';

const patient = {
  fullName: 'Youssef Ali',
  email: 'youssef@mawid.example',
  passwordHash: '$argon2id$x',
  locale: 'ar' as const,
};

function knownError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('boom', {
    code,
    clientVersion: 'test',
    ...(meta ? { meta } : {}),
  });
}

function setup() {
  const user = {
    findUnique: jest.fn().mockResolvedValue({ id: 'u1' }),
    findFirst: jest.fn().mockResolvedValue({ id: 'u1' }),
    create: jest.fn().mockResolvedValue({ id: 'u1' }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  return { user, repository: new UsersRepository({ user } as unknown as PrismaService) };
}

describe('UsersRepository (unit)', () => {
  it('finds by email and by id', async () => {
    const { user, repository } = setup();

    await repository.findByEmail('a@b.eg');
    await repository.findById('u1');

    expect(user.findUnique).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { email: 'a@b.eg' } }),
    );
    expect(user.findUnique).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: 'u1' } }),
    );
  });

  it('always creates a PATIENT without a clinic', async () => {
    const { user, repository } = setup();

    await repository.createPatient(patient);

    expect(user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { ...patient, role: 'PATIENT', clinicId: null } }),
    );
  });

  it.each([
    ['P2002', knownError('P2002')],
    [
      'a driver-adapter 23505',
      knownError('P2010', { driverAdapterError: { cause: { originalCode: PG_UNIQUE_VIOLATION } } }),
    ],
  ])('maps a unique violation (%s) to EmailTakenError', async (_label, error) => {
    const { user, repository } = setup();
    user.create.mockRejectedValue(error);

    await expect(repository.createPatient(patient)).rejects.toBeInstanceOf(EmailTakenError);
  });

  it('rethrows other errors', async () => {
    const { user, repository } = setup();
    user.create.mockRejectedValue(knownError('P2003'));
    await expect(repository.createPatient(patient)).rejects.toThrow('boom');

    user.create.mockRejectedValue(new Error('db down'));
    await expect(repository.createPatient(patient)).rejects.toThrow('db down');
  });

  it('updates only the given user and returns the fresh row', async () => {
    const { user, repository } = setup();

    await expect(repository.updateProfile('u1', { locale: 'en' })).resolves.toEqual({ id: 'u1' });
    expect(user.updateMany).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { locale: 'en' } });
  });

  it('writes only the fields that were given, and can clear the phone', async () => {
    const { user, repository } = setup();

    await repository.updateProfile('u1', { fullName: 'New Name', phone: null, locale: undefined });

    expect(user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { fullName: 'New Name', phone: null },
    });
  });

  it('returns null when the user no longer exists', async () => {
    const { user, repository } = setup();
    user.updateMany.mockResolvedValue({ count: 0 });

    await expect(repository.updateProfile('gone', { locale: 'en' })).resolves.toBeNull();
    expect(user.findUnique).not.toHaveBeenCalled();
  });

  it('finds the oldest seeded demo login of a role', async () => {
    const { user, repository } = setup();
    user.findFirst.mockResolvedValue({ id: 'demo1' });

    await expect(repository.findDemoByRole('DOCTOR')).resolves.toEqual({ id: 'demo1' });
    expect(user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isDemo: true, role: 'DOCTOR' } }),
    );
  });

  it('reports whether an account is a demo login (false when it is gone)', async () => {
    const { user, repository } = setup();
    user.findUnique.mockResolvedValueOnce({ isDemo: true }).mockResolvedValueOnce(null);

    await expect(repository.isDemo('u1')).resolves.toBe(true);
    await expect(repository.isDemo('gone')).resolves.toBe(false);
  });
});
