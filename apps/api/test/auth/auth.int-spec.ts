// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { createHash } from 'node:crypto';

import { Controller, Get, type INestApplication, Logger, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, MeSchema, MobileSessionSchema, WebSessionSchema } from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CurrentClinicId } from '../../src/auth/clinic-scope';
import { Roles } from '../../src/auth/decorators/roles.decorator';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { useTestDatabase } from '../db';
import { createClinic, createClinicAdmin, createDoctor, createUser } from '../factories';
import { CookieJar, setCookies } from './cookies';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

/** Test-only routes proving `RolesGuard` and the clinic-scope helper are wired globally. */
@Controller('__test/clinic')
class ClinicProbeController {
  @Get('admin')
  @Roles('CLINIC_ADMIN')
  admin(@CurrentClinicId() clinicId: string): { clinicId: string } {
    return { clinicId };
  }

  @Get('staff')
  @Roles('CLINIC_ADMIN', 'DOCTOR')
  staff(@CurrentClinicId() clinicId: string): { clinicId: string } {
    return { clinicId };
  }
}

@Module({ controllers: [ClinicProbeController] })
class ClinicProbeModule {}

describe('Auth (integration)', () => {
  const db = useTestDatabase();
  const hasher = new PasswordHasher();
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  /** A browser on the dashboard origin. */
  const web = {
    post: (path: string) => request(server()).post(path).set('Origin', ORIGIN),
    patch: (path: string) => request(server()).patch(path).set('Origin', ORIGIN),
    get: (path: string) => request(server()).get(path),
  };
  /** The Flutter app: no Origin, no cookies, `X-Client: mobile`. */
  const mobile = {
    post: (path: string) => request(server()).post(path).set('X-Client', 'mobile'),
    patch: (path: string) => request(server()).patch(path).set('X-Client', 'mobile'),
    get: (path: string) => request(server()).get(path).set('X-Client', 'mobile'),
  };

  const signupBody = (email = 'youssef.ali@mawid.example') => ({
    fullName: 'Youssef Ali',
    email,
    password: PASSWORD,
    locale: 'ar',
  });

  async function mobileLogin(email: string) {
    const res = await mobile.post('/auth/login').send({ email, password: PASSWORD }).expect(200);
    return MobileSessionSchema.parse(res.body);
  }

  beforeAll(async () => {
    passwordHash = await hasher.hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ClinicProbeModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('demo mode off (the default)', () => {
    it('answers 404 to POST and GET /auth/demo and issues no session', async () => {
      await db.prisma.user.create({
        data: {
          email: 'demo.patient@mawid.example',
          fullName: 'Demo Patient',
          role: 'PATIENT',
          isDemo: true,
        },
      });

      const post = await mobile.post('/auth/demo').send({ role: 'PATIENT' });
      const get = await mobile.get('/auth/demo');

      expect(post.status).toBe(404);
      expect(get.status).toBe(404);
      expect(post.body).not.toHaveProperty('accessToken');
      await expect(db.prisma.refreshToken.count()).resolves.toBe(0);
    });
  });

  describe('POST /auth/signup', () => {
    it('creates a PATIENT with an argon2id hash and starts a cookie session', async () => {
      const res = await web
        .post('/auth/signup')
        .send({ ...signupBody(), email: ' Youssef.Ali@Mawid.Example ' })
        .expect(201);

      expect(WebSessionSchema.parse(res.body).user).toMatchObject({
        email: 'youssef.ali@mawid.example',
        role: 'PATIENT',
        clinicId: null,
        locale: 'ar',
      });
      expect(res.body).not.toHaveProperty('accessToken');
      const row = await db.prisma.user.findUniqueOrThrow({
        where: { email: 'youssef.ali@mawid.example' },
      });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('ignores role and clinicId sent by the client', async () => {
      const clinic = await createClinic(db.prisma);

      const res = await web
        .post('/auth/signup')
        .send({ ...signupBody(), role: 'CLINIC_ADMIN', clinicId: clinic.id })
        .expect(201);

      expect(res.body).toMatchObject({ user: { role: 'PATIENT', clinicId: null } });
      const row = await db.prisma.user.findFirstOrThrow();
      expect(row).toMatchObject({ role: 'PATIENT', clinicId: null });
    });

    it('returns 400 VALIDATION_ERROR for a short password or a bad email', async () => {
      const res = await web
        .post('/auth/signup')
        .send({ ...signupBody('not-an-email'), password: 'short' })
        .expect(400);

      const { error } = ApiErrorSchema.parse(res.body);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details?.map((detail) => detail.path).sort()).toEqual(['email', 'password']);
      expect(await db.prisma.user.count()).toBe(0);
    });

    it('returns 409 EMAIL_TAKEN for an existing email in any case', async () => {
      await createUser(db.prisma, { email: 'taken@mawid.example' });

      const res = await web
        .post('/auth/signup')
        .send(signupBody('Taken@Mawid.Example'))
        .expect(409);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('EMAIL_TAKEN');
    });

    it('answers the token pair as JSON and sets no cookie in mobile mode', async () => {
      const res = await mobile.post('/auth/signup').send(signupBody()).expect(201);

      const session = MobileSessionSchema.parse(res.body);
      expect(session.expiresIn).toBe(900);
      expect(session.user.role).toBe('PATIENT');
      expect(res.headers['set-cookie']).toBeUndefined();
    });
  });

  describe('session cookies (web mode)', () => {
    it('are HttpOnly, SameSite, correctly scoped, and not Secure over plain HTTP in tests', async () => {
      const res = await web.post('/auth/signup').send(signupBody()).expect(201);
      const cookies = setCookies(res);

      expect(cookies.get('access_token')?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Lax',
        path: '/',
        'max-age': '900',
      });
      expect(cookies.get('refresh_token')?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Strict',
        path: '/api/auth',
        'max-age': String(30 * 24 * 3600),
      });
      expect(cookies.get('has_session')?.value).toBe('1');
      // `Secure` is set when NODE_ENV=production (unit-tested in auth-cookies.spec.ts).
      expect(cookies.get('access_token')?.attributes.secure).toBeUndefined();
    });

    it('signup → me → refresh (rotation) → logout → refresh fails', async () => {
      const jar = new CookieJar();
      jar.store(await web.post('/auth/signup').send(signupBody()).expect(201));
      const firstRefresh = jar.get('refresh_token');

      const me = await web.get('/me').set('Cookie', jar.header()).expect(200);
      expect(MeSchema.parse(me.body).email).toBe('youssef.ali@mawid.example');

      const refreshed = await web.post('/auth/refresh').set('Cookie', jar.header()).expect(200);
      expect(WebSessionSchema.parse(refreshed.body).user.fullName).toBe('Youssef Ali');
      jar.store(refreshed);
      expect(jar.get('refresh_token')).not.toBe(firstRefresh);

      const out = await web.post('/auth/logout').set('Cookie', jar.header()).expect(204);
      const cleared = setCookies(out);
      expect(cleared.get('access_token')?.value).toBe('');
      expect(cleared.get('refresh_token')?.attributes.path).toBe('/api/auth');

      const after = await web
        .post('/auth/refresh')
        .set('Cookie', `refresh_token=${jar.get('refresh_token') ?? ''}`)
        .expect(401);
      expect(ApiErrorSchema.parse(after.body).error.code).toBe('SESSION_EXPIRED');
    });

    it('stores only the SHA-256 of refresh tokens', async () => {
      const jar = new CookieJar().store(
        await web.post('/auth/signup').send(signupBody()).expect(201),
      );
      const raw = jar.get('refresh_token') ?? '';

      const rows = await db.prisma.refreshToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.tokenHash).toBe(createHash('sha256').update(raw).digest('hex'));
      expect(JSON.stringify(rows)).not.toContain(raw);
    });

    it('refresh without a cookie or with garbage answers 401 and clears the cookies', async () => {
      const none = await web.post('/auth/refresh').expect(401);
      expect(ApiErrorSchema.parse(none.body).error.code).toBe('SESSION_EXPIRED');
      expect(setCookies(none).get('access_token')?.value).toBe('');

      await web.post('/auth/refresh').set('Cookie', 'refresh_token=garbage').expect(401);
    });

    it('refresh ignores a body token in web mode', async () => {
      const session = await mobile.post('/auth/signup').send(signupBody()).expect(201);
      const { refreshToken } = MobileSessionSchema.parse(session.body);

      await web.post('/auth/refresh').send({ refreshToken }).expect(401);
    });

    it('logout without a session still answers 204', async () => {
      await web.post('/auth/logout').expect(204);
    });
  });

  describe('refresh rotation and family revocation (mobile mode)', () => {
    it('rotates the pair and never sets a cookie', async () => {
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash });
      const first = await mobileLogin('p@mawid.example');

      const res = await mobile
        .post('/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(200);

      const second = MobileSessionSchema.parse(res.body);
      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(res.headers['set-cookie']).toBeUndefined();
      const rows = await db.prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } });
      expect(new Set(rows.map((row) => row.familyId)).size).toBe(1);
      expect(rows[0]?.replacedById).toBe(rows[1]?.id);
    });

    it('a reused token gets 401 and revokes its whole family, but not other devices', async () => {
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash });
      const phone = await mobileLogin('p@mawid.example');
      const tablet = await mobileLogin('p@mawid.example');
      const rotated = MobileSessionSchema.parse(
        (await mobile.post('/auth/refresh').send({ refreshToken: phone.refreshToken }).expect(200))
          .body,
      );

      // Someone replays the phone's first (already rotated) token.
      const reuse = await mobile
        .post('/auth/refresh')
        .send({ refreshToken: phone.refreshToken })
        .expect(401);
      expect(ApiErrorSchema.parse(reuse.body).error.code).toBe('SESSION_EXPIRED');

      // The legitimate successor is dead too: the family is revoked.
      await mobile.post('/auth/refresh').send({ refreshToken: rotated.refreshToken }).expect(401);
      // The tablet logged in separately (its own family) and keeps working.
      await mobile.post('/auth/refresh').send({ refreshToken: tablet.refreshToken }).expect(200);
    });

    it('returns 401 without a token, and 400 for a malformed body', async () => {
      await mobile.post('/auth/refresh').expect(401);
      const bad = await mobile.post('/auth/refresh').send({ refreshToken: '' }).expect(400);
      expect(ApiErrorSchema.parse(bad.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('logout revokes the presented token', async () => {
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash });
      const session = await mobileLogin('p@mawid.example');

      await mobile.post('/auth/logout').send({ refreshToken: session.refreshToken }).expect(204);

      await mobile.post('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(401);
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash, locale: 'en' });
    });

    it('signs in with any-case email in web mode', async () => {
      const res = await web
        .post('/auth/login')
        .send({ email: 'P@Mawid.Example', password: PASSWORD })
        .expect(200);

      expect(WebSessionSchema.parse(res.body).user).toMatchObject({ email: 'p@mawid.example' });
      expect(setCookies(res).has('access_token')).toBe(true);
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const wrong = await web
        .post('/auth/login')
        .send({ email: 'p@mawid.example', password: 'wrong password' })
        .expect(401);
      const unknown = await web
        .post('/auth/login')
        .send({ email: 'nobody@mawid.example', password: PASSWORD })
        .expect(401);

      const a = ApiErrorSchema.parse(wrong.body).error;
      const b = ApiErrorSchema.parse(unknown.body).error;
      expect(a.code).toBe('INVALID_CREDENTIALS');
      expect({ code: b.code, message: b.message }).toEqual({ code: a.code, message: a.message });
    });

    it('returns 400 for a missing password', async () => {
      const res = await web.post('/auth/login').send({ email: 'p@mawid.example' }).expect(400);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('rate limits to 5 attempts per minute per IP with 429 and Retry-After', async () => {
      const attempt = () =>
        web.post('/auth/login').send({ email: 'p@mawid.example', password: 'nope-nope' });
      for (let i = 0; i < 5; i += 1) {
        await attempt().expect(401);
      }

      const blocked = await attempt().expect(429);

      expect(ApiErrorSchema.parse(blocked.body).error.code).toBe('RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      // The bucket key is a hash, never the raw client IP.
      const buckets = await db.prisma.rateLimitBucket.findMany();
      expect(buckets.length).toBeGreaterThan(0);
      expect(JSON.stringify(buckets)).not.toContain('127.0.0.1');
    });

    it('logs failed attempts with a masked email, never the address itself', async () => {
      const calls: unknown[] = [];
      const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
        jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
          calls.push(args);
        }),
      );
      try {
        await web
          .post('/auth/login')
          .send({ email: 'p@mawid.example', password: 'wrong password' })
          .expect(401);
        await web.post('/auth/signup').send(signupBody('new@mawid.example')).expect(201);
      } finally {
        spies.forEach((spy) => {
          spy.mockRestore();
        });
      }

      const logged = JSON.stringify(calls);
      expect(logged).toContain('p***@mawid.example');
      expect(logged).not.toContain('p@mawid.example');
      expect(logged).not.toContain('new@mawid.example');
    });
  });

  describe('GET /me and PATCH /me', () => {
    it('returns the user in web (cookie) and mobile (bearer) mode', async () => {
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash });
      const jar = new CookieJar().store(
        await web.post('/auth/login').send({ email: 'p@mawid.example', password: PASSWORD }),
      );
      const session = await mobileLogin('p@mawid.example');

      const viaCookie = await web.get('/me').set('Cookie', jar.header()).expect(200);
      const viaBearer = await mobile
        .get('/me')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(200);

      expect(MeSchema.parse(viaCookie.body)).toEqual(MeSchema.parse(viaBearer.body));
      expect(viaCookie.body).not.toHaveProperty('doctorId');
      expect(JSON.stringify(viaCookie.body)).not.toContain('argon2');
    });

    it('includes clinicId and doctorId for a linked doctor', async () => {
      const clinic = await createClinic(db.prisma);
      const user = await createUser(db.prisma, {
        email: 'dr@mawid.example',
        passwordHash,
        role: 'DOCTOR',
        clinicId: clinic.id,
      });
      const doctor = await createDoctor(db.prisma, clinic.id, { userId: user.id });
      const session = await mobileLogin('dr@mawid.example');

      const res = await mobile
        .get('/me')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(200);

      expect(res.body).toMatchObject({ role: 'DOCTOR', clinicId: clinic.id, doctorId: doctor.id });
    });

    it.each([
      ['no token', {}],
      ['a forged cookie', { Cookie: 'access_token=forged.token.value' }],
      ['a forged bearer token', { Authorization: 'Bearer forged.token.value' }],
    ])('returns 401 with %s', async (_label, headers) => {
      const res = await web.get('/me').set(headers).expect(401);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    });

    it('updates name, phone and locale of the token owner only', async () => {
      const other = await createUser(db.prisma, { fullName: 'Other Person' });
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash });
      const session = await mobileLogin('p@mawid.example');

      const res = await mobile
        .patch('/me')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ fullName: ' Youssef A. ', phone: '+20 100 123 4567', locale: 'en', id: other.id })
        .expect(200);

      expect(MeSchema.parse(res.body)).toMatchObject({
        fullName: 'Youssef A.',
        phone: '+20 100 123 4567',
        locale: 'en',
      });
      const untouched = await db.prisma.user.findUniqueOrThrow({ where: { id: other.id } });
      expect(untouched.fullName).toBe('Other Person');
    });

    it('cannot change the role, and rejects invalid or empty updates with 400', async () => {
      await createUser(db.prisma, { email: 'p@mawid.example', passwordHash });
      const jar = new CookieJar().store(
        await web.post('/auth/login').send({ email: 'p@mawid.example', password: PASSWORD }),
      );

      const roleOnly = await web
        .patch('/me')
        .set('Cookie', jar.header())
        .send({ role: 'CLINIC_ADMIN' })
        .expect(400);
      expect(ApiErrorSchema.parse(roleOnly.body).error.code).toBe('VALIDATION_ERROR');
      await web.patch('/me').set('Cookie', jar.header()).send({ phone: 'call me' }).expect(400);
      await web
        .patch('/me')
        .set('Cookie', jar.header())
        .send({ locale: 'en', role: 'CLINIC_ADMIN' })
        .expect(200);

      const row = await db.prisma.user.findUniqueOrThrow({ where: { email: 'p@mawid.example' } });
      expect(row).toMatchObject({ role: 'PATIENT', locale: 'en' });
    });

    it('returns 401 without a token', async () => {
      await web.patch('/me').send({ locale: 'en' }).expect(401);
    });
  });

  describe('CSRF (Origin check in web mode)', () => {
    it('rejects state-changing calls from a foreign or missing origin with 403', async () => {
      const foreign = await request(server())
        .post('/auth/signup')
        .set('Origin', 'https://evil.example')
        .send(signupBody())
        .expect(403);
      expect(ApiErrorSchema.parse(foreign.body).error.code).toBe('FORBIDDEN');

      await request(server())
        .post('/auth/login')
        .send({ email: 'a@b.eg', password: 'x' })
        .expect(403);
      expect(await db.prisma.user.count()).toBe(0);
    });

    it('still checks the Origin when a mobile-mode request carries cookies', async () => {
      await request(server())
        .post('/auth/logout')
        .set('X-Client', 'mobile')
        .set('Origin', 'https://evil.example')
        .set('Cookie', 'refresh_token=stolen')
        .expect(403);
    });

    it('lets the mobile app through without an Origin', async () => {
      await mobile.post('/auth/signup').send(signupBody()).expect(201);
    });
  });

  describe('roles and clinic scope', () => {
    async function bearerFor(role: 'PATIENT' | 'DOCTOR' | 'CLINIC_ADMIN', clinicId?: string) {
      const email = `${role.toLowerCase()}@mawid.example`;
      if (role === 'CLINIC_ADMIN' && clinicId) {
        await createClinicAdmin(db.prisma, clinicId, { email, passwordHash });
      } else {
        await createUser(db.prisma, { email, passwordHash, role, clinicId: clinicId ?? null });
      }
      return `Bearer ${(await mobileLogin(email)).accessToken}`;
    }

    it('lets a clinic admin through and scopes to the clinic from the token', async () => {
      const clinic = await createClinic(db.prisma);
      const auth = await bearerFor('CLINIC_ADMIN', clinic.id);

      const res = await mobile
        .get('/__test/clinic/admin?clinicId=someone-else')
        .set('Authorization', auth)
        .expect(200);

      expect(res.body).toEqual({ clinicId: clinic.id });
    });

    it('returns 403 FORBIDDEN for a wrong role', async () => {
      const clinic = await createClinic(db.prisma);
      const doctor = await bearerFor('DOCTOR', clinic.id);
      const patient = await bearerFor('PATIENT');

      await mobile.get('/__test/clinic/staff').set('Authorization', doctor).expect(200);
      const res = await mobile.get('/__test/clinic/admin').set('Authorization', doctor).expect(403);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
      await mobile.get('/__test/clinic/staff').set('Authorization', patient).expect(403);
    });

    it('returns 401 before any role check without a token', async () => {
      await mobile.get('/__test/clinic/admin').expect(401);
    });
  });
});
