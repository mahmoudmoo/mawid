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
  RATE_LIMITED: 'RATE_LIMITED',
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
