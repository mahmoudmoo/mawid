// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, MeSchema, MobileSessionSchema, WebSessionSchema } from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import {
  FakeGoogleTokenVerifier,
  fakeGoogleToken,
  type FakeGoogleClaims,
} from '../../src/auth/google/fake-google-token.verifier';
import {
  GoogleSignInDisabledError,
  GoogleTokenVerifier,
} from '../../src/auth/google/google-token-verifier';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { useTestDatabase } from '../db';
import { createAuthIdentity, createClinic, createClinicAdmin, createUser } from '../factories';
import { CookieJar, setCookies } from './cookies';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

const nour: FakeGoogleClaims = {
  sub: 'google-sub-nour',
  email: 'nour.hassan@gmail.example',
  email_verified: true,
  name: 'Nour Hassan',
};

/**
 * `POST /auth/google` end to end through the real app, database and guards. Only Google itself is
 * replaced (Standards §7: no real Google sign-in in tests): the `GoogleTokenVerifier` provider is
 * overridden in the testing module with the deterministic fake.
 */
describe('POST /auth/google (integration)', () => {
  const db = useTestDatabase();
  const verifier = new FakeGoogleTokenVerifier();
  let warn: jest.SpyInstance;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  const web = (body: object) =>
    request(server()).post('/auth/google').set('Origin', ORIGIN).send(body);
  const mobile = (body: object) =>
    request(server()).post('/auth/google').set('X-Client', 'mobile').send(body);

  beforeAll(async () => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleTokenVerifier)
      .useValue(verifier)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  afterEach(() => {
    warn.mockClear();
  });

  describe('web (cookie) mode', () => {
    it('creates a PATIENT without a password, links the identity and sets session cookies', async () => {
      const res = await web({ idToken: fakeGoogleToken(nour), locale: 'en' }).expect(200);

      expect(WebSessionSchema.parse(res.body).user).toMatchObject({
        email: 'nour.hassan@gmail.example',
        fullName: 'Nour Hassan',
        role: 'PATIENT',
        clinicId: null,
        locale: 'en',
      });
      expect(res.body).not.toHaveProperty('accessToken');
      const names = [...setCookies(res).keys()];
      expect(names).toEqual(expect.arrayContaining(['access_token', 'refresh_token']));

      const row = await db.prisma.user.findUniqueOrThrow({
        where: { email: nour.email },
        include: { identities: true },
      });
      expect(row.passwordHash).toBeNull();
      expect(row.identities).toEqual([
        expect.objectContaining({ provider: 'GOOGLE', subject: nour.sub }),
      ]);
    });

    it('the cookie session works for GET /me', async () => {
      const jar = new CookieJar();
      jar.store(await web({ idToken: fakeGoogleToken(nour) }).expect(200));

      const me = await request(server()).get('/me').set('Cookie', jar.header()).expect(200);
      expect(MeSchema.parse(me.body).email).toBe(nour.email);
    });

    it('rejects a cross-site request (Origin check applies, CSRF)', async () => {
      const res = await request(server())
        .post('/auth/google')
        .set('Origin', 'https://evil.example')
        .send({ idToken: fakeGoogleToken(nour) })
        .expect(403);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
      expect(await db.prisma.user.count()).toBe(0);
    });
  });

  describe('bearer (mobile) mode', () => {
    it('returns the token pair, never a cookie, and the access token works', async () => {
      const res = await mobile({ idToken: fakeGoogleToken(nour) }).expect(200);

      const session = MobileSessionSchema.parse(res.body);
      expect(session.user.role).toBe('PATIENT');
      expect(res.headers['set-cookie']).toBeUndefined();
      await request(server())
        .get('/me')
        .set('X-Client', 'mobile')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(200);
    });

    it('a second sign-in reuses the same account', async () => {
      const first = MobileSessionSchema.parse(
        (await mobile({ idToken: fakeGoogleToken(nour) }).expect(200)).body,
      );
      const second = MobileSessionSchema.parse(
        (await mobile({ idToken: fakeGoogleToken({ ...nour, name: 'Renamed' }) }).expect(200)).body,
      );

      expect(second.user.id).toBe(first.user.id);
      expect(await db.prisma.user.count()).toBe(1);
      expect(await db.prisma.authIdentity.count()).toBe(1);
    });
  });

  describe('account linking', () => {
    it('links Google to an existing email account; the password still works', async () => {
      const hasher = new PasswordHasher();
      const existing = await createUser(db.prisma, {
        email: nour.email,
        passwordHash: await hasher.hash(PASSWORD),
      });

      const res = await mobile({ idToken: fakeGoogleToken(nour) }).expect(200);

      expect(MobileSessionSchema.parse(res.body).user.id).toBe(existing.id);
      await expect(
        db.prisma.authIdentity.findFirstOrThrow({ where: { userId: existing.id } }),
      ).resolves.toMatchObject({ subject: nour.sub });
      await request(server())
        .post('/auth/login')
        .set('X-Client', 'mobile')
        .send({ email: nour.email, password: PASSWORD })
        .expect(200);
    });

    it('signs into a clinic admin by its linked Google identity, keeping the role from the database', async () => {
      const clinic = await createClinic(db.prisma);
      const admin = await createClinicAdmin(db.prisma, clinic.id, {
        email: 'admin@clinic.example',
      });
      await createAuthIdentity(db.prisma, admin.id, { subject: 'admin-sub' });

      // The token's email differs from the account's: identity is the `sub`, not the email.
      const res = await web({
        idToken: fakeGoogleToken({ ...nour, sub: 'admin-sub', email: 'renamed@gmail.example' }),
      }).expect(200);

      expect(res.body).toMatchObject({
        user: { id: admin.id, role: 'CLINIC_ADMIN', clinicId: clinic.id },
      });
    });

    it('never creates staff: a new Google user is a PATIENT whatever the body says', async () => {
      const clinic = await createClinic(db.prisma);

      const res = await mobile({
        idToken: fakeGoogleToken(nour),
        role: 'CLINIC_ADMIN',
        clinicId: clinic.id,
        email: 'admin@clinic.example',
      }).expect(200);

      expect(res.body).toMatchObject({
        user: { role: 'PATIENT', clinicId: null, email: nour.email },
      });
    });

    it('returns 409 and links nothing when the email already has another Google account', async () => {
      const existing = await createUser(db.prisma, { email: nour.email });
      await createAuthIdentity(db.prisma, existing.id, { subject: 'previous-owner-sub' });

      const res = await mobile({ idToken: fakeGoogleToken(nour) }).expect(409);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('CONFLICT');
      expect(await db.prisma.authIdentity.count()).toBe(1);
    });

    it('password login for a Google-only account is the generic INVALID_CREDENTIALS', async () => {
      await mobile({ idToken: fakeGoogleToken(nour) }).expect(200);

      const res = await request(server())
        .post('/auth/login')
        .set('X-Client', 'mobile')
        .send({ email: nour.email, password: PASSWORD })
        .expect(401);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('errors', () => {
    it('401 GOOGLE_TOKEN_INVALID for a token that fails verification', async () => {
      const res = await mobile({ idToken: 'header.forged-payload.signature' }).expect(401);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('GOOGLE_TOKEN_INVALID');
      expect(await db.prisma.user.count()).toBe(0);
    });

    it('403 GOOGLE_EMAIL_UNVERIFIED, and no account is created or linked', async () => {
      await createUser(db.prisma, { email: nour.email });

      const res = await mobile({
        idToken: fakeGoogleToken({ ...nour, email_verified: false }),
      }).expect(403);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('GOOGLE_EMAIL_UNVERIFIED');
      expect(await db.prisma.authIdentity.count()).toBe(0);
    });

    it('400 VALIDATION_ERROR without an idToken', async () => {
      const res = await mobile({}).expect(400);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('503 GOOGLE_SIGN_IN_DISABLED when the deployment has no client ids', async () => {
      jest.spyOn(verifier, 'verify').mockRejectedValueOnce(new GoogleSignInDisabledError());

      const res = await mobile({ idToken: fakeGoogleToken(nour) }).expect(503);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('GOOGLE_SIGN_IN_DISABLED');
    });

    it('is rate limited like login (5/min/IP)', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await mobile({ idToken: 'bad' }).expect(401);
      }
      await mobile({ idToken: 'bad' }).expect(429);
    });
  });
});

describe('POST /auth/google without GOOGLE_CLIENT_IDS (integration)', () => {
  useTestDatabase();
  let app: INestApplication;

  beforeAll(async () => {
    // The real verifier with the test env, which sets no client ids: like a deploy before the
    // Google console is configured. The API must still boot and answer cleanly.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('boots, stays healthy and answers 503 GOOGLE_SIGN_IN_DISABLED without calling Google', async () => {
    const server = app.getHttpServer() as App;
    await request(server).get('/health').expect(200);

    const res = await request(server)
      .post('/auth/google')
      .set('X-Client', 'mobile')
      .send({ idToken: fakeGoogleToken(nour) })
      .expect(503);

    expect(ApiErrorSchema.parse(res.body).error.code).toBe('GOOGLE_SIGN_IN_DISABLED');
  });
});
