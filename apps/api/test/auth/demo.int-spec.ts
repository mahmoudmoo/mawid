// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';
import './demo-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ApiErrorSchema,
  DEMO_AGENT_MESSAGES_PER_DAY,
  DemoStatusSchema,
  MeSchema,
  MobileSessionSchema,
  type Role,
  WebSessionSchema,
} from '@mawid/shared';

import { seedDemo } from '../../prisma/seed/seed-demo';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { useTestDatabase } from '../db';
import { createAgentConversation, createAgentMessage } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const ROLES: readonly Role[] = ['PATIENT', 'DOCTOR', 'CLINIC_ADMIN'];

describe('Demo mode (integration, DEMO_MODE=true)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const web = (path: string) => request(server()).post(path).set('Origin', ORIGIN);
  const mobile = (path: string) => request(server()).post(path).set('X-Client', 'mobile');

  const seed = () =>
    seedDemo({ prisma: db.prisma, password: 'demo-int-test-password', now: new Date() });

  async function demoToken(role: Role): Promise<string> {
    const res = await mobile('/auth/demo').send({ role }).expect(200);
    return MobileSessionSchema.parse(res.body).accessToken;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /auth/demo reports that demo mode is on', async () => {
    const res = await request(server()).get('/auth/demo').expect(200);

    expect(DemoStatusSchema.parse(res.body).roles).toEqual(ROLES);
  });

  describe('POST /auth/demo', () => {
    it.each(ROLES)(
      'signs in to the seeded %s account (web mode: cookies, no tokens)',
      async (role) => {
        await seed();

        const res = await web('/auth/demo').send({ role }).expect(200);

        const { user } = WebSessionSchema.parse(res.body);
        expect(user.role).toBe(role);
        expect(res.body).not.toHaveProperty('accessToken');
        const cookies = (res.headers['set-cookie'] as unknown as string[]).join(';');
        expect(cookies).toContain('HttpOnly');
        const row = await db.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
        expect(row.isDemo).toBe(true);
      },
    );

    it('maps the roles to the admin, the linked doctor and Youssef Ali', async () => {
      await seed();

      const admin = MobileSessionSchema.parse(
        (await mobile('/auth/demo').send({ role: 'CLINIC_ADMIN' }).expect(200)).body,
      );
      const doctor = MobileSessionSchema.parse(
        (await mobile('/auth/demo').send({ role: 'DOCTOR' }).expect(200)).body,
      );
      const patient = MobileSessionSchema.parse(
        (await mobile('/auth/demo').send({ role: 'PATIENT' }).expect(200)).body,
      );

      expect(admin.user).toMatchObject({ email: 'admin@smilecare.example', role: 'CLINIC_ADMIN' });
      expect(admin.user.clinicId).not.toBeNull();
      expect(doctor.user).toMatchObject({ role: 'DOCTOR', clinicId: admin.user.clinicId });
      expect(doctor.user.doctorId).toBeDefined();
      expect(patient.user).toMatchObject({
        fullName: 'Youssef Ali',
        role: 'PATIENT',
        clinicId: null,
      });
    });

    it('issues a working session: the token opens GET /me, and refresh rotates it', async () => {
      await seed();
      const session = MobileSessionSchema.parse(
        (await mobile('/auth/demo').send({ role: 'PATIENT' }).expect(200)).body,
      );

      const me = await request(server())
        .get('/me')
        .set('X-Client', 'mobile')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(200);
      expect(MeSchema.parse(me.body).email).toBe(session.user.email);
      await mobile('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(200);
    });

    it.each([[{ role: 'SUPERADMIN' }], [{}]])(
      'rejects %j: only the role picks the account',
      async (body) => {
        await seed();

        const res = await mobile('/auth/demo').send(body);

        expect(res.status).toBe(400);
        expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
      },
    );

    it('ignores any other field in the body: an email cannot pick the account', async () => {
      await seed();

      const res = await mobile('/auth/demo')
        .send({ role: 'PATIENT', email: 'admin@smilecare.example' })
        .expect(200);

      expect(MobileSessionSchema.parse(res.body).user.role).toBe('PATIENT');
    });

    it('answers 404 when the database was never seeded', async () => {
      const res = await mobile('/auth/demo').send({ role: 'PATIENT' }).expect(404);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
    });

    it('never signs in to a real account, even one with a staff role', async () => {
      await seed();
      await db.prisma.user.updateMany({ data: { isDemo: false } });

      await mobile('/auth/demo').send({ role: 'CLINIC_ADMIN' }).expect(404);
    });

    it('is rate limited per IP like the other sign-in routes', async () => {
      await seed();
      for (let i = 0; i < 5; i += 1) {
        await mobile('/auth/demo').send({ role: 'PATIENT' }).expect(200);
      }

      await mobile('/auth/demo').send({ role: 'PATIENT' }).expect(429);
    });
  });

  describe('restrictions', () => {
    it('a demo user cannot change name or phone (403 DEMO_RESTRICTED) but can switch language', async () => {
      await seed();
      const token = await demoToken('PATIENT');
      const patch = (body: object) =>
        request(server())
          .patch('/me')
          .set('X-Client', 'mobile')
          .set('Authorization', `Bearer ${token}`)
          .send(body);

      const refused = await patch({ fullName: 'Mallory' }).expect(403);
      expect(ApiErrorSchema.parse(refused.body).error.code).toBe('DEMO_RESTRICTED');
      await patch({ phone: '+201001234567' }).expect(403);
      await patch({ locale: 'en' }).expect(200);

      const row = await db.prisma.user.findFirstOrThrow({
        where: { isDemo: true, role: 'PATIENT' },
      });
      expect(row).toMatchObject({ fullName: 'Youssef Ali', locale: 'en' });
    });

    it('a real patient keeps editing their profile', async () => {
      await seed();
      const signup = await mobile('/auth/signup')
        .send({
          fullName: 'Real Person',
          email: 'real@mawid.example',
          password: 'longenough1',
          locale: 'en',
        })
        .expect(201);
      const { accessToken } = MobileSessionSchema.parse(signup.body);

      await request(server())
        .patch('/me')
        .set('X-Client', 'mobile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ fullName: 'Renamed Person' })
        .expect(200);
    });

    it('caps a demo user at 30 assistant messages per day, then answers 429', async () => {
      await seed();
      const token = await demoToken('PATIENT');
      const patient = await db.prisma.user.findFirstOrThrow({
        where: { isDemo: true, role: 'PATIENT' },
      });
      const clinic = await db.prisma.clinic.findFirstOrThrow();
      const conversation = await createAgentConversation(db.prisma, patient.id, clinic.id);
      for (let i = 0; i < DEMO_AGENT_MESSAGES_PER_DAY; i += 1) {
        await createAgentMessage(db.prisma, conversation.id, { role: 'USER' });
      }

      const res = await request(server())
        .post('/agent/messages')
        .set('X-Client', 'mobile')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: 'one more please', conversationId: conversation.id });

      expect(res.status).toBe(429);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('DEMO_QUOTA_EXCEEDED');
    });

    it('lets a demo user chat while under the cap', async () => {
      await seed();
      const token = await demoToken('PATIENT');

      await request(server())
        .post('/agent/messages')
        .set('X-Client', 'mobile')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: 'hello' })
        .expect(200);
    });
  });
});
