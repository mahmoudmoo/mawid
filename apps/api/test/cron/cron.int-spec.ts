// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, CronRunResponseSchema } from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { useTestDatabase } from '../db';
import {
  createAgentConversation,
  createClinic,
  createPendingAgentAction,
  createUser,
} from '../factories';

import type { App } from 'supertest/types';

// Set (randomly, per run) by app-env.ts.
const TEST_CRON_SECRET = process.env.CRON_SECRET ?? '';

describe('GET /internal/cron/daily (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs with the Vercel Cron bearer token and expires stale agent actions only', async () => {
    const clinic = await createClinic(db.prisma);
    const patient = await createUser(db.prisma);
    const conversation = await createAgentConversation(db.prisma, patient.id, clinic.id);
    const past = new Date(Date.now() - 60_000);
    const stale = await createPendingAgentAction(db.prisma, conversation, { expiresAt: past });
    const live = await createPendingAgentAction(db.prisma, conversation);
    const answered = await createPendingAgentAction(db.prisma, conversation, {
      expiresAt: past,
      status: 'CONFIRMED',
    });

    const res = await request(server())
      .get('/internal/cron/daily')
      .set('Authorization', `Bearer ${TEST_CRON_SECRET}`)
      .expect(200);

    expect(CronRunResponseSchema.parse(res.body)).toMatchObject({
      status: 'ok',
      tasks: [{ name: 'expire-pending-agent-actions', affected: 1 }],
    });
    const statusOf = async (id: string) =>
      (await db.prisma.pendingAgentAction.findUniqueOrThrow({ where: { id } })).status;
    expect(await statusOf(stale.id)).toBe('EXPIRED');
    expect(await statusOf(live.id)).toBe('PENDING');
    expect(await statusOf(answered.id)).toBe('CONFIRMED');
  });

  it.each([
    ['no Authorization header', undefined],
    ['a wrong secret', 'Bearer not-the-cron-secret-at-all'],
    ['the secret without the Bearer scheme', TEST_CRON_SECRET],
  ])('returns 401 UNAUTHORIZED with %s', async (_label, header) => {
    const req = request(server()).get('/internal/cron/daily');
    const res = await (header === undefined ? req : req.set('Authorization', header)).expect(401);

    const body = ApiErrorSchema.parse(res.body);
    expect(body.error.code).toBe('UNAUTHORIZED');
    // The error never echoes the secret back.
    expect(JSON.stringify(res.body)).not.toContain(TEST_CRON_SECRET);
  });

  it('is left out of the OpenAPI document', async () => {
    const res = await request(server()).get('/docs-json').expect(200);
    const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);

    expect(paths.some((path) => path.startsWith('/internal'))).toBe(false);
  });
});
