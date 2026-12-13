// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  AgentActionResponseSchema,
  AgentActionSchema,
  ApiErrorSchema,
  ConfirmAgentActionResponseSchema,
} from '@mawid/shared';

import { AgentToolRegistry, type ToolOutcome } from '../../src/agent/tools/agent-tool.registry';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { Clock } from '../../src/common/time/clock';
import { useTestDatabase } from '../db';
import {
  createAgentConversation,
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createPendingAgentAction,
  createSpecialty,
  createUser,
  createWorkingHours,
} from '../factories';

import type { ToolContext } from '../../src/agent/tools/agent-tool';
import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

/** Fixed clock: Wednesday 9 Dec 2026, 10:00 in Cairo. Doctors work Sundays 16:00–20:00. */
const NOW = new Date('2026-12-09T08:00:00Z');
const SUN_16 = '2026-12-13T16:00:00+02:00';
const SUN_17 = '2026-12-13T17:00:00+02:00';
const MINUTE_MS = 60_000;

function errorCode(body: unknown): string {
  return ApiErrorSchema.parse(body).error.code;
}

describe('Agent tools and pending actions (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let tokens: TokenService;
  let registry: AgentToolRegistry;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({ now: () => NOW })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = app.get(TokenService);
    registry = app.get(AgentToolRegistry);
  });

  afterAll(async () => {
    await app.close();
  });

  function as(user: Pick<User, 'id' | 'role' | 'clinicId'>) {
    const token = tokens.signAccessToken({
      userId: user.id,
      role: user.role,
      clinicId: user.clinicId,
    });
    return {
      post: (path: string) =>
        request(server())
          .post(path)
          .set('X-Client', 'mobile')
          .set('Authorization', `Bearer ${token}`),
    };
  }

  /** Clinic A: a dentist. Clinic B: a dentist. Two patients, each with a conversation in A. */
  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id);
    const patientA = await createUser(db.prisma);
    const patientB = await createUser(db.prisma);
    const dent = await createSpecialty(db.prisma, { key: 'dent' });
    const dentist = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: dent.id,
      nameEn: 'Dr. Sara Nabil',
      nameAr: 'د. سارة نبيل',
    });
    const doctorB = await createDoctor(db.prisma, clinicB.id, { specialtyId: dent.id });
    for (const doctor of [dentist, doctorB]) await createWorkingHours(db.prisma, doctor.id);
    const conversationA = await createAgentConversation(db.prisma, patientA.id, clinicA.id);
    const conversationB = await createAgentConversation(db.prisma, patientB.id, clinicA.id);
    const ctx = (patient: User, conversationId: string): ToolContext => ({
      principal: { userId: patient.id, role: 'PATIENT', clinicId: null },
      clinicId: clinicA.id,
      conversationId,
      locale: 'en',
      timeZone: clinicA.timeZone,
    });
    return {
      adminA,
      patientA,
      patientB,
      dentist,
      doctorB,
      conversationA,
      ctxA: ctx(patientA, conversationA.id),
      ctxB: ctx(patientB, conversationB.id),
    };
  }

  /** The `action` of a successful propose tool outcome. */
  function actionOf(outcome: ToolOutcome) {
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error('tool failed');
    return AgentActionSchema.parse((outcome.data as { action: unknown }).action);
  }

  const bookingCount = () => db.prisma.booking.count();

  describe('tools against the real database', () => {
    it('read tools find doctors (ar/en name, own clinic only) and free slots, writing nothing', async () => {
      const w = await world();
      const byArabic = await registry.execute(w.ctxA, 'search_doctors', { name: 'سارة' });
      expect(byArabic).toMatchObject({ ok: true, data: { doctors: [{ id: w.dentist.id }] } });
      const all = await registry.execute(w.ctxA, 'search_doctors', { specialty: 'dent' });
      expect((all as { data: { doctors: unknown[] } }).data.doctors).toHaveLength(1);

      const slots = await registry.execute(w.ctxA, 'get_availability', {
        doctorId: w.dentist.id,
        date: '2026-12-13',
        after: '17:00',
      });
      expect(slots).toMatchObject({ ok: true });
      const list = (slots as { data: { slots: { startsAt: string }[] } }).data.slots;
      expect(list).toHaveLength(6);
      expect(list[0]?.startsAt).toBe(SUN_17);

      // Another clinic's doctor is invisible to this clinic's agent.
      await expect(
        registry.execute(w.ctxA, 'get_availability', { doctorId: w.doctorB.id }),
      ).resolves.toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
      expect(await bookingCount()).toBe(0);
      expect(await db.prisma.pendingAgentAction.count()).toBe(0);
    });

    it("list_my_bookings shows only the patient's own bookings", async () => {
      const w = await world();
      const mine = await createBooking(db.prisma, w.dentist, w.patientA.id);
      await createBooking(db.prisma, w.dentist, w.patientB.id);
      const outcome = await registry.execute(w.ctxA, 'list_my_bookings', {});
      expect(outcome).toMatchObject({ ok: true, data: { bookings: [{ id: mine.id }] } });
      expect((outcome as { data: { bookings: unknown[] } }).data.bookings).toHaveLength(1);
    });

    it("proposing to cancel someone else's booking is NOT_FOUND, with no data and no action", async () => {
      const w = await world();
      const theirs = await createBooking(db.prisma, w.dentist, w.patientB.id);
      const outcome = await registry.execute(w.ctxA, 'propose_cancel', { bookingId: theirs.id });
      expect(outcome).toEqual({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Booking not found' },
      });
      expect(await db.prisma.pendingAgentAction.count()).toBe(0);
      expect((await db.prisma.booking.findUniqueOrThrow({ where: { id: theirs.id } })).status).toBe(
        'CONFIRMED',
      );
    });

    it('propose tools create a PENDING action only, and every call is audited', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      expect(action).toMatchObject({
        kind: 'BOOK',
        status: 'PENDING',
        startsAt: SUN_16,
        doctor: { id: w.dentist.id },
        booking: null,
      });
      expect(Date.parse(action.expiresAt)).toBe(NOW.getTime() + 10 * MINUTE_MS);
      expect(await bookingCount()).toBe(0);

      const audit = await db.prisma.agentToolCall.findMany({
        where: { conversationId: w.conversationA.id },
      });
      expect(audit).toEqual([
        expect.objectContaining({
          name: 'propose_booking',
          args: { doctorId: w.dentist.id, startsAt: SUN_16 },
          ok: true,
          resultSummary: `pending BOOK ${action.id}`,
        }),
      ]);
    });

    it('a taken slot cannot even be proposed', async () => {
      const w = await world();
      await createBooking(db.prisma, w.dentist, w.patientB.id, { startsAt: new Date(SUN_16) });
      await expect(
        registry.execute(w.ctxA, 'propose_booking', { doctorId: w.dentist.id, startsAt: SUN_16 }),
      ).resolves.toMatchObject({ ok: false, error: { code: 'SLOT_TAKEN' } });
    });
  });

  describe('POST /agent/actions/:id/confirm', () => {
    it('books through the booking service: source AGENT, idempotency key = action id', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      const res = await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(200);
      const body = ConfirmAgentActionResponseSchema.parse(res.body);
      expect(body.action).toMatchObject({ id: action.id, status: 'CONFIRMED' });
      expect(body.booking).toMatchObject({
        source: 'AGENT',
        status: 'CONFIRMED',
        startsAt: SUN_16,
      });

      const row = await db.prisma.booking.findUniqueOrThrow({ where: { id: body.booking.id } });
      expect(row).toMatchObject({
        patientId: w.patientA.id,
        source: 'AGENT',
        idempotencyKey: action.id,
      });
      const stored = await db.prisma.pendingAgentAction.findUniqueOrThrow({
        where: { id: action.id },
      });
      expect(stored.status).toBe('CONFIRMED');
    });

    it('a second confirm is 409 ACTION_ALREADY_RESOLVED and books nothing more', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(200);
      const res = await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(409);
      expect(errorCode(res.body)).toBe('ACTION_ALREADY_RESOLVED');
      expect(await bookingCount()).toBe(1);
    });

    it('two confirms at once: exactly one books', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      const results = await Promise.all(
        [0, 1].map(() => as(w.patientA).post(`/agent/actions/${action.id}/confirm`)),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await bookingCount()).toBe(1);
    });

    it('410 ACTION_EXPIRED after 10 minutes, and the action is recorded EXPIRED', async () => {
      const w = await world();
      const action = await createPendingAgentAction(db.prisma, w.conversationA, {
        expiresAt: new Date(NOW.getTime() - MINUTE_MS),
        payload: { input: { doctorId: w.dentist.id, startsAt: SUN_16 }, card: {} },
      });
      const res = await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(410);
      expect(errorCode(res.body)).toBe('ACTION_EXPIRED');
      const stored = await db.prisma.pendingAgentAction.findUniqueOrThrow({
        where: { id: action.id },
      });
      expect(stored.status).toBe('EXPIRED');
      expect(await bookingCount()).toBe(0);
    });

    it('404 when another patient confirms (or for an unknown id)', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      const res = await as(w.patientB).post(`/agent/actions/${action.id}/confirm`).expect(404);
      expect(errorCode(res.body)).toBe('NOT_FOUND');
      await as(w.patientA).post('/agent/actions/doesnotexist/confirm').expect(404);
      expect(await bookingCount()).toBe(0);
    });

    it('slot taken between propose and confirm → 409 SLOT_TAKEN and the action is FAILED', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      await createBooking(db.prisma, w.dentist, w.patientB.id, { startsAt: new Date(SUN_16) });
      const res = await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(409);
      expect(errorCode(res.body)).toBe('SLOT_TAKEN');
      const stored = await db.prisma.pendingAgentAction.findUniqueOrThrow({
        where: { id: action.id },
      });
      expect(stored.status).toBe('FAILED');
      // A FAILED action cannot be retried into a booking.
      const again = await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(409);
      expect(errorCode(again.body)).toBe('ACTION_ALREADY_RESOLVED');
    });

    it('confirms a proposed cancel and a proposed reschedule', async () => {
      const w = await world();
      const first = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: new Date(SUN_16),
      });
      const move = actionOf(
        await registry.execute(w.ctxA, 'propose_reschedule', {
          bookingId: first.id,
          startsAt: SUN_17,
        }),
      );
      expect(move).toMatchObject({
        kind: 'RESCHEDULE',
        startsAt: SUN_17,
        booking: { id: first.id },
      });
      const moved = ConfirmAgentActionResponseSchema.parse(
        (await as(w.patientA).post(`/agent/actions/${move.id}/confirm`).expect(200)).body,
      ).booking;
      expect(moved).toMatchObject({
        source: 'AGENT',
        startsAt: SUN_17,
        rescheduledFromId: first.id,
      });

      const cancel = actionOf(
        await registry.execute(w.ctxA, 'propose_cancel', { bookingId: moved.id }),
      );
      expect((await db.prisma.booking.findUniqueOrThrow({ where: { id: moved.id } })).status).toBe(
        'CONFIRMED',
      );
      const cancelled = ConfirmAgentActionResponseSchema.parse(
        (await as(w.patientA).post(`/agent/actions/${cancel.id}/confirm`).expect(200)).body,
      ).booking;
      expect(cancelled).toMatchObject({ id: moved.id, status: 'CANCELLED' });
    });

    it('needs a patient session: 401 without one, 403 for staff, 400 for a malformed id', async () => {
      const w = await world();
      const action = await createPendingAgentAction(db.prisma, w.conversationA);
      await request(server())
        .post(`/agent/actions/${action.id}/confirm`)
        .set('X-Client', 'mobile')
        .expect(401);
      const forbidden = await as(w.adminA).post(`/agent/actions/${action.id}/confirm`).expect(403);
      expect(errorCode(forbidden.body)).toBe('FORBIDDEN');
      const bad = await as(w.patientA).post('/agent/actions/NOT_AN_ID!/confirm').expect(400);
      expect(errorCode(bad.body)).toBe('VALIDATION_ERROR');
      const stored = await db.prisma.pendingAgentAction.findUniqueOrThrow({
        where: { id: action.id },
      });
      expect(stored.status).toBe('PENDING');
    });
  });

  describe('POST /agent/actions/:id/dismiss', () => {
    it('marks the action DISMISSED; it can no longer be confirmed', async () => {
      const w = await world();
      const action = actionOf(
        await registry.execute(w.ctxA, 'propose_booking', {
          doctorId: w.dentist.id,
          startsAt: SUN_16,
        }),
      );
      const res = await as(w.patientA).post(`/agent/actions/${action.id}/dismiss`).expect(200);
      expect(AgentActionResponseSchema.parse(res.body).action.status).toBe('DISMISSED');
      const confirm = await as(w.patientA).post(`/agent/actions/${action.id}/confirm`).expect(409);
      expect(errorCode(confirm.body)).toBe('ACTION_ALREADY_RESOLVED');
      expect(await bookingCount()).toBe(0);
    });

    it('404 for another patient, 401 without a session, 403 for staff, 400 for a bad id', async () => {
      const w = await world();
      const action = await createPendingAgentAction(db.prisma, w.conversationA);
      await as(w.patientB).post(`/agent/actions/${action.id}/dismiss`).expect(404);
      await request(server())
        .post(`/agent/actions/${action.id}/dismiss`)
        .set('X-Client', 'mobile')
        .expect(401);
      await as(w.adminA).post(`/agent/actions/${action.id}/dismiss`).expect(403);
      await as(w.patientA).post('/agent/actions/a.b/dismiss').expect(400);
    });
  });
});
