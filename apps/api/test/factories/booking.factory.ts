import {
  type Booking,
  type Doctor,
  type Prisma,
  type PrismaClient,
} from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

const MINUTE_MS = 60_000;
/** Far enough in the future that default bookings are never "past". */
const BASE_SLOT = Date.parse('2030-01-05T14:00:00Z');

/**
 * Builds a CONFIRMED booking for `doctor`. Without `startsAt`, every call gets its own hour so
 * default bookings never trip the overlap constraint by accident.
 */
export function buildBooking(
  doctor: Pick<Doctor, 'id' | 'clinicId' | 'visitMinutes'>,
  patientId: string,
  overrides: Partial<Prisma.BookingUncheckedCreateInput> = {},
): Prisma.BookingUncheckedCreateInput {
  const n = nextSequence();
  const startsAt = new Date(overrides.startsAt ?? BASE_SLOT + n * 60 * MINUTE_MS);
  return {
    clinicId: doctor.clinicId,
    doctorId: doctor.id,
    patientId,
    startsAt,
    endsAt: new Date(startsAt.getTime() + doctor.visitMinutes * MINUTE_MS),
    source: 'APP',
    idempotencyKey: `idem-${n}`,
    ...overrides,
  };
}

export function createBooking(
  prisma: PrismaClient,
  doctor: Pick<Doctor, 'id' | 'clinicId' | 'visitMinutes'>,
  patientId: string,
  overrides: Partial<Prisma.BookingUncheckedCreateInput> = {},
): Promise<Booking> {
  return prisma.booking.create({ data: buildBooking(doctor, patientId, overrides) });
}
