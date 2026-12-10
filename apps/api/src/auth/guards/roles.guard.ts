import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { Role } from '@mawid/shared';

import { CLINIC_ROLES } from '../clinic-scope';
import { ROLES_KEY } from '../decorators/roles.decorator';

import type { AuthenticatedRequest } from '../principal';

/**
 * Global guard, after `JwtAuthGuard`: enforces `@Roles(...)`. Routes without the decorator are
 * open to every signed-in user (e.g. `/me`).
 *
 * Threat: privilege escalation — a patient calling admin routes, or a staff account that lost its
 * clinic acting on clinic data. The role comes from the signed token, never from the request.
 *
 * @throws ForbiddenException (403 `FORBIDDEN`) for a missing principal, a role not in the list,
 * or a doctor/admin without a clinic.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles === undefined || roles.length === 0) {
      return true;
    }
    const { principal } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!principal || !roles.includes(principal.role)) {
      throw new ForbiddenException('You do not have access to this resource');
    }
    if (CLINIC_ROLES.has(principal.role) && principal.clinicId === null) {
      throw new ForbiddenException('This account is not attached to a clinic');
    }
    return true;
  }
}
