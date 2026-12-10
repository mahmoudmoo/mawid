import { Prisma } from '../generated/prisma/client';
import { AuthIdentityRepository, IdentityConflictError } from './auth-identity.repository';

import type { PrismaService } from '../database/prisma.service';

const unique = () =>
  new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' });

function setup() {
  const authIdentity = {
    findUnique: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue({}),
  };
  const user = { create: jest.fn().mockResolvedValue({ id: 'u1' }) };
  const repository = new AuthIdentityRepository({ authIdentity, user } as unknown as PrismaService);
  return { authIdentity, user, repository };
}

describe('AuthIdentityRepository (unit)', () => {
  it('looks a Google account up by (GOOGLE, sub) and returns its user', async () => {
    const { authIdentity, repository } = setup();
    authIdentity.findUnique.mockResolvedValue({ user: { id: 'u1' } });

    await expect(repository.findUserByGoogleSubject('sub-1')).resolves.toEqual({ id: 'u1' });
    expect(authIdentity.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { provider_subject: { provider: 'GOOGLE', subject: 'sub-1' } },
      }),
    );
  });

  it('returns null for an unknown sub', async () => {
    await expect(setup().repository.findUserByGoogleSubject('nope')).resolves.toBeNull();
  });

  it('reports whether a user has a Google identity', async () => {
    const { authIdentity, repository } = setup();
    authIdentity.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(repository.hasGoogleIdentity('u1')).resolves.toBe(true);
    await expect(repository.hasGoogleIdentity('u2')).resolves.toBe(false);
    expect(authIdentity.count).toHaveBeenCalledWith({
      where: { userId: 'u1', provider: 'GOOGLE' },
    });
  });

  it('creates a password-less PATIENT together with its identity', async () => {
    const { user, repository } = setup();

    await repository.createGooglePatient({
      fullName: 'Nour',
      email: 'nour@mawid.example',
      locale: 'en',
      subject: 'sub-1',
    });

    expect(user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          fullName: 'Nour',
          email: 'nour@mawid.example',
          locale: 'en',
          passwordHash: null,
          role: 'PATIENT',
          clinicId: null,
          identities: { create: { provider: 'GOOGLE', subject: 'sub-1' } },
        },
      }),
    );
  });

  it('maps unique violations to IdentityConflictError and rethrows anything else', async () => {
    const { authIdentity, user, repository } = setup();
    const boom = new Error('boom');
    authIdentity.create.mockRejectedValueOnce(unique()).mockRejectedValueOnce(boom);
    user.create.mockRejectedValueOnce(unique()).mockRejectedValueOnce(boom);
    const patient = { fullName: 'N', email: 'n@m.eg', locale: 'ar' as const, subject: 's' };

    await expect(repository.linkGoogle('u1', 's')).rejects.toBeInstanceOf(IdentityConflictError);
    await expect(repository.linkGoogle('u1', 's')).rejects.toBe(boom);
    await expect(repository.createGooglePatient(patient)).rejects.toBeInstanceOf(
      IdentityConflictError,
    );
    await expect(repository.createGooglePatient(patient)).rejects.toBe(boom);
  });
});
