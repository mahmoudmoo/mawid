import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';

import { ErrorCode, type LoginInput, type Me, type SignupInput } from '@mawid/shared';

import { maskEmail } from '../common/logging/mask-email';
import { toMe } from '../users/to-me';
import { EmailTakenError, type UserRecord, UsersRepository } from '../users/users.repository';
import { PasswordHasher } from './password-hasher';
import { RefreshTokenRepository } from './refresh-token.repository';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS, TokenService } from './token.service';

/** The token pair of a session. The controller decides how it travels (cookies or JSON). */
export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  /** Access-token lifetime in seconds. */
  expiresIn: number;
}

/** What a successful signup/login/refresh produces. */
export interface AuthResult {
  user: Me;
  tokens: SessionTokens;
}

function invalidCredentials(): UnauthorizedException {
  return new UnauthorizedException({
    code: ErrorCode.INVALID_CREDENTIALS,
    message: 'Invalid email or password',
  });
}

function sessionExpired(): UnauthorizedException {
  return new UnauthorizedException({
    code: ErrorCode.SESSION_EXPIRED,
    message: 'Session expired, please sign in again',
  });
}

/**
 * Sign-up, login, refresh-token rotation and logout, for both session modes.
 *
 * Security model: a short-lived JWT access token plus an opaque refresh token that is rotated on
 * every use. All tokens of one login share a family. Presenting an already-rotated (revoked)
 * refresh token means two parties hold the same token — one of them stole it — so the whole
 * family is revoked (reuse detection) and both must sign in again.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /**
   * Creates a `PATIENT` account and starts a session. The role is never read from the input.
   *
   * @throws ConflictException (409 `EMAIL_TAKEN`) when the email is already registered.
   */
  async signup(input: SignupInput): Promise<AuthResult> {
    const passwordHash = await this.passwords.hash(input.password);
    let user: UserRecord;
    try {
      user = await this.users.createPatient({
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        locale: input.locale,
      });
    } catch (error) {
      if (error instanceof EmailTakenError) {
        throw new ConflictException({
          code: ErrorCode.EMAIL_TAKEN,
          message: 'An account with this email already exists',
        });
      }
      throw error;
    }
    return this.startSession(user);
  }

  /**
   * Checks credentials and starts a session.
   *
   * @throws UnauthorizedException `INVALID_CREDENTIALS` — identical for an unknown email, a
   * Google-only account and a wrong password, and every path runs one argon2 verification so
   * timing does not tell them apart either (account enumeration).
   */
  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.users.findByEmail(input.email);
    const valid =
      user?.passwordHash != null
        ? await this.passwords.verify(user.passwordHash, input.password)
        : await this.passwords.verifyDummy(input.password);
    if (!user || !valid) {
      // Masked email only: logs must not hold PII (Standards §10).
      this.logger.warn({ emailMasked: maskEmail(input.email) }, 'Failed login attempt');
      throw invalidCredentials();
    }
    return this.startSession(user);
  }

  /**
   * Exchanges a refresh token for a new access + refresh token pair (rotation).
   *
   * @throws UnauthorizedException `SESSION_EXPIRED` when the token is missing, unknown, expired
   * or reused; on reuse the token's whole family is revoked first.
   */
  async refresh(rawToken: string | undefined): Promise<AuthResult> {
    if (rawToken === undefined) {
      throw sessionExpired();
    }
    const hash = this.tokens.hashRefreshToken(rawToken);
    const stored = await this.refreshTokens.findByHash(hash);
    if (!stored || !this.tokens.hashesEqual(stored.tokenHash, hash)) {
      throw sessionExpired();
    }
    if (stored.revokedAt !== null) {
      await this.revokeFamily(stored.familyId, stored.userId);
      throw sessionExpired();
    }
    if (stored.expiresAt.getTime() <= Date.now()) {
      throw sessionExpired();
    }

    const user = await this.users.findById(stored.userId);
    if (!user) {
      throw sessionExpired();
    }
    const next = this.tokens.generateRefreshToken();
    const rotated = await this.refreshTokens.rotate(
      stored.id,
      this.newTokenRow(user.id, stored.familyId, next.hash),
    );
    if (!rotated) {
      // Another request rotated this token first: the same token was used twice.
      await this.revokeFamily(stored.familyId, stored.userId);
      throw sessionExpired();
    }
    return this.buildResult(user, next.token);
  }

  /** Revokes the presented refresh token, if any. Idempotent: signing out twice is fine. */
  async logout(rawToken: string | undefined): Promise<void> {
    if (rawToken === undefined) {
      return;
    }
    const hash = this.tokens.hashRefreshToken(rawToken);
    const stored = await this.refreshTokens.findByHash(hash);
    if (stored && this.tokens.hashesEqual(stored.tokenHash, hash)) {
      await this.refreshTokens.revoke(stored.id);
    }
  }

  /**
   * Starts a new session (a fresh refresh-token family) for a user another flow has already
   * authenticated, e.g. Google sign-in. Callers must have proven who the user is.
   */
  async startSession(user: UserRecord): Promise<AuthResult> {
    const refresh = this.tokens.generateRefreshToken();
    await this.refreshTokens.create(
      this.newTokenRow(user.id, this.tokens.newFamilyId(), refresh.hash),
    );
    return this.buildResult(user, refresh.token);
  }

  /** Role and clinic come from the database row, never from the request (Standards §10). */
  private buildResult(user: UserRecord, refreshToken: string): AuthResult {
    return {
      user: toMe(user),
      tokens: {
        accessToken: this.tokens.signAccessToken({
          userId: user.id,
          role: user.role,
          clinicId: user.clinicId,
        }),
        refreshToken,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      },
    };
  }

  private newTokenRow(userId: string, familyId: string, tokenHash: string) {
    return {
      userId,
      familyId,
      tokenHash,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    };
  }

  private async revokeFamily(familyId: string, userId: string): Promise<void> {
    const revoked = await this.refreshTokens.revokeFamily(familyId);
    // Ids and counts only: no email or token in logs (Standards §10).
    this.logger.warn({ userId, revoked }, 'Refresh token reuse detected; token family revoked');
  }
}
