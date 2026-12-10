import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthCookies } from '../auth-cookies';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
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
 * The token comes from `Authorization: Bearer` (the mobile app) or the `HttpOnly` cookie (the
 * dashboard); never from a query string, so it cannot leak through URLs or referrers. The choice
 * deliberately does not depend on the client-controlled `X-Client` header: a bearer header is never
 * attached by a browser on its own (no CSRF), and any request that carries cookies must pass
 * `OriginGuard` first.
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
    // Every outcome (no token, bad token) is decided by the signature check alone.
    const principal = this.tokens.verifyAccessToken(
      bearerToken(req) ?? this.cookies.readAccessToken(req),
    );
    if (!principal) {
      throw new UnauthorizedException('Authentication required');
    }
    req.principal = principal;
    return true;
  }
}
