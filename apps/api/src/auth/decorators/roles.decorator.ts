import { SetMetadata } from '@nestjs/common';

import type { Role } from '@mawid/shared';

export const ROLES_KEY = 'auth:roles';

/**
 * Restricts a route (or controller) to the given roles; enforced by the global `RolesGuard`.
 * Without it any signed-in user passes, so every staff-only route must carry it.
 */
export const Roles = (...roles: Role[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
