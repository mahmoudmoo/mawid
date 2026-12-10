import { createParamDecorator, type ExecutionContext, ForbiddenException } from '@nestjs/common';

import { principalFromContext } from './decorators/current-user.decorator';

import type { AuthPrincipal } from './principal';

/** Roles that act inside one clinic and therefore must carry a `clinicId`. */
export const CLINIC_ROLES = new Set(['DOCTOR', 'CLINIC_ADMIN']);

/**
 * The clinic an admin or doctor may act on, taken from the access token only.
 *
 * Threat: cross-clinic access (IDOR). Clinic routes must filter by this value and never by a
 * `clinicId` from the request, so another clinic's rows are simply not found (404).
 *
 * @throws ForbiddenException (403) for patients and for staff without a clinic. The database
 * CHECK makes the latter impossible today; failing closed keeps it safe if that ever changes.
 */
export function requireClinicId(principal: AuthPrincipal): string {
  if (!CLINIC_ROLES.has(principal.role) || principal.clinicId === null) {
    throw new ForbiddenException('This account is not attached to a clinic');
  }
  return principal.clinicId;
}

export function clinicIdFromContext(data: unknown, context: ExecutionContext): string {
  return requireClinicId(principalFromContext(data, context));
}

/** Param decorator form of `requireClinicId` for admin/doctor routes: `@CurrentClinicId() id`. */
export const CurrentClinicId = createParamDecorator(clinicIdFromContext);
