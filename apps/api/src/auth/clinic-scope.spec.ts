import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { clinicIdFromContext, requireClinicId } from './clinic-scope';

import type { AuthPrincipal } from './principal';

function contextWith(principal?: AuthPrincipal): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ principal }) }),
  } as unknown as ExecutionContext;
}

describe('clinic scope', () => {
  it.each(['DOCTOR', 'CLINIC_ADMIN'] as const)('returns the token clinic of a %s', (role) => {
    expect(requireClinicId({ userId: 'u', role, clinicId: 'c1' })).toBe('c1');
  });

  it('refuses a doctor without a clinic', () => {
    expect(() => requireClinicId({ userId: 'u', role: 'DOCTOR', clinicId: null })).toThrow(
      ForbiddenException,
    );
  });

  it('refuses a patient even if a clinic id somehow rides along', () => {
    expect(() => requireClinicId({ userId: 'u', role: 'PATIENT', clinicId: 'c1' })).toThrow(
      ForbiddenException,
    );
  });

  it('resolves from the request principal, and fails closed without one', () => {
    expect(
      clinicIdFromContext(
        undefined,
        contextWith({ userId: 'u', role: 'CLINIC_ADMIN', clinicId: 'c9' }),
      ),
    ).toBe('c9');
    expect(() => clinicIdFromContext(undefined, contextWith())).toThrow(UnauthorizedException);
  });
});
