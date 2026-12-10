import { CLIENT_HEADER, MOBILE_CLIENT } from '@mawid/shared';

import type { Request } from 'express';

/**
 * `web`: tokens live in `HttpOnly` cookies and state-changing requests must pass the `Origin`
 * check. `mobile`: tokens travel in JSON bodies and the `Authorization` header; cookies are never
 * set or read.
 */
export type SessionMode = 'web' | 'mobile';

/**
 * Picks the session mode from the `X-Client` header.
 *
 * Why a header is safe to trust here: a cross-site page cannot add a custom header without a CORS
 * preflight, which our allow-list refuses, so an attacker cannot switch a victim's browser into
 * mobile mode to skip the `Origin` check. And mobile mode never reads cookies, so the ambient
 * credentials CSRF relies on are ignored there anyway.
 */
export function sessionModeOf(req: Pick<Request, 'get'>): SessionMode {
  return req.get(CLIENT_HEADER)?.trim().toLowerCase() === MOBILE_CLIENT ? 'mobile' : 'web';
}
