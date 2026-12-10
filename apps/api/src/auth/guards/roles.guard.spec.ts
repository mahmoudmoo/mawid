import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { Roles } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

import type { AuthPrincipal } from '../principal';

const guard = new RolesGuard(new Reflector());

class OpenController {
  handler(): void {
    // any signed-in user
  }
}

@Roles('CLINIC_ADMIN')
class AdminController {
  handler(): void {
    // admins only
  }

  @Roles('DOCTOR', 'CLINIC_ADMIN')
  staff(): void {
    // method-level roles override the class
  }
}

function contextFor(
  principal: AuthPrincipal | undefined,
  controller: object,
  handler: unknown,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ principal }) }),
  } as unknown as ExecutionContext;
}

const admin: AuthPrincipal = { userId: 'a', role: 'CLINIC_ADMIN', clinicId: 'c1' };
const doctor: AuthPrincipal = { userId: 'd', role: 'DOCTOR', clinicId: 'c1' };
const patient: AuthPrincipal = { userId: 'p', role: 'PATIENT', clinicId: null };
const adminRoute = (p?: AuthPrincipal) =>
  contextFor(p, AdminController, Reflect.get(AdminController.prototype, 'handler'));
const staffRoute = (p?: AuthPrincipal) =>
  contextFor(p, AdminController, Reflect.get(AdminController.prototype, 'staff'));

describe('RolesGuard', () => {
  it('lets any signed-in user through routes without @Roles', () => {
    const handler: unknown = Reflect.get(OpenController.prototype, 'handler');
    expect(guard.canActivate(contextFor(patient, OpenController, handler))).toBe(true);
  });

  it('allows a listed role', () => {
    expect(guard.canActivate(adminRoute(admin))).toBe(true);
    expect(guard.canActivate(staffRoute(doctor))).toBe(true);
  });

  it.each([
    ['a patient on an admin route', () => adminRoute(patient)],
    ['a doctor on an admin route', () => adminRoute(doctor)],
    ['a patient on a staff route', () => staffRoute(patient)],
    ['a missing principal', () => adminRoute(undefined)],
    ['a doctor without a clinic', () => staffRoute({ ...doctor, clinicId: null })],
    ['an admin without a clinic', () => adminRoute({ ...admin, clinicId: null })],
  ])('denies %s with 403', (_label, context) => {
    expect(() => guard.canActivate(context())).toThrow(ForbiddenException);
  });
});
