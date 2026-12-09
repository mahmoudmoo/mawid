import createMiddleware from 'next-intl/middleware';

import { routing } from './i18n/routing';

/**
 * Locale routing (next-intl): `/` redirects to the visitor's locale and every page lives under
 * `/ar` or `/en`. Next 16 renamed `middleware.ts` to `proxy.ts` (same matcher and behaviour; it
 * now runs on the Node.js runtime instead of Edge). The dashboard's auth gate joins it with the
 * login issue.
 */
export default createMiddleware(routing);

export const config = {
  // Skip the API proxy, Next internals and any path with a file extension (assets).
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
