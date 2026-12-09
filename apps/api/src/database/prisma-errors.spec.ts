import { ConflictException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { Prisma } from '../generated/prisma/client';
import { mapPrismaError, postgresErrorCode } from './prisma-errors';

function knownError(
  code: string,
  meta?: Record<string, unknown>,
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('db error', {
    code,
    clientVersion: 'test',
    ...(meta ? { meta } : {}),
  });
}

function adapterError(code: string, originalCode: unknown): Prisma.PrismaClientKnownRequestError {
  return knownError(code, {
    driverAdapterError: { name: 'DriverAdapterError', cause: { originalCode, kind: 'postgres' } },
  });
}

function responseOf(error: unknown): unknown {
  expect(error).toBeInstanceOf(ConflictException);
  return (error as ConflictException).getResponse();
}

describe('postgresErrorCode', () => {
  it('reads the SQLSTATE from the driver adapter error', () => {
    expect(postgresErrorCode(adapterError('P2039', '23P01'))).toBe('23P01');
  });

  it.each([
    ['no meta', knownError('P2039')],
    ['no driver adapter error', knownError('P2039', { modelName: 'Booking' })],
    ['a non-object adapter error', knownError('P2039', { driverAdapterError: 'boom' })],
    ['no cause', knownError('P2039', { driverAdapterError: { name: 'DriverAdapterError' } })],
    ['a null cause', knownError('P2039', { driverAdapterError: { cause: null } })],
    ['a cause without a code', knownError('P2039', { driverAdapterError: { cause: {} } })],
    ['a non-string code', adapterError('P2039', 42)],
  ])('returns undefined for %s', (_label, error) => {
    expect(postgresErrorCode(error)).toBeUndefined();
  });
});

describe('mapPrismaError', () => {
  it('maps an exclusion violation (23P01) to 409 SLOT_TAKEN', () => {
    const mapped = mapPrismaError(adapterError('P2039', '23P01'));

    expect(responseOf(mapped)).toEqual({
      code: ErrorCode.SLOT_TAKEN,
      message: expect.stringContaining('just booked') as string,
    });
  });

  it('maps an exclusion violation from a raw query (P2010) to SLOT_TAKEN too', () => {
    expect(responseOf(mapPrismaError(adapterError('P2010', '23P01')))).toMatchObject({
      code: ErrorCode.SLOT_TAKEN,
    });
  });

  it('maps P2002 to 409 CONFLICT', () => {
    expect(responseOf(mapPrismaError(knownError('P2002')))).toMatchObject({
      code: ErrorCode.CONFLICT,
    });
  });

  it('maps a raw unique violation (23505) to 409 CONFLICT', () => {
    expect(responseOf(mapPrismaError(adapterError('P2010', '23505')))).toMatchObject({
      code: ErrorCode.CONFLICT,
    });
  });

  it('never leaks constraint names or SQL in the message', () => {
    const response = responseOf(mapPrismaError(adapterError('P2039', '23P01'))) as {
      message: string;
    };

    expect(response.message).not.toMatch(/booking_no_overlap|constraint|Key \(/);
  });

  it('returns other Prisma errors unchanged', () => {
    const error = adapterError('P2039', '23514');

    expect(mapPrismaError(error)).toBe(error);
  });

  it('returns non-Prisma errors unchanged', () => {
    const error = new Error('network down');

    expect(mapPrismaError(error)).toBe(error);
    expect(mapPrismaError('text')).toBe('text');
  });
});
