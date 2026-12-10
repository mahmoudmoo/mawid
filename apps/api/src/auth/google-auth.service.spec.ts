import {
  ConflictException,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { IdentityConflictError, type AuthIdentityRepository } from './auth-identity.repository';
import {
  type GoogleClaims,
  GoogleSignInDisabledError,
  GoogleTokenInvalidError,
  GoogleTokenVerifier,
} from './google/google-token-verifier';
import { displayNameFrom, GoogleAuthService } from './google-auth.service';

import type { UserRecord, UsersRepository } from '../users/users.repository';
import type { AuthResult, AuthService } from './auth.service';

const claims: GoogleClaims = {
  subject: 'google-sub-1',
  email: 'nour@gmail.example',
  emailVerified: true,
  name: 'Nour Hassan',
};

function userRecord(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: 'u1',
    email: claims.email,
    fullName: 'Nour Hassan',
    phone: null,
    passwordHash: null,
    role: 'PATIENT',
    clinicId: null,
    locale: 'ar',
    doctor: null,
    ...overrides,
  };
}

/** A real subclass, so the service receives a proper `GoogleTokenVerifier` instance. */
class StubVerifier extends GoogleTokenVerifier {
  verify = jest.fn<Promise<GoogleClaims>, [string]>().mockResolvedValue(claims);
}

function setup() {
  const verifier = new StubVerifier();
  const identities = {
    findUserByGoogleSubject: jest.fn().mockResolvedValue(null),
    hasGoogleIdentity: jest.fn().mockResolvedValue(false),
    linkGoogle: jest.fn().mockResolvedValue(undefined),
    createGooglePatient: jest.fn().mockResolvedValue(userRecord({ id: 'new' })),
  };
  const users = { findByEmail: jest.fn().mockResolvedValue(null) };
  const auth = {
    startSession: jest.fn((user: UserRecord): Promise<AuthResult> =>
      Promise.resolve({
        user: { ...user, doctorId: undefined },
        tokens: { accessToken: 'a', refreshToken: 'r', expiresIn: 900 },
      }),
    ),
  };
  const service = new GoogleAuthService(
    verifier,
    identities as unknown as AuthIdentityRepository,
    users as unknown as UsersRepository,
    auth as unknown as AuthService,
  );
  return { service, verifier, identities, users, auth };
}

async function rejectionOf(promise: Promise<unknown>): Promise<{ error: unknown; code: unknown }> {
  try {
    await promise;
  } catch (error) {
    const response = (error as { getResponse?: () => { code?: string } }).getResponse?.();
    return { error, code: response?.code };
  }
  throw new Error('expected a rejection');
}

