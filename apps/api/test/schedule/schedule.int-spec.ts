// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  CreatedTimeOffSchema,
  MobileSessionSchema,
  TimeOffDaysSchema,
  TimeOffListSchema,
  WorkingHoursSchema,
} from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { useTestDatabase } from '../db';
import {
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createTimeOff,
  createUser,
  createWorkingHours,
} from '../factories';

import type { App } from 'supertest/types';

const PASSWORD = 'correct horse battery';
const HOUR_MS = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

describe('Working hours and time off (integration)', () => {
  const db = useTestDatabase();
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function as(email: string) {
    const res = await request(server())
      .post('/auth/login')
      .set('X-Client', 'mobile')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = MobileSessionSchema.parse(res.body).accessToken;
    const auth = (r: request.Test) =>
      r.set('X-Client', 'mobile').set('Authorization', `Bearer ${token}`);
    return {
      get: (path: string) => auth(request(server()).get(path)),
      post: (path: string) => auth(request(server()).post(path)),
      put: (path: string) => auth(request(server()).put(path)),
      delete: (path: string) => auth(request(server()).delete(path)),
    };
  }

  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id, { passwordHash });
    const adminB = await createClinicAdmin(db.prisma, clinicB.id, { passwordHash });
    const patient = await createUser(db.prisma, { passwordHash });
    const doctorUserA = await createUser(db.prisma, {
      passwordHash,
      role: 'DOCTOR',
      clinicId: clinicA.id,
    });
    const doctorUserA2 = await createUser(db.prisma, {
      passwordHash,
      role: 'DOCTOR',
      clinicId: clinicA.id,
    });
    const doctorA = await createDoctor(db.prisma, clinicA.id, { userId: doctorUserA.id });
    const doctorA2 = await createDoctor(db.prisma, clinicA.id, { userId: doctorUserA2.id });
    const doctorB = await createDoctor(db.prisma, clinicB.id);
    return { adminA, adminB, patient, doctorUserA, doctorUserA2, doctorA, doctorA2, doctorB };
  }

  const week = [
    { weekday: 0, start: '16:00', end: '20:00' },
    { weekday: 0, start: '09:00', end: '12:00' },
    { weekday: 2, start: '10:15', end: '14:45' },
  ];

  describe('hours', () => {
    it('requires a session and the clinic admin role', async () => {
      const w = await world();
      const path = `/admin/doctors/${w.doctorA.id}/hours`;
      await request(server()).get(path).expect(401);
      await request(server()).put(path).set('X-Client', 'mobile').send([]).expect(401);
      for (const email of [w.patient.email, w.doctorUserA.email]) {
        const user = await as(email);
        await user.get(path).expect(403);
        await user.put(path).send([]).expect(403);
      }
    });

    it('replaces the whole week and reads it back sorted', async () => {
      const w = await world();
      await createWorkingHours(db.prisma, w.doctorA.id, { weekday: 4 }); // replaced below
      const admin = await as(w.adminA.email);

      const put = await admin.put(`/admin/doctors/${w.doctorA.id}/hours`).send(week).expect(200);
      expect(WorkingHoursSchema.parse(put.body)).toEqual([
        { weekday: 0, start: '09:00', end: '12:00' },
        { weekday: 0, start: '16:00', end: '20:00' },
        { weekday: 2, start: '10:15', end: '14:45' },
      ]);
      const get = await admin.get(`/admin/doctors/${w.doctorA.id}/hours`).expect(200);
      expect(get.body).toEqual(put.body);
      expect(await db.prisma.workingHours.count({ where: { doctorId: w.doctorA.id } })).toBe(3);

      await admin.put(`/admin/doctors/${w.doctorA.id}/hours`).send([]).expect(200);
      expect(await db.prisma.workingHours.count({ where: { doctorId: w.doctorA.id } })).toBe(0);
    });

    it('shows the schedule in the admin doctor list', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      await admin.put(`/admin/doctors/${w.doctorA.id}/hours`).send(week).expect(200);
      const res = await admin.get('/admin/doctors').expect(200);
      const doctors = res.body as { id: string; workingHours: unknown[] }[];
      expect(doctors.find((d) => d.id === w.doctorA.id)?.workingHours).toHaveLength(3);
      expect(doctors.find((d) => d.id === w.doctorA2.id)?.workingHours).toEqual([]);
    });

    it.each([
      ['overlap', [week[1], { weekday: 0, start: '11:00', end: '13:00' }]],
      ['granularity', [{ weekday: 1, start: '09:10', end: '12:00' }]],
      ['end before start', [{ weekday: 1, start: '12:00', end: '09:00' }]],
      ['bad weekday', [{ weekday: 9, start: '09:00', end: '12:00' }]],
      ['bad time', [{ weekday: 1, start: '9am', end: '12:00' }]],
      ['not an array', { weekday: 1 }],
    ])('answers 400 for %s', async (_name, body) => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const res = await admin.put(`/admin/doctors/${w.doctorA.id}/hours`).send(body).expect(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
      expect(await db.prisma.workingHours.count({ where: { doctorId: w.doctorA.id } })).toBe(0);
    });

    it('answers 404 for another clinic doctor and for an unknown id', async () => {
      const w = await world();
      const adminB = await as(w.adminB.email);
      await adminB.get(`/admin/doctors/${w.doctorA.id}/hours`).expect(404);
      await adminB.put(`/admin/doctors/${w.doctorA.id}/hours`).send(week).expect(404);
      await adminB.get('/admin/doctors/nope/hours').expect(404);
      expect(await db.prisma.workingHours.count({ where: { doctorId: w.doctorA.id } })).toBe(0);
    });
  });

  describe('admin time off', () => {
    const body = () => ({
      startsAt: inHours(48).toISOString(),
      endsAt: inHours(50).toISOString(),
      reason: 'Conference',
    });

    it('requires a session and the clinic admin role', async () => {
      const w = await world();
      const path = `/admin/doctors/${w.doctorA.id}/time-off`;
      await request(server()).get(path).expect(401);
      await request(server()).post(path).set('X-Client', 'mobile').send(body()).expect(401);
      const doctor = await as(w.doctorUserA.email);
      await doctor.get(path).expect(403);
      await doctor.post(path).send(body()).expect(403);
      await doctor.delete(`${path}/x`).expect(403);
    });

    it('creates, lists (upcoming only, in the clinic offset) and deletes', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      await createTimeOff(db.prisma, w.doctorA.id, {
        startsAt: inHours(-10),
        endsAt: inHours(-8),
      }); // already over

      const created = await admin
        .post(`/admin/doctors/${w.doctorA.id}/time-off`)
        .send(body())
        .expect(201);
      const block = CreatedTimeOffSchema.parse(created.body);
      expect(block.reason).toBe('Conference');
      expect(block.affectedBookings).toEqual([]);
      expect(block.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+0[23]:00$/);
      expect(Date.parse(block.startsAt)).toBeLessThan(Date.parse(block.endsAt));

      const list = await admin.get(`/admin/doctors/${w.doctorA.id}/time-off`).expect(200);
      expect(TimeOffListSchema.parse(list.body).map((t) => t.id)).toEqual([block.id]);

      await admin.delete(`/admin/doctors/${w.doctorA.id}/time-off/${block.id}`).expect(204);
      await admin.delete(`/admin/doctors/${w.doctorA.id}/time-off/${block.id}`).expect(404);
      const after = await admin.get(`/admin/doctors/${w.doctorA.id}/time-off`).expect(200);
      expect(after.body).toEqual([]);
    });

    it('lists and flags overlapping confirmed bookings only', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const start = inHours(48);
      const inside = await createBooking(db.prisma, w.doctorA, w.patient.id, {
        startsAt: new Date(start.getTime() + 0.5 * HOUR_MS),
      });
      const touching = await createBooking(db.prisma, w.doctorA, w.patient.id, {
        startsAt: new Date(start.getTime() - 0.5 * HOUR_MS), // ends exactly when the block starts
      });
      const cancelled = await createBooking(db.prisma, w.doctorA, w.patient.id, {
        startsAt: new Date(start.getTime() + 1 * HOUR_MS),
        status: 'CANCELLED',
        cancelledAt: new Date(),
      });
      const otherDoctor = await createBooking(db.prisma, w.doctorA2, w.patient.id, {
        startsAt: new Date(start.getTime() + 0.5 * HOUR_MS),
      });

      const res = await admin
        .post(`/admin/doctors/${w.doctorA.id}/time-off`)
        .send({ startsAt: start.toISOString(), endsAt: inHours(50).toISOString() })
        .expect(201);

      const block = CreatedTimeOffSchema.parse(res.body);
      expect(block.affectedBookings.map((b) => b.id)).toEqual([inside.id]);
      expect(block.affectedBookings[0]?.code).toBe(inside.code);
      const flag = async (id: string) =>
        (await db.prisma.booking.findUniqueOrThrow({ where: { id } })).needsReschedule;
      expect(await flag(inside.id)).toBe(true);
      expect(await flag(touching.id)).toBe(false);
      expect(await flag(cancelled.id)).toBe(false);
      expect(await flag(otherDoctor.id)).toBe(false);
    });

    it.each([
      ['no offset', { startsAt: '2030-01-01T10:00:00', endsAt: '2030-01-01T11:00:00' }],
      [
        'end before start',
        () => ({ startsAt: inHours(50).toISOString(), endsAt: inHours(48).toISOString() }),
      ],
      [
        'already over',
        () => ({ startsAt: inHours(-5).toISOString(), endsAt: inHours(-4).toISOString() }),
      ],
      [
        'more than 60 days ahead',
        () => ({
          startsAt: inHours(61 * 24).toISOString(),
          endsAt: inHours(61 * 24 + 1).toISOString(),
        }),
      ],
      ['missing fields', {}],
      ['reason too long', () => ({ ...body(), reason: 'x'.repeat(201) })],
    ])('answers 400 for %s', async (_name, input) => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const payload = typeof input === 'function' ? (input as () => object)() : input;
      const res = await admin
        .post(`/admin/doctors/${w.doctorA.id}/time-off`)
        .send(payload)
        .expect(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
      expect(await db.prisma.timeOff.count()).toBe(0);
    });

    it('answers 404 for another clinic doctor and for a block of another doctor', async () => {
      const w = await world();
      const adminA = await as(w.adminA.email);
      const adminB = await as(w.adminB.email);
      const block = await createTimeOff(db.prisma, w.doctorA.id, {
        startsAt: inHours(48),
        endsAt: inHours(50),
      });

      await adminB.get(`/admin/doctors/${w.doctorA.id}/time-off`).expect(404);
      await adminB.post(`/admin/doctors/${w.doctorA.id}/time-off`).send(body()).expect(404);
      await adminB.delete(`/admin/doctors/${w.doctorA.id}/time-off/${block.id}`).expect(404);
      // Right clinic, wrong doctor in the path: still not that doctor's block.
      await adminA.delete(`/admin/doctors/${w.doctorA2.id}/time-off/${block.id}`).expect(404);
      expect(await db.prisma.timeOff.count({ where: { id: block.id } })).toBe(1);
    });

    it('offers 60 days with the clinic offset and the closed weekdays', async () => {
      const w = await world();
      await createWorkingHours(db.prisma, w.doctorA.id, { weekday: 3 });
      const admin = await as(w.adminA.email);
      const res = await admin.get(`/admin/doctors/${w.doctorA.id}/time-off/days`).expect(200);
      const { timeZone, days } = TimeOffDaysSchema.parse(res.body);
      expect(timeZone).toBe('Africa/Cairo');
      expect(days).toHaveLength(60);
      expect(days.every((day) => day.open === (day.weekday === 3))).toBe(true);
      expect(days.every((day) => /^\+0[23]:00$/.test(day.offset))).toBe(true);
      await as(w.adminB.email).then((b) =>
        b.get(`/admin/doctors/${w.doctorA.id}/time-off/days`).expect(404),
      );
    });
  });

  describe('doctor own time off', () => {
    const body = () => ({
      startsAt: inHours(48).toISOString(),
      endsAt: inHours(50).toISOString(),
    });

    it('requires a session and the doctor role', async () => {
      const w = await world();
      await request(server()).get('/doctor/time-off').expect(401);
      await request(server())
        .post('/doctor/time-off')
        .set('X-Client', 'mobile')
        .send(body())
        .expect(401);
      for (const email of [w.patient.email, w.adminA.email]) {
        const user = await as(email);
        await user.get('/doctor/time-off').expect(403);
        await user.post('/doctor/time-off').send(body()).expect(403);
        await user.delete('/doctor/time-off/x').expect(403);
      }
    });

    it('blocks, lists and unblocks the doctor own time', async () => {
      const w = await world();
      const doctor = await as(w.doctorUserA.email);

      const created = await doctor.post('/doctor/time-off').send(body()).expect(201);
      const block = CreatedTimeOffSchema.parse(created.body);
      expect(block.reason).toBeNull();
      expect(await db.prisma.timeOff.count({ where: { doctorId: w.doctorA.id } })).toBe(1);

      const list = await doctor.get('/doctor/time-off').expect(200);
      expect(TimeOffListSchema.parse(list.body)).toHaveLength(1);

      await doctor.delete(`/doctor/time-off/${block.id}`).expect(204);
      expect((await doctor.get('/doctor/time-off').expect(200)).body).toEqual([]);
    });

    it('never shows or touches another doctor time off (404)', async () => {
      const w = await world();
      const mine = await as(w.doctorUserA.email);
      const theirs = await as(w.doctorUserA2.email);
      const created = await theirs.post('/doctor/time-off').send(body()).expect(201);
      const id = CreatedTimeOffSchema.parse(created.body).id;

      expect((await mine.get('/doctor/time-off').expect(200)).body).toEqual([]);
      await mine.delete(`/doctor/time-off/${id}`).expect(404);
      expect(await db.prisma.timeOff.count({ where: { id } })).toBe(1);
    });

    it('answers 404 when the doctor account has no linked profile', async () => {
      const w = await world();
      const clinicId = w.doctorUserA.clinicId ?? '';
      const orphan = await createUser(db.prisma, { passwordHash, role: 'DOCTOR', clinicId });
      const user = await as(orphan.email);
      await user.get('/doctor/time-off').expect(404);
    });

    it('validates the body (400) and offers the days for the app', async () => {
      const w = await world();
      await createWorkingHours(db.prisma, w.doctorA.id, { weekday: 1 });
      const doctor = await as(w.doctorUserA.email);
      await doctor
        .post('/doctor/time-off')
        .send({ startsAt: inHours(50).toISOString(), endsAt: inHours(48).toISOString() })
        .expect(400);
      const days = TimeOffDaysSchema.parse(
        (await doctor.get('/doctor/time-off/days').expect(200)).body,
      );
      expect(days.days.some((d) => d.open)).toBe(true);
      expect(days.days.filter((d) => d.open).every((d) => d.weekday === 1)).toBe(true);
    });
  });
});
