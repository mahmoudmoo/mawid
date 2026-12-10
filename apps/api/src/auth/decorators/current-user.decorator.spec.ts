import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { principalFromContext } from './current-user.decorator';

function contextWith(principal?: object): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ principal }) }),
  } as unknown as ExecutionContext;
}

describe('principalFromContext', () => {
  it('returns the principal set by JwtAuthGuard', () => {
    const principal = { userId: 'u1', role: 'PATIENT', clinicId: null };
    expect(principalFromContext(undefined, contextWith(principal))).toBe(principal);
  });

  it('fails closed on a route without a principal', () => {
    expect(() => principalFromContext(undefined, contextWith())).toThrow(UnauthorizedException);
  });
});
