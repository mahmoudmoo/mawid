import { BadRequestException, createParamDecorator, type ExecutionContext } from '@nestjs/common';

import { ErrorCode, IDEMPOTENCY_KEY_HEADER, IdempotencyKeySchema } from '@mawid/shared';

import type { Request } from 'express';

/**
 * Reads and validates the `Idempotency-Key` header (a UUID, required).
 *
 * Why required rather than optional: the mobile app retries on flaky networks, and a retry
 * without a key would create a second booking. Making it mandatory means every client gets
 * exactly-once booking without having to remember to opt in.
 *
 * @throws BadRequestException `VALIDATION_ERROR` when the header is missing or not a UUID.
 */
export function idempotencyKeyFromContext(_data: unknown, context: ExecutionContext): string {
  const value = context.switchToHttp().getRequest<Request>().header(IDEMPOTENCY_KEY_HEADER);
  const result = IdempotencyKeySchema.safeParse(value ?? '');
  if (!result.success) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_ERROR,
      message: 'Invalid request',
      details: [{ path: IDEMPOTENCY_KEY_HEADER, message: 'idempotencyKeyInvalid' }],
    });
  }
  return result.data.toLowerCase();
}

export const IdempotencyKey = createParamDecorator(idempotencyKeyFromContext);
