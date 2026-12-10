import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ID_TOKEN_MAX_LENGTH,
  GoogleSignInSchema,
  LoginSchema,
  MeSchema,
  MobileSessionSchema,
  PASSWORD_MAX_LENGTH,
  PasswordSchema,
  RefreshBodySchema,
  SignupSchema,
  UpdateMeSchema,
} from './auth';

const signup = {
  fullName: '  Youssef Ali ',
  email: ' Youssef.Ali@Mawid.Example ',
  password: 'correct horse',
  locale: 'ar',
};

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('SignupSchema', () => {
  it('trims the name and normalises the email', () => {
    expect(SignupSchema.parse(signup)).toEqual({
      fullName: 'Youssef Ali',
      email: 'youssef.ali@mawid.example',
      password: 'correct horse',
      locale: 'ar',
    });
  });

  it('strips a client-supplied role, so signup can never pick its own role', () => {
    const parsed = SignupSchema.parse({ ...signup, role: 'CLINIC_ADMIN', clinicId: 'c1' });

    expect(parsed).not.toHaveProperty('role');
    expect(parsed).not.toHaveProperty('clinicId');
  });

  it.each([
    [{ fullName: 'A' }, 'fullNameTooShort'],
    [{ fullName: 'x'.repeat(81) }, 'fullNameTooLong'],
    [{ email: 'not-an-email' }, 'emailInvalid'],
    [{ email: `${'a'.repeat(250)}@x.eg` }, 'emailInvalid'],
    [{ password: 'short' }, 'passwordTooShort'],
  ])('rejects %o with %s', (override, message) => {
    expect(firstMessage(SignupSchema.safeParse({ ...signup, ...override }))).toBe(message);
  });

  it('rejects an unsupported locale', () => {
    expect(SignupSchema.safeParse({ ...signup, locale: 'fr' }).success).toBe(false);
  });
});

describe('PasswordSchema (password policy)', () => {
  it('accepts exactly 8 and up to the maximum length', () => {
    expect(PasswordSchema.safeParse('12345678').success).toBe(true);
    expect(PasswordSchema.safeParse('x'.repeat(PASSWORD_MAX_LENGTH)).success).toBe(true);
  });

  it('rejects 7 characters and anything over the maximum (bounded hashing cost)', () => {
    expect(firstMessage(PasswordSchema.safeParse('1234567'))).toBe('passwordTooShort');
    expect(firstMessage(PasswordSchema.safeParse('x'.repeat(PASSWORD_MAX_LENGTH + 1)))).toBe(
      'passwordTooLong',
    );
  });
});

describe('LoginSchema', () => {
  it('only checks the password for presence', () => {
    expect(LoginSchema.parse({ email: 'A@B.eg', password: 'x' })).toEqual({
      email: 'a@b.eg',
      password: 'x',
    });
    expect(firstMessage(LoginSchema.safeParse({ email: 'a@b.eg', password: '' }))).toBe(
      'passwordRequired',
    );
  });
});

describe('GoogleSignInSchema', () => {
  it('accepts an ID token with an optional locale', () => {
    expect(GoogleSignInSchema.parse({ idToken: ' a.b.c ' })).toEqual({ idToken: 'a.b.c' });
    expect(GoogleSignInSchema.parse({ idToken: 'a.b.c', locale: 'en' }).locale).toBe('en');
  });

  it('rejects an empty or oversized token', () => {
    expect(GoogleSignInSchema.safeParse({ idToken: '' }).success).toBe(false);
    expect(
      GoogleSignInSchema.safeParse({ idToken: 'x'.repeat(GOOGLE_ID_TOKEN_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });

  it('strips client-sent identity fields: name and email only come from the verified token', () => {
    expect(
      GoogleSignInSchema.parse({
        idToken: 't',
        email: 'admin@mawid.example',
        role: 'CLINIC_ADMIN',
      }),
    ).toEqual({ idToken: 't' });
  });
});

describe('RefreshBodySchema', () => {
  it('accepts an empty body (cookie mode) and a token (bearer mode)', () => {
    expect(RefreshBodySchema.parse(undefined)).toEqual({});
    expect(RefreshBodySchema.parse({})).toEqual({});
    expect(RefreshBodySchema.parse({ refreshToken: 'abc' })).toEqual({ refreshToken: 'abc' });
  });

  it('rejects an empty or oversized token', () => {
    expect(RefreshBodySchema.safeParse({ refreshToken: '' }).success).toBe(false);
    expect(RefreshBodySchema.safeParse({ refreshToken: 'x'.repeat(513) }).success).toBe(false);
  });
});

describe('UpdateMeSchema', () => {
  it('accepts a partial update and clearing the phone', () => {
    expect(UpdateMeSchema.parse({ locale: 'en' })).toEqual({ locale: 'en' });
    expect(UpdateMeSchema.parse({ phone: null })).toEqual({ phone: null });
    expect(UpdateMeSchema.parse({ phone: ' +20 100 123 4567 ' })).toEqual({
      phone: '+20 100 123 4567',
    });
  });

  it('rejects an empty update, a bad phone and an unknown role field', () => {
    expect(firstMessage(UpdateMeSchema.safeParse({}))).toBe('nothingToUpdate');
    expect(firstMessage(UpdateMeSchema.safeParse({ role: 'CLINIC_ADMIN' }))).toBe(
      'nothingToUpdate',
    );
    expect(firstMessage(UpdateMeSchema.safeParse({ phone: 'call me' }))).toBe('phoneInvalid');
  });
});

describe('session schemas', () => {
  const user = {
    id: 'u1',
    fullName: 'Youssef Ali',
    email: 'youssef.ali@mawid.example',
    phone: null,
    role: 'PATIENT',
    clinicId: null,
    locale: 'ar',
  };

  it('describes /me with an optional doctorId', () => {
    expect(MeSchema.parse(user)).toEqual(user);
    expect(MeSchema.parse({ ...user, role: 'DOCTOR', clinicId: 'c1', doctorId: 'd1' })).toEqual(
      expect.objectContaining({ doctorId: 'd1' }),
    );
  });

  it('requires the token pair in mobile mode', () => {
    expect(
      MobileSessionSchema.safeParse({ user, accessToken: 'a', refreshToken: 'r', expiresIn: 900 })
        .success,
    ).toBe(true);
    expect(MobileSessionSchema.safeParse({ user }).success).toBe(false);
  });
});
