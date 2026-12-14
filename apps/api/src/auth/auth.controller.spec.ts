import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';

import { AuthController } from './auth.controller';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { DemoSignInDto } from './dto/demo-sign-in.dto';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { SignupDto } from './dto/signup.dto';

import type { AuthCookies } from './auth-cookies';
import type { AuthResult, AuthService } from './auth.service';
import type { DemoAuthService } from './demo-auth.service';
import type { GoogleAuthService } from './google-auth.service';
import type { Request, Response } from 'express';

const user = {
  id: 'u1',
  fullName: 'Youssef Ali',
  email: 'youssef@mawid.example',
  phone: null,
  role: 'PATIENT' as const,
  clinicId: null,
  locale: 'ar' as const,
};
const tokens = { accessToken: 'jwt', refreshToken: 'opaque', expiresIn: 900 };
const result: AuthResult = { user, tokens };

function setup(mode: 'web' | 'mobile' = 'web') {
  const auth = {
    signup: jest.fn().mockResolvedValue(result),
    login: jest.fn().mockResolvedValue(result),
    refresh: jest.fn().mockResolvedValue(result),
    logout: jest.fn().mockResolvedValue(undefined),
  };
  const cookies = {
    set: jest.fn(),
    clear: jest.fn(),
    readRefreshToken: jest.fn().mockReturnValue('cookie-token'),
  };
  const googleAuth = { signIn: jest.fn().mockResolvedValue(result) };
  const demo = {
    signIn: jest.fn().mockResolvedValue(result),
    status: jest
      .fn()
      .mockReturnValue({ enabled: true, roles: ['PATIENT', 'DOCTOR', 'CLINIC_ADMIN'] }),
  };
  const controller = new AuthController(
    auth as unknown as AuthService,
    cookies as unknown as AuthCookies,
    googleAuth as unknown as GoogleAuthService,
    demo as unknown as DemoAuthService,
  );
  const headers: Record<string, string> = mode === 'mobile' ? { 'x-client': 'mobile' } : {};
  const fakeReq: unknown = { get: (name: string) => headers[name.toLowerCase()] };
  const fakeRes: unknown = {};
  return {
    controller,
    auth,
    googleAuth,
    demo,
    cookies,
    req: fakeReq as Request,
    res: fakeRes as Response,
  };
}

const signupBody = Object.assign(new SignupDto(), {
  fullName: 'Youssef Ali',
  email: 'youssef@mawid.example',
  password: 'longenough',
  locale: 'ar',
});
const loginBody = Object.assign(new LoginDto(), {
  email: 'youssef@mawid.example',
  password: 'longenough',
});
const googleBody = Object.assign(new GoogleSignInDto(), {
  idToken: 'google.id.token',
  locale: 'en',
});
const bodyWith = (refreshToken?: string) =>
  Object.assign(new RefreshDto(), refreshToken === undefined ? {} : { refreshToken });

