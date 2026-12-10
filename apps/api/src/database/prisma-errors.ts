import { ConflictException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { Prisma } from '../generated/prisma/client';

/** SQLSTATE of an exclusion-constraint violation (`booking_no_overlap`). */
export const PG_EXCLUSION_VIOLATION = '23P01';
/** SQLSTATE of a unique-constraint violation. */
export const PG_UNIQUE_VIOLATION = '23505';

/**
 * Reads the Postgres SQLSTATE behind a Prisma error. With the `pg` driver adapter, errors Prisma
 * has no code of its own for (exclusion and check violations) arrive as P2039/P2010 and carry
 * the original SQLSTATE in `meta.driverAdapterError.cause.originalCode`.
 */
export function postgresErrorCode(error: Prisma.PrismaClientKnownRequestError): string | undefined {
  const adapterError: unknown = error.meta?.driverAdapterError;
  if (typeof adapterError !== 'object' || adapterError === null || !('cause' in adapterError)) {
    return undefined;
  }
  const { cause } = adapterError;
  if (typeof cause !== 'object' || cause === null || !('originalCode' in cause)) {
    return undefined;
  }
  return typeof cause.originalCode === 'string' ? cause.originalCode : undefined;
}

/**
 * Maps database integrity errors to the API's domain errors; anything else is returned
 * unchanged so callers can rethrow it (and the exception filter turns it into a generic 500).
 *
 * - exclusion violation (`23P01`) → 409 `SLOT_TAKEN`: the booking overlap constraint rejected a
 *   concurrent double booking. This is the last line of defence against the booking race, so it
 *   must surface as a clean, retryable 409 rather than a 500.
 * - unique violation (`P2002` / `23505`) → 409 `CONFLICT`.
 *
 * Messages are fixed strings: constraint names, key values and SQL never reach the client.
 */
export function mapPrismaError(error: unknown): unknown {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return error;
  }
  const sqlState = postgresErrorCode(error);
  if (sqlState === PG_EXCLUSION_VIOLATION) {
    return new ConflictException({
      code: ErrorCode.SLOT_TAKEN,
      message: 'This time slot was just booked. Please pick another time.',
    });
  }
  if (error.code === 'P2002' || sqlState === PG_UNIQUE_VIOLATION) {
    return new ConflictException({
      code: ErrorCode.CONFLICT,
      message: 'A record with these details already exists.',
    });
  }
  return error;
}

/** True for a unique-constraint violation, however the driver adapter reports it. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2002' || postgresErrorCode(error) === PG_UNIQUE_VIOLATION)
  );
}
