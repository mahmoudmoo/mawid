// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { randomUUID } from 'node:crypto';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ApiErrorSchema,
  BookingListSchema,
  BookingResponseSchema,
  DoctorAvailabilitySchema,
  StaffBookingListSchema,
  StaffBookingResponseSchema,
} from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { AvailabilityService } from '../../src/availability/availability.service';
import { BookingsRepository, lockDoctorSlots } from '../../src/bookings/bookings.repository';
import { Clock } from '../../src/common/time/clock';
import { useTestDatabase } from '../db';
import {
  buildBooking,
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createSpecialty,
  createTimeOff,
  createUser,
  createWorkingHours,
} from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

/** Fixed clock: Wednesday 9 Dec 2026, 10:00 in Cairo. Doctors work Sundays 16:00–20:00. */
const NOW = new Date('2026-12-09T08:00:00Z');
const SUN_16 = '2026-12-13T16:00:00+02:00';
const SUN_1630 = '2026-12-13T16:30:00+02:00';
const SUN_17 = '2026-12-13T17:00:00+02:00';
const at = (iso: string) => new Date(iso);
const HOUR_MS = 3_600_000;

function errorCode(body: unknown): string {
  return ApiErrorSchema.parse(body).error.code;
}

/** `201` or `409 SLOT_TAKEN`: a failed race assertion then names the real error (MAW-28). */
function outcome(res: request.Response): string {
  return res.status < 300 ? String(res.status) : `${res.status} ${errorCode(res.body)}`;
}

/** What a 10-way race on one slot must always produce, whatever the load. */
const ONE_WINNER = ['201', ...Array.from({ length: 9 }, () => '409 SLOT_TAKEN')];

