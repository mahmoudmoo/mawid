import { type Prisma, type PrismaClient, type User } from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

/** Not a real argon2 hash: tests that need login hash a password themselves. */
export const FAKE_PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$not-a-real-hash';

/** A patient by default; pass `role` and `clinicId` together for staff (CHECK constraint). */
export function buildUser(
  overrides: Partial<Prisma.UserUncheckedCreateInput> = {},
): Prisma.UserUncheckedCreateInput {
  const n = nextSequence();
  return {
    email: `user-${n}@test.example`,
    fullName: `Test User ${n}`,
    passwordHash: FAKE_PASSWORD_HASH,
    role: 'PATIENT',
    locale: 'en',
    ...overrides,
  };
}

export function createUser(
  prisma: PrismaClient,
  overrides: Partial<Prisma.UserUncheckedCreateInput> = {},
): Promise<User> {
  return prisma.user.create({ data: buildUser(overrides) });
}

/** A clinic admin of `clinicId`. */
export function createClinicAdmin(
  prisma: PrismaClient,
  clinicId: string,
  overrides: Partial<Prisma.UserUncheckedCreateInput> = {},
): Promise<User> {
  return createUser(prisma, { role: 'CLINIC_ADMIN', clinicId, ...overrides });
}
