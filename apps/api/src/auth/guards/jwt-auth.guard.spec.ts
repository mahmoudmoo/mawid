import { randomBytes } from 'node:crypto';

import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { AuthCookies } from '../auth-cookies';
import { Public } from '../decorators/public.decorator';
import { TokenService } from '../token.service';
import { JwtAuthGuard } from './jwt-auth.guard';

import type { AppConfigService } from '../../config/app-config.service';
import type { Env } from '../../config/env.schema';
import type { AuthenticatedRequest } from '../principal';

// Random per run: no signing secret is ever committed (gitleaks).
const SECRET = randomBytes(32).toString('hex');
const values = new Map<keyof Env, unknown>([
  ['JWT_ACCESS_SECRET', SECRET],
  ['AUTH_COOKIE_PATH_PREFIX', '/api'],
  ['NODE_ENV', 'test'],
]);
const config = { get: (key: keyof Env) => values.get(key) } as unknown as AppConfigService;
const tokens = new TokenService(config);
const guard = new JwtAuthGuard(new Reflector(), tokens, new AuthCookies(config));
const principal = { userId: 'u1', role: 'DOCTOR' as const, clinicId: 'c1' };

class PrivateController {
  handler(): void {
    // route body is irrelevant to the guard
  }
}

@Public()
class PublicController {
  handler(): void {
    // route body is irrelevant to the guard
  }
}

function contextFor(
  { cookies, headers = {} }: { cookies?: Record<string, string>; headers?: Record<string, string> },
  controller: new () => { handler: () => void } = PrivateController,
): { context: ExecutionContext; req: AuthenticatedRequest } {
  const fake: unknown = { cookies, get: (name: string) => headers[name.toLowerCase()] };
  const req = fake as AuthenticatedRequest;
  const handler: unknown = Reflect.get(controller.prototype, 'handler');
  const context = {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

describe('JwtAuthGuard', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('lets @Public() routes through without a token', () => {
    expect(guard.canActivate(contextFor({}, PublicController).context)).toBe(true);
  });

  it('accepts the access cookie in web mode and attaches the principal', () => {
    const { context, req } = contextFor({
      cookies: { access_token: tokens.signAccessToken(principal) },
    });

    expect(guard.canActivate(context)).toBe(true);
    expect(req.principal).toEqual(principal);
  });

  it('accepts a Bearer token in mobile mode', () => {
    const { context, req } = contextFor({
      headers: {
        authorization: `Bearer ${tokens.signAccessToken(principal)}`,
        'x-client': 'mobile',
      },
    });

    expect(guard.canActivate(context)).toBe(true);
    expect(req.principal).toEqual(principal);
  });

  it('prefers the Bearer header over a cookie', () => {
    const other = { userId: 'u2', role: 'PATIENT' as const, clinicId: null };
    const { context, req } = contextFor({
      cookies: { access_token: tokens.signAccessToken(other) },
      headers: { authorization: `Bearer ${tokens.signAccessToken(principal)}` },
    });

    expect(guard.canActivate(context)).toBe(true);
    expect(req.principal).toEqual(principal);
  });

  it.each([
    ['no token at all', {}],
    ['an empty cookie object', { cookies: {} }],
    ['a garbage cookie', { cookies: { access_token: 'garbage' } }],
    ['a malformed Authorization header', { headers: { authorization: 'Token abc' } }],
    ['a garbage bearer token', { headers: { authorization: 'Bearer abc.def.ghi' } }],
  ])('rejects %s with 401', (_label, input) => {
    expect(() => guard.canActivate(contextFor(input).context)).toThrow(UnauthorizedException);
  });

  it('rejects an expired token', () => {
    jest.useFakeTimers({ now: new Date('2026-12-10T10:00:00Z') });
    const token = tokens.signAccessToken(principal);
    jest.setSystemTime(new Date('2026-12-10T10:15:01Z'));

    expect(() =>
      guard.canActivate(contextFor({ cookies: { access_token: token } }).context),
    ).toThrow(UnauthorizedException);
  });

  it('rejects a token signed with another key', () => {
    const forged = new JwtService().sign(
      { sub: 'u1', role: 'CLINIC_ADMIN', cid: 'c1' },
      { secret: 'f'.repeat(64) },
    );

    expect(() =>
      guard.canActivate(contextFor({ headers: { authorization: `Bearer ${forged}` } }).context),
    ).toThrow(UnauthorizedException);
  });
});
