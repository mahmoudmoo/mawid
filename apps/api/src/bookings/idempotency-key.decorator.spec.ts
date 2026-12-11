import { BadRequestException, type ExecutionContext } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { idempotencyKeyFromContext } from './idempotency-key.decorator';

function contextWith(value: string | undefined): ExecutionContext {
  const request = { header: (name: string) => (name === 'Idempotency-Key' ? value : undefined) };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('IdempotencyKey', () => {
  it('returns a valid UUID key, lower-cased so retries match whatever the casing', () => {
    expect(
      idempotencyKeyFromContext(undefined, contextWith('7C9E6679-7425-40DE-944B-E07FC1F90AE7')),
    ).toBe('7c9e6679-7425-40de-944b-e07fc1f90ae7');
  });

  it.each([undefined, '', 'retry-1'])('400 VALIDATION_ERROR for %j', (value) => {
    let error: unknown;
    try {
      idempotencyKeyFromContext(undefined, contextWith(value));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      code: ErrorCode.VALIDATION_ERROR,
      message: 'Invalid request',
      details: [{ path: 'Idempotency-Key', message: 'idempotencyKeyInvalid' }],
    });
  });
});
