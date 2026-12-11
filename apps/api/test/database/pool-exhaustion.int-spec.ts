// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';
import './small-pool-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, BookingListSchema } from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { PrismaService } from '../../src/database/prisma.service';
import { useTestDatabase } from '../db';
import { createUser } from '../factories';

import type { App } from 'supertest/types';

/**
 * Pool exhaustion (MAW-28): when no connection frees up within DATABASE_POOL_TIMEOUT_MS the API
 * answers a stable, retryable 503 SERVICE_BUSY — never a generic 500 — and recovers once a
 * connection is free again. The pool's only connection is held by an open transaction, so the
 * outcome does not depend on timing.
 */
describe('Database pool exhaustion (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('503 SERVICE_BUSY while every connection is taken, 200 again once one is free', async () => {
    const patient = await createUser(db.prisma);
    const token = app.get(TokenService).signAccessToken({
      userId: patient.id,
      role: patient.role,
      clinicId: patient.clinicId,
    });
    const myBookings = () =>
      request(app.getHttpServer() as App)
        .get('/bookings/me')
        .set('X-Client', 'mobile')
        .set('Authorization', `Bearer ${token}`);

    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let holding!: () => void;
    const held = new Promise<void>((resolve) => (holding = resolve));
    const holder = app.get(PrismaService).$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT 1`;
        holding();
        await released;
      },
      { timeout: 30_000 },
    );
    await held;

    try {
      const busy = await myBookings().expect(503);
      const { error } = ApiErrorSchema.parse(busy.body);
      expect(error.code).toBe('SERVICE_BUSY');
      expect(error.message).not.toMatch(/timeout|connect|pool/i);
    } finally {
      release();
      await holder;
    }

    const ok = await myBookings().expect(200);
    expect(BookingListSchema.parse(ok.body).bookings).toEqual([]);
  });
});
