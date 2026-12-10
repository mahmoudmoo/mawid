import { RefreshTokenRepository } from './refresh-token.repository';

import type { PrismaService } from '../database/prisma.service';

const next = { userId: 'u1', familyId: 'f1', tokenHash: 'h2', expiresAt: new Date('2027-01-01') };

function setup(updatedCount = 1) {
  const refreshToken = {
    create: jest.fn().mockResolvedValue({ id: 'rt_2' }),
    findUnique: jest.fn().mockResolvedValue(null),
    updateMany: jest.fn().mockResolvedValue({ count: updatedCount }),
  };
  const prisma = {
    refreshToken,
    $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) => fn({ refreshToken })),
  };
  return {
    refreshToken,
    repository: new RefreshTokenRepository(prisma as unknown as PrismaService),
  };
}

describe('RefreshTokenRepository (unit)', () => {
  it('stores the hash with its family', async () => {
    const { refreshToken, repository } = setup();

    await repository.create(next);

    expect(refreshToken.create).toHaveBeenCalledWith(expect.objectContaining({ data: next }));
  });

  it('finds by hash', async () => {
    const { refreshToken, repository } = setup();

    await repository.findByHash('h1');

    expect(refreshToken.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tokenHash: 'h1' } }),
    );
  });

  it('rotates with a compare-and-set on revokedAt', async () => {
    const { refreshToken, repository } = setup(1);

    await expect(repository.rotate('rt_1', next)).resolves.toEqual({ id: 'rt_2' });
    expect(refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'rt_1', revokedAt: null },
      data: { revokedAt: expect.any(Date) as unknown, replacedById: 'rt_2' },
    });
  });

  it('returns null when another request already rotated the token', async () => {
    const { repository } = setup(0);

    await expect(repository.rotate('rt_1', next)).resolves.toBeNull();
  });

  it('rethrows database errors during rotation', async () => {
    const { refreshToken, repository } = setup();
    refreshToken.create.mockRejectedValue(new Error('db down'));

    await expect(repository.rotate('rt_1', next)).rejects.toThrow('db down');
  });

  it('revokes one token, or every live token of a family', async () => {
    const { refreshToken, repository } = setup(4);

    await repository.revoke('rt_1');
    await expect(repository.revokeFamily('f1')).resolves.toBe(4);

    expect(refreshToken.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'rt_1', revokedAt: null },
      data: { revokedAt: expect.any(Date) as unknown },
    });
    expect(refreshToken.updateMany).toHaveBeenNthCalledWith(2, {
      where: { familyId: 'f1', revokedAt: null },
      data: { revokedAt: expect.any(Date) as unknown },
    });
  });
});
