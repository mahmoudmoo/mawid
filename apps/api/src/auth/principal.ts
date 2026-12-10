import type { Role } from '@mawid/shared';

import type { Request } from 'express';

/**
 * Who the request acts for, taken from the verified access token. `role` and `clinicId` are the
 * only sources of authorization and clinic scoping (Standards §10) — never the body, query or path.
 */
export interface AuthPrincipal {
  userId: string;
  role: Role;
  /** Set for clinic admins and doctors; `null` for patients. */
  clinicId: string | null;
}

/** A request after `JwtAuthGuard` accepted it. */
export interface AuthenticatedRequest extends Request {
  principal?: AuthPrincipal;
}
