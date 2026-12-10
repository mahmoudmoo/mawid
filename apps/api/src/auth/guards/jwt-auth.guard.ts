import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthCookies } from '../auth-cookies';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { sessionModeOf } from '../session-mode';
import { TokenService } from '../token.service';

import type { AuthenticatedRequest } from '../principal';
import type { Request } from 'express';

/** The token of an `Authorization: Bearer <token>` header, if well-formed. */
function bearerToken(req: Request): string | undefined {
  const match = /^Bearer ([\w.~+/=-]+)$/i.exec(req.get('authorization') ?? '');
  return match?.[1];
}

/**
 * Global guard: every route needs a valid access token unless marked `@Public()`.
 *
 * The token comes from `Authorization: Bearer` (the mobile app) or, in web mode only, from the
 * `HttpOnly` cookie. Never from a query string, so it cannot leak through URLs or referrers.
 * A bearer header is safe in either mode: browsers never attach it on their own, so it cannot be
 * abused for CSRF. Mobile mode ignores cookies entirely.
 *
 * @throws UnauthorizedException (401 `UNAUTHORIZED`) when the token is missing, malformed,
 * expired or forged. One generic error for all cases: the client only needs to know to refresh.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly cookies: AuthCookies,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token =
      bearerToken(req) ??
      (sessionModeOf(req) === 'web' ? this.cookies.readAccessToken(req) : undefined);
    const principal = token === undefined ? null : this.tokens.verifyAccessToken(token);
    if (!principal) {
      throw new UnauthorizedException('Authentication required');
    }
    req.principal = principal;
    return true;
  }
}
