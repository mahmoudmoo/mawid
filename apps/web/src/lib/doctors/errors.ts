import { ApiRequestError } from '@/lib/api/client';

/** API error codes the doctors page has its own message for. */
const KNOWN = ['NOT_FOUND', 'USER_ALREADY_LINKED', 'VALIDATION_ERROR'] as const;
export type DoctorErrorKey = (typeof KNOWN)[number] | 'generic';

/** Maps a failed request to the key of a localized message (`doctors.errors.*`). */
export function doctorErrorKey(error: unknown): DoctorErrorKey {
  const code = error instanceof ApiRequestError ? error.code : '';
  return KNOWN.find((known) => known === code) ?? 'generic';
}
