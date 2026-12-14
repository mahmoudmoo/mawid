import { Injectable, NotFoundException } from '@nestjs/common';

import { type DemoStatus, ErrorCode, type Role, RoleSchema } from '@mawid/shared';

import { AppConfigService } from '../config/app-config.service';
import { UsersRepository } from '../users/users.repository';
import { type AuthResult, AuthService } from './auth.service';

/**
 * One-tap demo sign-in (MAW-25): a recruiter tries Mawid as a patient, a doctor or the clinic
 * admin without an account.
 *
 * Security: this is passwordless sign-in, so it is off unless `DEMO_MODE=true` (anything else
 * answers 404, as if the route did not exist) and it can only ever reach accounts the seed
 * flagged `isDemo` — the body carries a role, never an email or id. The demo accounts hold fake
 * data only; their restrictions live next to the data they protect (UsersService, AgentChatService).
 */
@Injectable()
export class DemoAuthService {
  constructor(
    private readonly config: AppConfigService,
    private readonly users: UsersRepository,
    private readonly auth: AuthService,
  ) {}

  /** Whether the sign-in screens should offer the demo buttons. @throws NotFoundException when off. */
  status(): DemoStatus {
    this.assertEnabled();
    return { enabled: true, roles: RoleSchema.options };
  }

  /**
   * Starts a session for the seeded demo account of `role`.
   *
   * @throws NotFoundException demo mode is off, or the database has no seeded demo account.
   */
  async signIn(role: Role): Promise<AuthResult> {
    this.assertEnabled();
    const user = await this.users.findDemoByRole(role);
    if (!user) {
      throw notFound();
    }
    return this.auth.startSession(user);
  }

  private assertEnabled(): void {
    if (!this.config.get('DEMO_MODE')) {
      throw notFound();
    }
  }
}

function notFound(): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Not found' });
}
