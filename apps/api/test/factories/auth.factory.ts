import { createHash, randomUUID } from 'node:crypto';

import {
  type AuthIdentity,
  type Prisma,
  type PrismaClient,
  type RefreshToken,
} from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

const HOUR_MS = 3_600_000;

export function createAuthIdentity(
  prisma: PrismaClient,
  userId: string,
  overrides: Partial<Prisma.AuthIdentityUncheckedCreateInput> = {},
): Promise<AuthIdentity> {
  return prisma.authIdentity.create({
    data: { userId, provider: 'GOOGLE', subject: `google-sub-${nextSequence()}`, ...overrides },
  });
}

/** Stores the SHA-256 of a random opaque token, like the auth service will. */
export function createRefreshToken(
  prisma: PrismaClient,
  userId: string,
  overrides: Partial<Prisma.RefreshTokenUncheckedCreateInput> = {},
): Promise<RefreshToken> {
  return prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      familyId: randomUUID(),
      expiresAt: new Date(Date.now() + 30 * 24 * HOUR_MS),
      ...overrides,
    },
  });
}
