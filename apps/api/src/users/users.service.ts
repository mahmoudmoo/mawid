import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';

import { ErrorCode, type Me, type UpdateMeInput } from '@mawid/shared';

import { toMe } from './to-me';
import { UsersRepository } from './users.repository';

import type { AuthPrincipal } from '../auth/principal';

function userGone(): UnauthorizedException {
  return new UnauthorizedException('Authentication required');
}

/** The signed-in user's own profile (`GET /me`, `PATCH /me`). */
@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  /**
   * The current user, read fresh from the database (role, clinic and doctor link included).
   *
   * @throws UnauthorizedException when the user was deleted after the token was issued.
   */
  async me(principal: AuthPrincipal): Promise<Me> {
    const user = await this.users.findById(principal.userId);
    if (!user) {
      throw userGone();
    }
    return toMe(user);
  }

  /**
   * Updates name, phone and/or locale of the current user. Only the token's user id is used, so
   * nobody can edit another account, and role/clinic/email are not part of the schema.
   *
   * Demo accounts (MAW-25) are shared by every visitor, so they may only switch their language:
   * a changed name or phone would show up for the next recruiter.
   *
   * @throws ForbiddenException `DEMO_RESTRICTED` a demo account tried to change name or phone.
   * @throws UnauthorizedException when the user was deleted after the token was issued.
   */
  async updateMe(principal: AuthPrincipal, input: UpdateMeInput): Promise<Me> {
    const touchesIdentity = input.fullName !== undefined || input.phone !== undefined;
    if (touchesIdentity && (await this.users.isDemo(principal.userId))) {
      throw new ForbiddenException({
        code: ErrorCode.DEMO_RESTRICTED,
        message: 'Demo accounts cannot change their name or phone',
      });
    }
    const user = await this.users.updateProfile(principal.userId, input);
    if (!user) {
      throw userGone();
    }
    return toMe(user);
  }
}
