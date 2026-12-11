import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

import { ErrorCode, type ApiError } from '@mawid/shared';

import { mapTransientDatabaseError } from '../../database/prisma-errors';
import { getRequestId } from '../middleware/request-id';

import type { Request, Response } from 'express';

const STATUS_TO_CODE = new Map<number, string>([
  [HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST],
  [HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED],
  [HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN],
  [HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND],
  [HttpStatus.CONFLICT, ErrorCode.CONFLICT],
  [HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED],
]);

const GENERIC_MESSAGE = 'Something went wrong. Please try again later.';

interface ErrorBodyOverrides {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * A 5xx the code threw on purpose with a stable `code` and a curated message (e.g. 503
 * `GOOGLE_SIGN_IN_DISABLED`). Those are safe to show; every other 5xx is masked.
 */
function isDeliberate(exception: unknown): boolean {
  if (!(exception instanceof HttpException)) {
    return false;
  }
  const response = exception.getResponse();
  return isRecord(response) && typeof response.code === 'string';
}

/**
 * Turns every thrown error into the `{ error: { code, message, requestId } }`
 * envelope (see `ApiErrorSchema`).
 *
 * Threat: leaking stack traces or driver messages tells an attacker about
 * internals. 5xx responses therefore carry a generic message (unless thrown on purpose with a
 * stable `code`, see `isDeliberate`); the real
 * error is only logged server-side, correlated by `requestId`.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(thrown: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const requestId = getRequestId(http.getRequest<Request>());
    const res = http.getResponse<Response>();

    // Contention (pool exhausted, deadlock victim) is not a bug: answer a retryable 503 with a
    // stable code, and keep the driver error in the logs only.
    const busy = mapTransientDatabaseError(thrown);
    if (busy) {
      this.logger.warn({ err: thrown, requestId }, 'Database busy');
    }
    const exception: unknown = busy ?? thrown;

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const masked = status >= 500 && !isDeliberate(exception);
    const body = masked
      ? { error: { code: ErrorCode.INTERNAL_ERROR, message: GENERIC_MESSAGE, requestId } }
      : this.toBody(exception as HttpException, status, requestId);

    if (masked) {
      this.logger.error({ err: exception, requestId }, 'Unhandled error');
    }

    res.status(status).json(body);
  }

  private toBody(exception: HttpException, status: number, requestId: string): ApiError {
    const response = exception.getResponse();
    const overrides: ErrorBodyOverrides = isRecord(response) ? response : {};
    const code =
      typeof overrides.code === 'string'
        ? overrides.code
        : (STATUS_TO_CODE.get(status) ?? ErrorCode.BAD_REQUEST);
    const message = typeof overrides.message === 'string' ? overrides.message : exception.message;

    const error: ApiError['error'] = { code, message, requestId };
    if (Array.isArray(overrides.details)) {
      error.details = overrides.details as NonNullable<ApiError['error']['details']>;
    }
    return { error };
  }
}
