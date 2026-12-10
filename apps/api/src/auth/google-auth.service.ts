import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import {
  ErrorCode,
  FULL_NAME_MAX_LENGTH,
  FULL_NAME_MIN_LENGTH,
  type GoogleSignInInput,
} from '@mawid/shared';

import { UsersRepository, type UserRecord } from '../users/users.repository';
import { AuthIdentityRepository, IdentityConflictError } from './auth-identity.repository';
import { type AuthResult, AuthService } from './auth.service';
import {
  type GoogleClaims,
  GoogleSignInDisabledError,
  GoogleTokenInvalidError,
  GoogleTokenVerifier,
} from './google/google-token-verifier';

/**
 * Display name for a new account: the token's name, else the email's local part, padded or cut
 * to the signup rules so a Google profile can never produce a row email signup could not.
 */
export function displayNameFrom(claims: GoogleClaims): string {
  const base = claims.name ?? claims.email.split('@')[0] ?? '';
  const name = base.slice(0, FULL_NAME_MAX_LENGTH).trim();
  return name.length >= FULL_NAME_MIN_LENGTH ? name : claims.email.slice(0, FULL_NAME_MAX_LENGTH);
}

/**
 * "Continue with Google" for both apps and the dashboard.
 *
 * Security model (Standards §10, ADR 0004): only a Google-verified ID token is trusted, never an
 * email or name sent by the client. A Google account is identified by its `sub`, so a token
 * signs into the user that `sub` is linked to whatever email it carries now. Linking by email
 * happens only when Google vouches for the email (`email_verified`) and the account has no other
 * Google account linked, so a recycled address cannot take over an existing link. New accounts
 * are always `PATIENT`: Google never grants staff rights.
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly verifier: GoogleTokenVerifier,
    private readonly identities: AuthIdentityRepository,
    private readonly users: UsersRepository,
    private readonly auth: AuthService,
  ) {}

  /**
   * Verifies the Google ID token, finds/links/creates the user and starts a session.
   *
   * @throws UnauthorizedException 401 `GOOGLE_TOKEN_INVALID` for a token that fails verification.
   * @throws ForbiddenException 403 `GOOGLE_EMAIL_UNVERIFIED` when Google has not verified the email.
   * @throws ConflictException 409 `CONFLICT` when the email's account is linked to another Google account.
   * @throws ServiceUnavailableException 503 `GOOGLE_SIGN_IN_DISABLED` when no client ids are configured.
   */
  async signIn(input: GoogleSignInInput): Promise<AuthResult> {
    const claims = await this.verify(input.idToken);
    if (!claims.emailVerified) {
      throw new ForbiddenException({
        code: ErrorCode.GOOGLE_EMAIL_UNVERIFIED,
        message: 'Your Google account email is not verified',
      });
    }
    const user = await this.resolveUser(claims, input);
    return this.auth.startSession(user);
  }

  private async verify(idToken: string): Promise<GoogleClaims> {
    try {
      return await this.verifier.verify(idToken);
    } catch (error) {
      if (error instanceof GoogleTokenInvalidError) {
        // The reason is for operators; the client only learns that the token was rejected.
        this.logger.warn({ reason: error.message }, 'Google ID token rejected');
        throw new UnauthorizedException({
          code: ErrorCode.GOOGLE_TOKEN_INVALID,
          message: 'Google sign-in failed, please try again',
        });
      }
      if (error instanceof GoogleSignInDisabledError) {
        throw new ServiceUnavailableException({
          code: ErrorCode.GOOGLE_SIGN_IN_DISABLED,
          message: 'Google sign-in is not available right now',
        });
      }
      throw error;
    }
  }

  /**
   * Two taps can race through "not found → create". The unique constraints let only one write
   * win; the loser re-reads once and signs into the row the winner created.
   */
  private async resolveUser(claims: GoogleClaims, input: GoogleSignInInput): Promise<UserRecord> {
    try {
      return await this.findLinkOrCreate(claims, input);
    } catch (error) {
      if (error instanceof IdentityConflictError) {
        return this.findLinkOrCreate(claims, input);
      }
      throw error;
    }
  }

  private async findLinkOrCreate(
    claims: GoogleClaims,
    input: GoogleSignInInput,
  ): Promise<UserRecord> {
    const linked = await this.identities.findUserByGoogleSubject(claims.subject);
    if (linked) {
      return linked;
    }

    const existing = await this.users.findByEmail(claims.email);
    if (existing) {
      if (await this.identities.hasGoogleIdentity(existing.id)) {
        // Same email, different Google account (e.g. an address re-issued by its domain).
        // Linking a second one would hand the account to whoever holds the address now.
        this.logger.warn({ userId: existing.id }, 'Google sign-in refused: email linked elsewhere');
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'This email is already linked to a different Google account',
        });
      }
      await this.identities.linkGoogle(existing.id, claims.subject);
      this.logger.log({ userId: existing.id }, 'Google account linked to existing user');
      return existing;
    }

    const created = await this.identities.createGooglePatient({
      fullName: displayNameFrom(claims),
      email: claims.email,
      locale: input.locale ?? 'ar',
      subject: claims.subject,
    });
    this.logger.log({ userId: created.id }, 'Patient created with Google');
    return created;
  }
}
