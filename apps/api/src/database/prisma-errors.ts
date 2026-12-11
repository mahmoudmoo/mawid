import { ConflictException, ServiceUnavailableException } from '@nestjs/common';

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
 * unchanged so callers can rethrow it (the exception filter then maps contention errors with
 * {@link mapTransientDatabaseError} and everything else to a generic 500).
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

/**
 * Prisma codes for "the database is saturated, not the request wrong":
 * - P2024: timed out fetching a connection from the pool (query-engine pool),
 * - P2028: an interactive transaction could not start or ran past its timeout,
 * - P2034: a write conflict or deadlock aborted the transaction (`40001` / `40P01`).
 */
const TRANSIENT_PRISMA_CODES = new Set(['P2024', 'P2028', 'P2034']);
/** serialization_failure, deadlock_detected, too_many_connections. */
const TRANSIENT_SQL_STATES = new Set(['40001', '40P01', '53300']);
/**
 * `pg-pool` and `pg` reject with plain `Error`s (no code) when no connection frees up within
 * `connectionTimeoutMillis`; the driver adapter rethrows them unwrapped, so the message is the
 * only signal.
 */
const POOL_TIMEOUT_MESSAGES = [
  'timeout exceeded when trying to connect',
  'Connection terminated due to connection timeout',
];

/**
 * Maps errors that mean "the database is momentarily overloaded" to 503 `SERVICE_BUSY`, or
 * `undefined` for anything else. Applied by the global exception filter, so every endpoint
 * answers a stable, retryable code under contention instead of a generic 500.
 *
 * Why 503 and not 409: these errors say nothing about the resource (the slot may well be free);
 * the transaction was rolled back, so a retry is safe.
 */
export function mapTransientDatabaseError(error: unknown): ServiceUnavailableException | undefined {
  const transient =
    error instanceof Prisma.PrismaClientKnownRequestError
      ? TRANSIENT_PRISMA_CODES.has(error.code) ||
        TRANSIENT_SQL_STATES.has(postgresErrorCode(error) ?? '')
      : error instanceof Error && POOL_TIMEOUT_MESSAGES.includes(error.message);
  if (!transient) return undefined;
  return new ServiceUnavailableException({
    code: ErrorCode.SERVICE_BUSY,
    message: 'The service is busy right now. Please try again in a moment.',
  });
}

/** True for a unique-constraint violation, however the driver adapter reports it. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2002' || postgresErrorCode(error) === PG_UNIQUE_VIOLATION)
  );
}
