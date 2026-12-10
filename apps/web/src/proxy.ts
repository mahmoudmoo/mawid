import { NextResponse, type NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';

import { ACCESS_TOKEN_COOKIE, SESSION_HINT_COOKIE } from '@mawid/shared';

import { routing } from './i18n/routing';
import { DASHBOARD_ROUTES } from './lib/auth/dashboard-routes';

const intlMiddleware = createMiddleware(routing);

const LOCALES = routing.locales.join('|');
// eslint-disable-next-line security/detect-non-literal-regexp -- built from our own constants, never from input
const DASHBOARD_PATH = new RegExp(`^/(${LOCALES})/(${DASHBOARD_ROUTES.join('|')})(?:/|$)`);

/**
 * Locale routing (next-intl) plus the dashboard's sign-in gate. Next 16 renamed `middleware.ts`
 * to `proxy.ts` (same matcher and behaviour; it now runs on the Node.js runtime).
 *
 * The gate only checks that a session *cookie exists* and sends visitors without one straight
 * to `/login`, so nothing flashes. It cannot verify the token (the API owns the secret), so it is
 * a convenience, not a security boundary: the API rejects unauthenticated and non-admin calls
 * itself, and the dashboard shell re-checks the role from `GET /me` before rendering any page.
 */
export default function proxy(request: NextRequest) {
  const match = DASHBOARD_PATH.exec(request.nextUrl.pathname);
  if (match) {
    const hasSession =
      request.cookies.has(ACCESS_TOKEN_COOKIE) || request.cookies.has(SESSION_HINT_COOKIE);
    if (!hasSession) {
      const login = request.nextUrl.clone();
      login.pathname = `/${match[1] ?? routing.defaultLocale}/login`;
      login.search = `?next=${encodeURIComponent(`/${match[2] ?? ''}`)}`;
      return NextResponse.redirect(login);
    }
  }
  return intlMiddleware(request);
}

export const config = {
  // Skip the API proxy, Next internals and any path with a file extension (assets).
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