describe('AuthController demo sign-in', () => {
  it('web mode: signs in by role, sets cookies and returns only the user', async () => {
    const { controller, demo, cookies, req, res } = setup();

    const body = Object.assign(new DemoSignInDto(), { role: 'DOCTOR' });
    await expect(controller.demoSignIn(body, req, res)).resolves.toEqual({ user });
    expect(demo.signIn).toHaveBeenCalledWith('DOCTOR');
    expect(cookies.set).toHaveBeenCalledWith(res, tokens);
  });

  it('mobile mode: returns the tokens in the body and sets no cookie', async () => {
    const { controller, cookies, req, res } = setup('mobile');

    const body = Object.assign(new DemoSignInDto(), { role: 'PATIENT' });
    await expect(controller.demoSignIn(body, req, res)).resolves.toEqual({ user, ...tokens });
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('reports the demo status', () => {
    const { controller } = setup();

    expect(controller.demoStatus()).toEqual({
      enabled: true,
      roles: ['PATIENT', 'DOCTOR', 'CLINIC_ADMIN'],
    });
  });

  it('is public and rate limited like the other sign-in routes', () => {
    const reflector = new Reflector();
    expect(reflector.get(IS_PUBLIC_KEY, AuthController)).toBe(true);
    const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, 'demoSignIn')
      ?.value as object;
    const guards = Reflect.getMetadata('__guards__', handler) as unknown[];
    expect(guards).toContain(ThrottlerGuard);
  });
});

describe('AuthController', () => {
  describe('web mode', () => {
    it('signup: passes the validated body, sets cookies and returns only the user', async () => {
      const { controller, auth, cookies, req, res } = setup();

      await expect(controller.signup(signupBody, req, res)).resolves.toEqual({ user });
      expect(auth.signup).toHaveBeenCalledWith(signupBody);
      expect(cookies.set).toHaveBeenCalledWith(res, tokens);
    });

    it('login: same contract', async () => {
      const { controller, auth, cookies, req, res } = setup();

      await expect(controller.login(loginBody, req, res)).resolves.toEqual({ user });
      expect(auth.login).toHaveBeenCalledWith(loginBody);
      expect(cookies.set).toHaveBeenCalledWith(res, tokens);
    });

    it('google: passes the validated body to GoogleAuthService and sets cookies', async () => {
      const { controller, googleAuth, cookies, req, res } = setup();

      await expect(controller.googleSignIn(googleBody, req, res)).resolves.toEqual({ user });
      expect(googleAuth.signIn).toHaveBeenCalledWith(googleBody);
      expect(cookies.set).toHaveBeenCalledWith(res, tokens);
    });

    it('google: lets service errors through untouched (the filter maps them)', async () => {
      const { controller, googleAuth, cookies, req, res } = setup();
      googleAuth.signIn.mockRejectedValue(
        new UnauthorizedException({ code: 'GOOGLE_TOKEN_INVALID' }),
      );

      await expect(controller.googleSignIn(googleBody, req, res)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(cookies.set).not.toHaveBeenCalled();
    });

    it('refresh: reads the cookie, never the body', async () => {
      const { controller, auth, req, res } = setup();

      await controller.refresh(bodyWith('body-token'), req, res);

      expect(auth.refresh).toHaveBeenCalledWith('cookie-token');
    });

    it('refresh: clears the cookies and rethrows when the session is dead', async () => {
      const { controller, auth, cookies, req, res } = setup();
      auth.refresh.mockRejectedValue(new UnauthorizedException());

      await expect(controller.refresh(bodyWith(), req, res)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(cookies.clear).toHaveBeenCalledWith(res);
    });

    it('logout: revokes the cookie token and clears the cookies', async () => {
      const { controller, auth, cookies, req, res } = setup();

      await controller.logout(bodyWith(), req, res);

      expect(auth.logout).toHaveBeenCalledWith('cookie-token');
      expect(cookies.clear).toHaveBeenCalledWith(res);
    });
  });

  describe('mobile mode', () => {
    it('signup and login return the token pair and never set cookies', async () => {
      const { controller, cookies, req, res } = setup('mobile');

      await expect(controller.signup(signupBody, req, res)).resolves.toEqual({ user, ...tokens });
      await expect(controller.login(loginBody, req, res)).resolves.toEqual({ user, ...tokens });
      expect(cookies.set).not.toHaveBeenCalled();
    });

    it('google: returns the token pair and never sets cookies', async () => {
      const { controller, cookies, req, res } = setup('mobile');

      await expect(controller.googleSignIn(googleBody, req, res)).resolves.toEqual({
        user,
        ...tokens,
      });
      expect(cookies.set).not.toHaveBeenCalled();
    });

    it('refresh: reads the body token, never the cookie, and clears nothing on failure', async () => {
      const { controller, auth, cookies, req, res } = setup('mobile');

      await expect(controller.refresh(bodyWith('body-token'), req, res)).resolves.toEqual({
        user,
        ...tokens,
      });
      expect(auth.refresh).toHaveBeenCalledWith('body-token');

      auth.refresh.mockRejectedValue(new UnauthorizedException());
      await expect(controller.refresh(bodyWith(), req, res)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(auth.refresh).toHaveBeenLastCalledWith(undefined);
      expect(cookies.readRefreshToken).not.toHaveBeenCalled();
      expect(cookies.clear).not.toHaveBeenCalled();
    });

    it('logout: revokes the body token and touches no cookie', async () => {
      const { controller, auth, cookies, req, res } = setup('mobile');

      await controller.logout(bodyWith('body-token'), req, res);

      expect(auth.logout).toHaveBeenCalledWith('body-token');
      expect(cookies.clear).not.toHaveBeenCalled();
    });
  });

  it('is public (it starts sessions) and rate limits signup, login and Google sign-in only', () => {
    const reflector = new Reflector();
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, AuthController)).toBe(true);
    const guardsOf = (name: keyof AuthController) =>
      reflector.get<unknown[] | undefined>(
        '__guards__',
        Reflect.get(AuthController.prototype, name) as () => unknown,
      );
    expect(guardsOf('signup')).toEqual([ThrottlerGuard]);
    expect(guardsOf('login')).toEqual([ThrottlerGuard]);
    expect(guardsOf('googleSignIn')).toEqual([ThrottlerGuard]);
    expect(guardsOf('refresh')).toBeUndefined();
  });
});