describe('Bookings (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let tokens: TokenService;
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
  });

  afterAll(async () => {
    await app.close();
  });

  /** A bearer client for `user` (tokens are minted directly: no login rate limit in the way). */
  function as(user: Pick<User, 'id' | 'role' | 'clinicId'>) {
    const token = tokens.signAccessToken({
      userId: user.id,
      role: user.role,
      clinicId: user.clinicId,
    });
    const auth = (r: request.Test) =>
      r.set('X-Client', 'mobile').set('Authorization', `Bearer ${token}`);
    return {
      get: (path: string) => auth(request(server()).get(path)),
      post: (path: string) => auth(request(server()).post(path)),
      book: (body: object, key: string = randomUUID()) =>
        auth(request(server()).post('/bookings')).set('Idempotency-Key', key).send(body),
    };
  }

  /** Resolves once some connection is blocked on a lock (a condition, not a timer). */
  async function waitUntilABackendWaitsForALock(): Promise<void> {
    for (;;) {
      const [row] = await db.prisma.$queryRaw<{ waiting: bigint }[]>`
        SELECT count(*) AS waiting FROM pg_locks WHERE NOT granted`;
      if (row && row.waiting > 0n) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  /** No session, as the mobile app (bearer mode skips the browser Origin check, so 401 not 403). */
  function anon() {
    return { post: (path: string) => request(server()).post(path).set('X-Client', 'mobile') };
  }

  /** Clinic A: a dentist with a login. Clinic B: one doctor. Two patients. */
  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id);
    const adminB = await createClinicAdmin(db.prisma, clinicB.id);
    const patientA = await createUser(db.prisma);
    const patientB = await createUser(db.prisma);
    const doctorUser = await createUser(db.prisma, { role: 'DOCTOR', clinicId: clinicA.id });
    const otherDoctorUser = await createUser(db.prisma, { role: 'DOCTOR', clinicId: clinicA.id });
    const dent = await createSpecialty(db.prisma, { key: 'dent' });
    const dentist = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: dent.id,
      userId: doctorUser.id,
    });
    const otherDoctor = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: dent.id,
      userId: otherDoctorUser.id,
    });
    const doctorB = await createDoctor(db.prisma, clinicB.id, { specialtyId: dent.id });
    for (const doctor of [dentist, otherDoctor, doctorB]) {
      await createWorkingHours(db.prisma, doctor.id);
    }
    return {
      clinicA,
      adminA,
      adminB,
      patientA,
      patientB,
      doctorUser,
      otherDoctorUser,
      dentist,
      otherDoctor,
      doctorB,
    };
  }

  describe('POST /bookings', () => {
    it('books a slot: 201, CONFIRMED, APP, MW- code, end derived from the visit length', async () => {
      const w = await world();
      const res = await as(w.patientA)
        .book({ doctorId: w.dentist.id, startsAt: SUN_16, endsAt: '2026-12-13T23:00:00+02:00' })
        .expect(201);
      const { booking } = BookingResponseSchema.parse(res.body);
      expect(booking).toMatchObject({
        status: 'CONFIRMED',
        source: 'APP',
        startsAt: '2026-12-13T16:00:00+02:00',
        endsAt: '2026-12-13T16:30:00+02:00',
        timeZone: 'Africa/Cairo',
        doctor: { id: w.dentist.id, specialty: { key: 'dent' } },
        cancelledAt: null,
      });
      expect(booking.code).toMatch(/^MW-\d{4,}$/);
      const row = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(row.patientId).toBe(w.patientA.id);
      expect(row.clinicId).toBe(w.dentist.clinicId);
    });

    it('takes the slot out of availability straight away (cache invalidated)', async () => {
      const w = await world();
      const patient = as(w.patientA);
      const path = `/doctors/${w.dentist.id}/availability?from=2026-12-13&days=1`;
      const before = DoctorAvailabilitySchema.parse((await patient.get(path).expect(200)).body);
      expect(before.days[0]?.slots[0]).toMatchObject({ startsAt: SUN_16, available: true });
      await patient.book({ doctorId: w.dentist.id, startsAt: SUN_16 }).expect(201);
      const after = DoctorAvailabilitySchema.parse((await patient.get(path).expect(200)).body);
      expect(after.days[0]?.slots[0]).toMatchObject({ startsAt: SUN_16, available: false });
    });

    it('race: 10 patients booking the same slot at once → exactly one 201 and nine 409 SLOT_TAKEN', async () => {
      const w = await world();
      const patients = await Promise.all(Array.from({ length: 10 }, () => createUser(db.prisma)));
      const responses = await Promise.all(
        patients.map((patient) => as(patient).book({ doctorId: w.dentist.id, startsAt: SUN_16 })),
      );
      expect(responses.map(outcome).sort()).toEqual(ONE_WINNER);
      await expect(
        db.prisma.booking.count({ where: { doctorId: w.dentist.id, status: 'CONFIRMED' } }),
      ).resolves.toBe(1);
    });

    it('race past the re-check: all 10 reach the overlap constraint → still one 201, nine SLOT_TAKEN', async () => {
      // Every request is told the slot is free, as when they all pass the re-check at the same
      // instant. Before MAW-28, concurrent inserts deadlocked inside the exclusion constraint
      // (40P01 → P2034) and the losers got 500s. Several rounds, each on a fresh doctor.
      const w = await world();
      jest.spyOn(app.get(AvailabilityService), 'slotStatus').mockResolvedValue('FREE');
      const patients = await Promise.all(Array.from({ length: 10 }, () => createUser(db.prisma)));
      try {
        for (let round = 0; round < 5; round++) {
          const doctor = await createDoctor(db.prisma, w.clinicA.id, {
            specialtyId: w.dentist.specialtyId,
          });
          const responses = await Promise.all(
            patients.map((patient) => as(patient).book({ doctorId: doctor.id, startsAt: SUN_16 })),
          );
          expect(responses.map(outcome).sort()).toEqual(ONE_WINNER);
          await expect(
            db.prisma.booking.count({ where: { doctorId: doctor.id, status: 'CONFIRMED' } }),
          ).resolves.toBe(1);
        }
      } finally {
        jest.restoreAllMocks();
      }
    });

    it('an insert racing an uncommitted overlapping writer waits, then gets SLOT_TAKEN — no deadlock', async () => {
      // The interleaving that deadlocked before MAW-28, forced step by step instead of hoped for:
      // the other writer has inserted 16:00–16:30 and not committed; our insert (16:00–17:00)
      // overlaps it; then the other writer inserts 16:30–17:00, which overlaps only ours. Without
      // the slot lock both sides wait on each other's row and Postgres kills one (40P01 → 500).
      const w = await world();
      const repo = app.get(BookingsRepository);
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      let firstRowIn!: () => void;
      const inserted = new Promise<void>((resolve) => (firstRowIn = resolve));
      const otherWriter = db.prisma.$transaction(
        async (tx) => {
          await lockDoctorSlots(tx, w.dentist.id); // what every booking writer does
          await tx.booking.create({
            data: buildBooking(w.dentist, w.patientB.id, { startsAt: at(SUN_16) }),
          });
          firstRowIn();
          await released;
          await tx.booking.create({
            data: buildBooking(w.dentist, w.patientB.id, { startsAt: at(SUN_1630) }),
          });
        },
        { timeout: 30_000 },
      );
      await inserted;

      const attempt = repo
        .create({
          clinicId: w.dentist.clinicId,
          doctorId: w.dentist.id,
          patientId: w.patientA.id,
          startsAt: at(SUN_16),
          endsAt: at(SUN_17),
          source: 'APP',
        })
        .then(
          () => 'created',
          (error: unknown) => error,
        );
      await waitUntilABackendWaitsForALock();
      release();

      await expect(otherWriter).resolves.toBeUndefined();
      await expect(attempt).resolves.toMatchObject({
        status: 409,
        response: { code: 'SLOT_TAKEN' },
      });
      await expect(
        db.prisma.booking.count({ where: { doctorId: w.dentist.id, status: 'CONFIRMED' } }),
      ).resolves.toBe(2);
    });

    it('idempotent replay returns the same booking; a different body with the key is 409', async () => {
      const w = await world();
      const patient = as(w.patientA);
      const key = randomUUID();
      const first = await patient
        .book({ doctorId: w.dentist.id, startsAt: SUN_16 }, key)
        .expect(201);
      const again = await patient
        .book({ doctorId: w.dentist.id, startsAt: '2026-12-13T14:00:00Z' }, key)
        .expect(201);
      expect(BookingResponseSchema.parse(again.body).booking.id).toBe(
        BookingResponseSchema.parse(first.body).booking.id,
      );
      const other = await patient
        .book({ doctorId: w.dentist.id, startsAt: SUN_1630 }, key)
        .expect(409);
      expect(errorCode(other.body)).toBe('IDEMPOTENCY_MISMATCH');
      await expect(db.prisma.booking.count()).resolves.toBe(1);
    });

    it('concurrent retries with one key create one booking and all get it back', async () => {
      const w = await world();
      const patient = as(w.patientA);
      const key = randomUUID();
      const responses = await Promise.all(
        Array.from({ length: 3 }, () =>
          patient.book({ doctorId: w.dentist.id, startsAt: SUN_16 }, key),
        ),
      );
      expect(responses.map((r) => r.status)).toEqual([201, 201, 201]);
      const ids = new Set(responses.map((r) => BookingResponseSchema.parse(r.body).booking.id));
      expect(ids.size).toBe(1);
      await expect(db.prisma.booking.count()).resolves.toBe(1);
    });

    it('releases a key older than 24 hours', async () => {
      const w = await world();
      const key = randomUUID();
      await createBooking(db.prisma, w.dentist, w.patientA.id, {
        idempotencyKey: key,
        startsAt: at(SUN_17),
        createdAt: new Date(NOW.getTime() - 25 * HOUR_MS),
      });
      await as(w.patientA).book({ doctorId: w.dentist.id, startsAt: SUN_16 }, key).expect(201);
      await expect(db.prisma.booking.count({ where: { idempotencyKey: key } })).resolves.toBe(1);
    });

    it('rejects times that are not free slots', async () => {
      const w = await world();
      const patient = as(w.patientA);
      await createBooking(db.prisma, w.dentist, w.patientB.id, {
        startsAt: at(SUN_1630),
        endsAt: at(SUN_17),
      });
      await createTimeOff(db.prisma, w.dentist.id, {
        startsAt: at('2026-12-13T19:00:00+02:00'),
        endsAt: at('2026-12-13T20:00:00+02:00'),
      });
      const cases: [string, number, string][] = [
        [SUN_1630, 409, 'SLOT_TAKEN'],
        ['2026-12-13T19:00:00+02:00', 422, 'OUTSIDE_WORKING_HOURS'],
        ['2026-12-13T21:00:00+02:00', 422, 'OUTSIDE_WORKING_HOURS'],
        ['2026-12-13T16:10:00+02:00', 422, 'OUTSIDE_WORKING_HOURS'],
        ['2026-12-14T16:00:00+02:00', 422, 'OUTSIDE_WORKING_HOURS'],
        ['2026-12-09T10:15:00+02:00', 422, 'BOOKING_TOO_SOON'],
        ['2026-12-06T16:00:00+02:00', 422, 'BOOKING_TOO_SOON'],
      ];
      for (const [startsAt, status, code] of cases) {
        const res = await patient.book({ doctorId: w.dentist.id, startsAt }).expect(status);
        expect([startsAt, errorCode(res.body)]).toEqual([startsAt, code]);
      }
    });

    it('400 without a valid Idempotency-Key or with a bad body', async () => {
      const w = await world();
      const patient = as(w.patientA);
      const noKey = await patient
        .post('/bookings')
        .send({ doctorId: w.dentist.id, startsAt: SUN_16 })
        .expect(400);
      expect(ApiErrorSchema.parse(noKey.body).error.details?.[0]?.path).toBe('Idempotency-Key');
      await patient.book({ doctorId: w.dentist.id, startsAt: SUN_16 }, 'not-a-uuid').expect(400);
      await patient.book({ doctorId: w.dentist.id, startsAt: '2026-12-13 16:00' }).expect(400);
      await patient.book({ startsAt: SUN_16 }).expect(400);
    });

    it('401 without a session, 403 for staff, 404 for an unknown or closed doctor', async () => {
      const w = await world();
      await anon()
        .post('/bookings')
        .set('Idempotency-Key', randomUUID())
        .send({ doctorId: w.dentist.id, startsAt: SUN_16 })
        .expect(401);
      await as(w.adminA).book({ doctorId: w.dentist.id, startsAt: SUN_16 }).expect(403);
      await as(w.doctorUser).book({ doctorId: w.dentist.id, startsAt: SUN_16 }).expect(403);
      await as(w.patientA).book({ doctorId: 'nope', startsAt: SUN_16 }).expect(404);
      await db.prisma.doctor.update({
        where: { id: w.dentist.id },
        data: { acceptingBookings: false },
      });
      await as(w.patientA).book({ doctorId: w.dentist.id, startsAt: SUN_16 }).expect(404);
    });
  });

  describe('GET /bookings/me', () => {
    it('lists only my bookings: upcoming soonest first, past latest first', async () => {
      const w = await world();
      const soon = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_1630),
      });
      const later = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_17),
      });
      const cancelled = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
        status: 'CANCELLED',
        cancelledAt: NOW,
      });
      const old = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at('2026-12-06T16:00:00+02:00'),
        status: 'ATTENDED',
      });
      await createBooking(db.prisma, w.dentist, w.patientB.id);
      const patient = as(w.patientA);
      const upcoming = BookingListSchema.parse(
        (await patient.get('/bookings/me').expect(200)).body,
      );
      expect(upcoming.bookings.map((b) => b.id)).toEqual([soon.id, later.id]);
      const past = BookingListSchema.parse(
        (await patient.get('/bookings/me?status=past').expect(200)).body,
      );
      expect(past.bookings.map((b) => b.id)).toEqual([cancelled.id, old.id]);
    });

    it('400 for a bad filter, 401 without a session, 403 for staff', async () => {
      const w = await world();
      await as(w.patientA).get('/bookings/me?status=all').expect(400);
      await request(server()).get('/bookings/me').expect(401);
      await as(w.adminA).get('/bookings/me').expect(403);
    });
  });

  describe('POST /bookings/:id/cancel', () => {
    it('lets the patient cancel their own booking and frees the slot', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      const res = await as(w.patientA).post(`/bookings/${booking.id}/cancel`).expect(200);
      expect(BookingResponseSchema.parse(res.body).booking).toMatchObject({
        status: 'CANCELLED',
        cancelledAt: '2026-12-09T10:00:00+02:00',
      });
      await as(w.patientB).book({ doctorId: w.dentist.id, startsAt: SUN_16 }).expect(201);
    });

    it('409 TOO_LATE_TO_CANCEL inside 2 hours for the patient; the admin may still cancel', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: new Date(NOW.getTime() + HOUR_MS),
      });
      const res = await as(w.patientA).post(`/bookings/${booking.id}/cancel`).expect(409);
      expect(errorCode(res.body)).toBe('TOO_LATE_TO_CANCEL');
      await as(w.adminA).post(`/bookings/${booking.id}/cancel`).expect(200);
      const again = await as(w.adminA).post(`/bookings/${booking.id}/cancel`).expect(409);
      expect(errorCode(again.body)).toBe('BOOKING_NOT_ACTIVE');
    });

    it("404 for another patient's or another clinic's booking, 403 for a doctor, 401 without a session", async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      await as(w.patientB).post(`/bookings/${booking.id}/cancel`).expect(404);
      await as(w.adminB).post(`/bookings/${booking.id}/cancel`).expect(404);
      await as(w.doctorUser).post(`/bookings/${booking.id}/cancel`).expect(403);
      await anon().post(`/bookings/${booking.id}/cancel`).expect(401);
      const row = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(row.status).toBe('CONFIRMED');
    });
  });

  describe('POST /bookings/:id/reschedule', () => {
    it('moves the booking in one step: new CONFIRMED linked to the old, old CANCELLED', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      const res = await as(w.patientA)
        .post(`/bookings/${booking.id}/reschedule`)
        .send({ startsAt: SUN_17 })
        .expect(200);
      const moved = BookingResponseSchema.parse(res.body).booking;
      expect(moved).toMatchObject({
        status: 'CONFIRMED',
        startsAt: SUN_17,
        rescheduledFromId: booking.id,
      });
      expect(moved.code).not.toBe(booking.code);
      const old = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(old.status).toBe('CANCELLED');
      // The cancelled original points at its replacement so the app can label it "moved".
      const past = BookingListSchema.parse(
        (await as(w.patientA).get('/bookings/me?status=past').expect(200)).body,
      );
      expect(past.bookings.find((b) => b.id === booking.id)?.rescheduledTo).toEqual({
        id: moved.id,
        startsAt: SUN_17,
      });
    });

    it('may move into a slot overlapping its own old time', async () => {
      const w = await world();
      await db.prisma.doctor.update({ where: { id: w.dentist.id }, data: { visitMinutes: 20 } });
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at('2026-12-13T16:10:00+02:00'),
        endsAt: at('2026-12-13T16:40:00+02:00'),
      });
      await as(w.patientA)
        .post(`/bookings/${booking.id}/reschedule`)
        .send({ startsAt: '2026-12-13T16:20:00+02:00' })
        .expect(200);
    });

    it('into a taken slot: 409 SLOT_TAKEN and the original booking is untouched', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      await createBooking(db.prisma, w.dentist, w.patientB.id, { startsAt: at(SUN_17) });
      const res = await as(w.patientA)
        .post(`/bookings/${booking.id}/reschedule`)
        .send({ startsAt: SUN_17 })
        .expect(409);
      expect(errorCode(res.body)).toBe('SLOT_TAKEN');
      const original = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(original).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
      await expect(db.prisma.booking.count()).resolves.toBe(2);
    });

    it('rolls back when the constraint rejects the new slot inside the transaction', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      await createBooking(db.prisma, w.dentist, w.patientB.id, { startsAt: at(SUN_17) });
      // Straight to the repository: this is the state a request reaches when another patient
      // takes the slot between its re-check and its insert. Only the constraint can stop it.
      const repo = app.get(BookingsRepository);
      const attempt = repo.reschedule(
        booking.id,
        {
          clinicId: w.dentist.clinicId,
          doctorId: w.dentist.id,
          patientId: w.patientA.id,
          startsAt: at(SUN_17),
          endsAt: at('2026-12-13T17:30:00+02:00'),
          source: 'APP',
        },
        NOW,
      );
      await expect(attempt).rejects.toMatchObject({
        status: 409,
        response: { code: 'SLOT_TAKEN' },
      });
      const original = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(original).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
      await expect(db.prisma.booking.count()).resolves.toBe(2);
    });

    it('400 / 401 / 403 / 404 / 409 TOO_LATE_TO_CANCEL', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      const path = `/bookings/${booking.id}/reschedule`;
      await as(w.patientA).post(path).send({ startsAt: 'soon' }).expect(400);
      await anon().post(path).send({ startsAt: SUN_17 }).expect(401);
      await as(w.adminA).post(path).send({ startsAt: SUN_17 }).expect(403);
      await as(w.patientB).post(path).send({ startsAt: SUN_17 }).expect(404);
      const soon = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: new Date(NOW.getTime() + HOUR_MS),
      });
      const res = await as(w.patientA)
        .post(`/bookings/${soon.id}/reschedule`)
        .send({ startsAt: SUN_17 })
        .expect(409);
      expect(errorCode(res.body)).toBe('TOO_LATE_TO_CANCEL');
    });
  });

  describe('doctor endpoints', () => {
    it("GET /doctor/bookings lists the doctor's own day with patients, cancelled left out", async () => {
      const w = await world();
      const mine = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      await createBooking(db.prisma, w.dentist, w.patientB.id, {
        startsAt: at(SUN_17),
        status: 'CANCELLED',
        cancelledAt: NOW,
      });
      await createBooking(db.prisma, w.otherDoctor, w.patientB.id, { startsAt: at(SUN_16) });
      const res = await as(w.doctorUser).get('/doctor/bookings?date=2026-12-13').expect(200);
      const { bookings } = StaffBookingListSchema.parse(res.body);
      expect(bookings.map((b) => b.id)).toEqual([mine.id]);
      expect(bookings[0]?.patient).toMatchObject({
        id: w.patientA.id,
        fullName: w.patientA.fullName,
      });
      const today = StaffBookingListSchema.parse(
        (await as(w.doctorUser).get('/doctor/bookings').expect(200)).body,
      );
      expect(today.bookings).toEqual([]);
    });

    it('marks attendance on a started visit, and undoes it', async () => {
      const w = await world();
      const started = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: new Date(NOW.getTime() - HOUR_MS),
      });
      const doctor = as(w.doctorUser);
      const path = `/doctor/bookings/${started.id}/status`;
      const attended = await doctor.post(path).send({ status: 'ATTENDED' }).expect(200);
      expect(StaffBookingResponseSchema.parse(attended.body).booking.status).toBe('ATTENDED');
      await doctor.post(path).send({ status: 'NO_SHOW' }).expect(200);
      const undone = await doctor.post(path).send({ status: 'CONFIRMED' }).expect(200);
      expect(StaffBookingResponseSchema.parse(undone.body).booking.status).toBe('CONFIRMED');
    });

    it('409 for a future visit; 400 / 401 / 403 / 404 (another doctor)', async () => {
      const w = await world();
      const future = await createBooking(db.prisma, w.dentist, w.patientA.id, {
        startsAt: at(SUN_16),
      });
      const path = `/doctor/bookings/${future.id}/status`;
      const res = await as(w.doctorUser).post(path).send({ status: 'ATTENDED' }).expect(409);
      expect(errorCode(res.body)).toBe('BOOKING_NOT_STARTED');
      await as(w.doctorUser).post(path).send({ status: 'CANCELLED' }).expect(400);
      await anon().post(path).send({ status: 'ATTENDED' }).expect(401);
      await as(w.patientA).post(path).send({ status: 'ATTENDED' }).expect(403);
      await as(w.adminA).get('/doctor/bookings').expect(403);
      await as(w.otherDoctorUser).post(path).send({ status: 'ATTENDED' }).expect(404);
      await as(w.doctorUser).get('/doctor/bookings?date=2026-13-01').expect(400);
    });
  });

  describe('admin endpoints', () => {
    it("GET /admin/bookings lists the clinic's day, optionally one doctor", async () => {
      const w = await world();
      const a = await createBooking(db.prisma, w.dentist, w.patientA.id, { startsAt: at(SUN_16) });
      const b = await createBooking(db.prisma, w.otherDoctor, w.patientB.id, {
        startsAt: at(SUN_16),
      });
      await createBooking(db.prisma, w.doctorB, w.patientB.id, { startsAt: at(SUN_16) });
      const all = StaffBookingListSchema.parse(
        (await as(w.adminA).get('/admin/bookings?date=2026-12-13').expect(200)).body,
      );
      expect(new Set(all.bookings.map((x) => x.id))).toEqual(new Set([a.id, b.id]));
      const one = StaffBookingListSchema.parse(
        (
          await as(w.adminA)
            .get(`/admin/bookings?date=2026-12-13&doctorId=${w.dentist.id}`)
            .expect(200)
        ).body,
      );
      expect(one.bookings.map((x) => x.id)).toEqual([a.id]);
      const foreign = StaffBookingListSchema.parse(
        (
          await as(w.adminB)
            .get(`/admin/bookings?date=2026-12-13&doctorId=${w.dentist.id}`)
            .expect(200)
        ).body,
      );
      expect(foreign.bookings).toEqual([]);
    });

    it('POST /admin/bookings creates a PHONE booking for a lightweight patient, reused by phone', async () => {
      const w = await world();
      const admin = as(w.adminA);
      const body = {
        doctorId: w.dentist.id,
        startsAt: SUN_16,
        patientName: 'Mona Adel',
        patientPhone: '+20 100 123 4567',
      };
      const res = await admin.post('/admin/bookings').send(body).expect(201);
      const { booking } = StaffBookingResponseSchema.parse(res.body);
      expect(booking).toMatchObject({
        source: 'PHONE',
        status: 'CONFIRMED',
        patient: { fullName: 'Mona Adel', phone: '+201001234567' },
      });
      await admin
        .post('/admin/bookings')
        .send({ ...body, startsAt: SUN_17, patientPhone: '+20-100-123-4567' })
        .expect(201);
      const phoneUsers = await db.prisma.user.findMany({ where: { phone: '+201001234567' } });
      expect(phoneUsers).toHaveLength(1);
      expect(phoneUsers[0]).toMatchObject({ role: 'PATIENT', passwordHash: null, clinicId: null });
      const taken = await admin.post('/admin/bookings').send(body).expect(409);
      expect(errorCode(taken.body)).toBe('SLOT_TAKEN');
    });

    it('keeps each phone booking under the name it was made with when the number is reused', async () => {
      const w = await world();
      const admin = as(w.adminA);
      const phone = '+20 100 123 4567';
      const first = await admin
        .post('/admin/bookings')
        .send({
          doctorId: w.dentist.id,
          startsAt: SUN_16,
          patientName: 'Ahmed',
          patientPhone: phone,
        })
        .expect(201);
      const second = await admin
        .post('/admin/bookings')
        .send({
          doctorId: w.dentist.id,
          startsAt: SUN_17,
          patientName: 'Mona',
          patientPhone: phone,
        })
        .expect(201);
      const firstId = StaffBookingResponseSchema.parse(first.body).booking.id;
      const secondId = StaffBookingResponseSchema.parse(second.body).booking.id;
      const day = StaffBookingListSchema.parse(
        (await admin.get(`/admin/bookings?date=2026-12-13&doctorId=${w.dentist.id}`).expect(200))
          .body,
      );
      const nameOf = (id: string) => day.bookings.find((b) => b.id === id)?.patient.fullName;
      expect(nameOf(firstId)).toBe('Ahmed');
      expect(nameOf(secondId)).toBe('Mona');
      expect(await db.prisma.user.count({ where: { phone: '+201001234567' } })).toBe(1);
    });

    it('400 / 401 / 403 / 404 (other clinic)', async () => {
      const w = await world();
      const body = {
        doctorId: w.dentist.id,
        startsAt: SUN_16,
        patientName: 'Mona Adel',
        patientPhone: '01001234567',
      };
      await as(w.adminA)
        .post('/admin/bookings')
        .send({ ...body, patientPhone: 'x' })
        .expect(400);
      await anon().post('/admin/bookings').send(body).expect(401);
      await request(server()).get('/admin/bookings').expect(401);
      await as(w.patientA).post('/admin/bookings').send(body).expect(403);
      await as(w.doctorUser).get('/admin/bookings').expect(403);
      await as(w.adminB).post('/admin/bookings').send(body).expect(404);
      await as(w.adminA).get('/admin/bookings?date=tomorrow').expect(400);
    });
  });
});
