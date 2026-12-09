import { type Clinic, type Prisma, type PrismaClient } from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

export function buildClinic(
  overrides: Partial<Prisma.ClinicUncheckedCreateInput> = {},
): Prisma.ClinicUncheckedCreateInput {
  const n = nextSequence();
  return {
    name: `Test Clinic ${n}`,
    nameAr: `عيادة تجريبية ${n}`,
    address: `${n} Test Street, Cairo`,
    phone: `+20100000${String(n).padStart(4, '0')}`,
    ...overrides,
  };
}

export function createClinic(
  prisma: PrismaClient,
  overrides: Partial<Prisma.ClinicUncheckedCreateInput> = {},
): Promise<Clinic> {
  return prisma.clinic.create({ data: buildClinic(overrides) });
}
