import { E2E } from '../env';

/**
 * Identities created by the demo seed (apps/api/prisma/seed/demo-data.ts) that global setup runs
 * before every suite. Journeys that need a signed-in user take them from here instead of
 * hard-coding emails; the password is the one global setup seeded with.
 */
export interface SeedData {
  password: string;
  admin: { email: string };
  doctor: { email: string };
  patient: { email: string; fullName: string };
}

export const seedData: SeedData = {
  password: E2E.seedPassword,
  admin: { email: 'admin@smilecare.example' },
  doctor: { email: 'ahmed.samir@smilecare.example' },
  patient: { email: 'youssef.ali@mawid.example', fullName: 'Youssef Ali' },
};
