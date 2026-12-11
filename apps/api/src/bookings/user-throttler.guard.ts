import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import type { AuthenticatedRequest } from '../auth/principal';

/**
 * Rate limit per signed-in user instead of per IP (Standards §10: bookings 30/min/user).
 *
 * Why per user: patients on one clinic Wi-Fi or one mobile carrier NAT share an IP, so an IP
 * limit would throttle innocent patients together, while one abusive account could still hammer
 * the booking endpoints from many IPs. It runs after `JwtAuthGuard`, so the principal is set;
 * the IP fallback only matters if a route were ever made public by mistake.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const { principal, ip } = req as unknown as AuthenticatedRequest;
    return Promise.resolve(principal ? `user:${principal.userId}` : `ip:${ip ?? 'unknown'}`);
  }
}
