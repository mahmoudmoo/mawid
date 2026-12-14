import { z } from 'zod';

/**
 * Stable, machine-readable error codes returned by the API. Clients branch on
 * `code`, never on `message` (which is human-readable and may change).
 */
export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  /** 409: the doctor already has a confirmed booking overlapping the requested time. */
  SLOT_TAKEN: 'SLOT_TAKEN',
  /** 409: signup with an email that already has an account. */
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  /** 401: wrong email or password — deliberately the same for both (no account enumeration). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** 401: the refresh token is missing, unknown, expired, revoked or reused; sign in again. */
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  /** 401: the Google ID token failed verification (signature, audience, issuer or expiry). */
  GOOGLE_TOKEN_INVALID: 'GOOGLE_TOKEN_INVALID',
  /** 403: Google has not verified the account's email, so it cannot identify a Mawid account. */
  GOOGLE_EMAIL_UNVERIFIED: 'GOOGLE_EMAIL_UNVERIFIED',
  /** 503: this deployment has no Google client ids configured, so Google sign-in is off. */
  GOOGLE_SIGN_IN_DISABLED: 'GOOGLE_SIGN_IN_DISABLED',
  /** 409: the account or the doctor profile is already linked, or the account is not a patient. */
  USER_ALREADY_LINKED: 'USER_ALREADY_LINKED',
  /** 409: the `Idempotency-Key` was already used for a different booking request. */
  IDEMPOTENCY_MISMATCH: 'IDEMPOTENCY_MISMATCH',
  /** 409: a patient may cancel or reschedule only until 2 hours before the visit starts. */
  TOO_LATE_TO_CANCEL: 'TOO_LATE_TO_CANCEL',
  /** 409: the booking is no longer CONFIRMED (already cancelled, attended, …). */
  BOOKING_NOT_ACTIVE: 'BOOKING_NOT_ACTIVE',
  /** 409: attendance can only be recorded for a visit that has started. */
  BOOKING_NOT_STARTED: 'BOOKING_NOT_STARTED',
  /** 422: the time is not one of the doctor's slots (outside hours, time off, off the grid). */
  OUTSIDE_WORKING_HOURS: 'OUTSIDE_WORKING_HOURS',
  /** 422: the slot starts in the past or inside the booking lead time. */
  BOOKING_TOO_SOON: 'BOOKING_TOO_SOON',
  /** 410: the agent's proposal was not confirmed within 10 minutes; ask the agent again. */
  ACTION_EXPIRED: 'ACTION_EXPIRED',
  /** 409: the agent's proposal was already confirmed, dismissed or failed. */
  ACTION_ALREADY_RESOLVED: 'ACTION_ALREADY_RESOLVED',
  RATE_LIMITED: 'RATE_LIMITED',
  /** 403: demo accounts cannot change their profile (name, phone); locale is allowed. */
  DEMO_RESTRICTED: 'DEMO_RESTRICTED',
  /** 429: a demo user used today's 30 assistant messages (protects the shared model quota). */
  DEMO_QUOTA_EXCEEDED: 'DEMO_QUOTA_EXCEEDED',
  /**
   * 503: the AI assistant is not available on this deployment (no model key configured) or the
   * model provider failed. Booking through the app keeps working.
   */
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  /** Stream `error` event only: the assistant did not finish within 25 s. */
  AI_TIMEOUT: 'AI_TIMEOUT',
  /**
   * 503: the database is momentarily saturated (no free connection, or a lock conflict it
   * resolved by aborting this request). Nothing was written; retry after a short pause.
   */
  SERVICE_BUSY: 'SERVICE_BUSY',
  BAD_REQUEST: 'BAD_REQUEST',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Every non-2xx API response has this shape. `requestId` lets support match a
 * user-reported error to server logs without exposing internals.
 */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string(),
    requestId: z.string().min(1),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;