describe('GoogleAuthService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates a PATIENT for a new Google account, with the name and locale from the sign-in', async () => {
    const { service, identities, auth } = setup();

    await service.signIn({ idToken: 'tok', locale: 'en' });

    expect(identities.createGooglePatient).toHaveBeenCalledWith({
      fullName: 'Nour Hassan',
      email: 'nour@gmail.example',
      locale: 'en',
      subject: 'google-sub-1',
    });
    expect(auth.startSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
  });

  it('defaults a new account to Arabic when the client sent no locale', async () => {
    const { service, identities } = setup();

    await service.signIn({ idToken: 'tok' });

    expect(identities.createGooglePatient).toHaveBeenCalledWith(
      expect.objectContaining({ locale: 'ar' }),
    );
  });

  it('signs into the user already linked to this Google account', async () => {
    const { service, identities, users, auth } = setup();
    const linked = userRecord({ id: 'linked', role: 'CLINIC_ADMIN', clinicId: 'c1' });
    identities.findUserByGoogleSubject.mockResolvedValue(linked);

    await service.signIn({ idToken: 'tok' });

    expect(identities.findUserByGoogleSubject).toHaveBeenCalledWith('google-sub-1');
    expect(users.findByEmail).not.toHaveBeenCalled();
    expect(identities.createGooglePatient).not.toHaveBeenCalled();
    expect(auth.startSession).toHaveBeenCalledWith(linked);
  });

  it('links Google to an existing email account and keeps its password and role', async () => {
    const { service, identities, users, auth } = setup();
    const existing = userRecord({ id: 'pw-user', passwordHash: '$argon2id$x' });
    users.findByEmail.mockResolvedValue(existing);

    await service.signIn({ idToken: 'tok' });

    expect(users.findByEmail).toHaveBeenCalledWith('nour@gmail.example');
    expect(identities.linkGoogle).toHaveBeenCalledWith('pw-user', 'google-sub-1');
    expect(identities.createGooglePatient).not.toHaveBeenCalled();
    expect(auth.startSession).toHaveBeenCalledWith(existing);
  });

  it('never uses a token to reach a user with a different email', async () => {
    const { service, users, identities, auth } = setup();
    const victim = userRecord({ id: 'victim', email: 'victim@mawid.example' });
    users.findByEmail.mockImplementation((email: string) =>
      Promise.resolve(email === victim.email ? victim : null),
    );

    await service.signIn({ idToken: 'tok' });

    expect(users.findByEmail).toHaveBeenCalledTimes(1);
    expect(users.findByEmail).toHaveBeenCalledWith(claims.email);
    expect(identities.linkGoogle).not.toHaveBeenCalled();
    expect(auth.startSession).not.toHaveBeenCalledWith(victim);
  });

  it('refuses to link a second Google account to an email that already has one (409)', async () => {
    const { service, users, identities, auth } = setup();
    users.findByEmail.mockResolvedValue(userRecord({ id: 'other' }));
    identities.hasGoogleIdentity.mockResolvedValue(true);

    const { error, code } = await rejectionOf(service.signIn({ idToken: 'tok' }));

    expect(error).toBeInstanceOf(ConflictException);
    expect(code).toBe('CONFLICT');
    expect(identities.linkGoogle).not.toHaveBeenCalled();
    expect(auth.startSession).not.toHaveBeenCalled();
  });

  it('returns 403 GOOGLE_EMAIL_UNVERIFIED and touches no account when email_verified is false', async () => {
    const { service, verifier, users, identities } = setup();
    verifier.verify.mockResolvedValue({ ...claims, emailVerified: false });

    const { error, code } = await rejectionOf(service.signIn({ idToken: 'tok' }));

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(code).toBe('GOOGLE_EMAIL_UNVERIFIED');
    expect(users.findByEmail).not.toHaveBeenCalled();
    expect(identities.findUserByGoogleSubject).not.toHaveBeenCalled();
  });

  it.each([
    ['wrong audience', 'Wrong recipient, payload audience != requiredAudience'],
    ['expired', 'Token used too late'],
    ['bad signature', 'Invalid token signature'],
  ])('maps a %s token to 401 GOOGLE_TOKEN_INVALID', async (_case, reason) => {
    const { service, verifier, auth } = setup();
    verifier.verify.mockRejectedValue(new GoogleTokenInvalidError(reason));

    const { error, code } = await rejectionOf(service.signIn({ idToken: 'tok' }));

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(code).toBe('GOOGLE_TOKEN_INVALID');
    expect(auth.startSession).not.toHaveBeenCalled();
  });

  it('maps a deployment without client ids to 503 GOOGLE_SIGN_IN_DISABLED', async () => {
    const { service, verifier } = setup();
    verifier.verify.mockRejectedValue(new GoogleSignInDisabledError());

    const { error, code } = await rejectionOf(service.signIn({ idToken: 'tok' }));

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(code).toBe('GOOGLE_SIGN_IN_DISABLED');
  });

  it('lets an unexpected verifier failure (Google unreachable) through as a 500', async () => {
    const { service, verifier } = setup();
    const outage = new Error('getaddrinfo ENOTFOUND www.googleapis.com');
    verifier.verify.mockRejectedValue(outage);

    await expect(service.signIn({ idToken: 'tok' })).rejects.toBe(outage);
  });

  it('re-reads once when a concurrent sign-in created the account first', async () => {
    const { service, identities, auth } = setup();
    const winner = userRecord({ id: 'winner' });
    identities.createGooglePatient.mockRejectedValueOnce(new IdentityConflictError());
    identities.findUserByGoogleSubject.mockResolvedValueOnce(null).mockResolvedValueOnce(winner);

    await service.signIn({ idToken: 'tok' });

    expect(identities.findUserByGoogleSubject).toHaveBeenCalledTimes(2);
    expect(auth.startSession).toHaveBeenCalledWith(winner);
  });

  it('gives up after one retry instead of looping', async () => {
    const { service, identities } = setup();
    identities.createGooglePatient.mockRejectedValue(new IdentityConflictError());

    await expect(service.signIn({ idToken: 'tok' })).rejects.toBeInstanceOf(IdentityConflictError);
    expect(identities.createGooglePatient).toHaveBeenCalledTimes(2);
  });

  it('rethrows repository errors that are not conflicts', async () => {
    const { service, identities } = setup();
    const boom = new Error('db down');
    identities.findUserByGoogleSubject.mockRejectedValue(boom);

    await expect(service.signIn({ idToken: 'tok' })).rejects.toBe(boom);
  });
});

describe('displayNameFrom', () => {
  it('uses the token name', () => {
    expect(displayNameFrom(claims)).toBe('Nour Hassan');
  });

  it('falls back to the email local part when Google sent no name', () => {
    expect(displayNameFrom({ ...claims, name: undefined })).toBe('nour');
  });

  it('cuts a long name to the signup maximum', () => {
    expect(displayNameFrom({ ...claims, name: 'N'.repeat(200) })).toHaveLength(80);
  });

  it('uses the whole email when the name would be shorter than the signup minimum', () => {
    expect(displayNameFrom({ ...claims, name: 'N', email: 'n@x.example' })).toBe('n@x.example');
  });
});
