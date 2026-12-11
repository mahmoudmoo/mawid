// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ApiErrorSchema,
  AvailabilitySearchResultSchema,
  DoctorAvailabilitySchema,
  MobileSessionSchema,
} from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { Clock } from '../../src/common/time/clock';
import { useTestDatabase } from '../db';
import {
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createSpecialty,
  createTimeOff,
  createUser,
  createWorkingHours,
} from '../factories';

import type { App } from 'supertest/types';

const PASSWORD = 'correct horse battery';
/** Fixed clock: Wednesday 9 Dec 2026, 10:00 in Cairo. Sunday 13 Dec is the doctors' working day. */
const NOW = new Date('2026-12-09T08:00:00Z');
const at = (iso: string) => new Date(iso);

describe('Availability (integration)', () => {
  const db = useTestDatabase();
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({ now: () => NOW })
      .compile();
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
      put: (path: string) => auth(request(server()).put(path)),
    };
  }

  /**
   * Clinic A: a dentist (Sunday 16:00–18:00 + a 09:00–10:00 morning range) and a dermatologist
   * (Sunday 16:00–17:00, 20-minute visits). Clinic B: one dentist. Plus a non-bookable doctor.
   */
  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id, { passwordHash });
    const adminB = await createClinicAdmin(db.prisma, clinicB.id, { passwordHash });
    const patient = await createUser(db.prisma, { passwordHash });
    const dent = await createSpecialty(db.prisma, { key: 'dent' });
    const derm = await createSpecialty(db.prisma, { key: 'derm' });
    const dentist = await createDoctor(db.prisma, clinicA.id, { specialtyId: dent.id });
    const derma = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: derm.id,
      visitMinutes: 20,
    });
    const closedDoc = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: dent.id,
      acceptingBookings: false,
    });
    const dentistB = await createDoctor(db.prisma, clinicB.id, { specialtyId: dent.id });
    await createWorkingHours(db.prisma, dentist.id, { startMinute: 16 * 60, endMinute: 18 * 60 });
    await createWorkingHours(db.prisma, dentist.id, { startMinute: 9 * 60, endMinute: 10 * 60 });
    await createWorkingHours(db.prisma, derma.id, { startMinute: 16 * 60, endMinute: 17 * 60 });
    await createWorkingHours(db.prisma, closedDoc.id);
    await createWorkingHours(db.prisma, dentistB.id);
    // Dentist: 16:30 is booked, a cancelled 17:00 does not count, 17:30–18:00 is time off.
    await createBooking(db.prisma, dentist, patient.id, {
      startsAt: at('2026-12-13T16:30:00+02:00'),
      endsAt: at('2026-12-13T17:00:00+02:00'),
    });
    await createBooking(db.prisma, dentist, patient.id, {
      startsAt: at('2026-12-13T17:00:00+02:00'),
      endsAt: at('2026-12-13T17:30:00+02:00'),
      status: 'CANCELLED',
      cancelledAt: NOW,
    });
    await createTimeOff(db.prisma, dentist.id, {
      startsAt: at('2026-12-13T17:30:00+02:00'),
      endsAt: at('2026-12-13T18:00:00+02:00'),
    });
    return { adminA, adminB, patient, dentist, derma, closedDoc, dentistB };
  }

  describe('GET /doctors/:id/availability', () => {
    it('requires a session', async () => {
      const w = await world();
      await request(server()).get(`/doctors/${w.dentist.id}/availability`).expect(401);
    });

    it('answers per day with taken slots crossed out and time off left out', async () => {
      const w = await world();
      const patient = await as(w.patient.email);
      const res = await patient
        .get(`/doctors/${w.dentist.id}/availability?from=2026-12-12&days=2`)
        .expect(200);
      const body = DoctorAvailabilitySchema.parse(res.body);
      expect(body).toMatchObject({
        doctorId: w.dentist.id,
        timeZone: 'Africa/Cairo',
        visitMinutes: 30,
      });
      expect(body.days).toEqual([
        { date: '2026-12-12', closed: true, slots: [] },
        {
          date: '2026-12-13',
          closed: false,
          slots: [
            ['09:00', '09:30', true],
            ['09:30', '10:00', true],
            ['16:00', '16:30', true],
            ['16:30', '17:00', false],
            ['17:00', '17:30', true],
          ].map(([start, end, available]) => ({
            startsAt: `2026-12-13T${String(start)}:00+02:00`,
            endsAt: `2026-12-13T${String(end)}:00+02:00`,
            available,
          })),
        },
      ]);
    });

    it('defaults to 7 days from today on the clinic clock', async () => {
      const w = await world();
      const res = await (
        await as(w.patient.email)
      )
        .get(`/doctors/${w.dentist.id}/availability`)
        .expect(200);
      const body = DoctorAvailabilitySchema.parse(res.body);
      expect(body.days.map((d) => d.date)).toEqual([
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
        '2026-12-13',
        '2026-12-14',
        '2026-12-15',
      ]);
    });

    it("404s another clinic's doctor for staff, and a doctor not accepting bookings", async () => {
      const w = await world();
      const adminB = await as(w.adminB.email);
      const res = await adminB.get(`/doctors/${w.dentist.id}/availability`).expect(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
      await adminB.get(`/doctors/${w.dentistB.id}/availability`).expect(200);
      await (await as(w.adminA.email)).get(`/doctors/${w.dentist.id}/availability`).expect(200);
      const patient = await as(w.patient.email);
      await patient.get(`/doctors/${w.closedDoc.id}/availability`).expect(404);
      await patient.get('/doctors/nope/availability').expect(404);
    });

    it.each([
      ['days=31', 'days', 'daysInvalid'],
      ['days=0', 'days', 'daysInvalid'],
      ['days=abc', 'days', 'daysInvalid'],
      ['from=2026-02-30', 'from', 'dateInvalid'],
      ['from=13-12-2026', 'from', 'dateInvalid'],
    ])('400s %s', async (query, path, message) => {
      const w = await world();
      const res = await (
        await as(w.patient.email)
      )
        .get(`/doctors/${w.dentist.id}/availability?${query}`)
        .expect(400);
      const { error } = ApiErrorSchema.parse(res.body);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toEqual([{ path, message }]);
    });

    it('accepts the 30-day maximum', async () => {
      const w = await world();
      const res = await (
        await as(w.patient.email)
      )
        .get(`/doctors/${w.dentist.id}/availability?days=30`)
        .expect(200);
      expect(DoctorAvailabilitySchema.parse(res.body).days).toHaveLength(30);
    });

    it('reflects a change of hours at once (cache invalidated in this instance)', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const path = `/doctors/${w.derma.id}/availability?from=2026-12-13&days=1`;
      const before = DoctorAvailabilitySchema.parse((await admin.get(path).expect(200)).body);
      expect(before.days[0]?.slots).toHaveLength(3); // 16:00, 16:20, 16:40
      await admin.put(`/admin/doctors/${w.derma.id}/hours`).send([]).expect(200);
      const after = DoctorAvailabilitySchema.parse((await admin.get(path).expect(200)).body);
      expect(after.days[0]).toEqual({ date: '2026-12-13', closed: true, slots: [] });
    });
  });

  describe('GET /availability/search', () => {
    it('requires a session', async () => {
      await request(server()).get('/availability/search').expect(401);
    });

    it('returns the earliest free slots across doctors, filtered and limited', async () => {
      const w = await world();
      const patient = await as(w.patient.email);
      const res = await patient
        .get('/availability/search?date=2026-12-13&after=16:00&before=20:00&limit=5')
        .expect(200);
      const slots = AvailabilitySearchResultSchema.parse(res.body).slots;
      const label = (s: (typeof slots)[number]) => `${s.doctor.id}@${s.startsAt.slice(11, 16)}`;
      // Patients see every clinic; ties at the same start are ordered by doctor id.
      const sixteen = [w.dentist.id, w.derma.id, w.dentistB.id].sort().map((id) => `${id}@16:00`);
      expect(slots.map(label)).toEqual([
        ...sixteen,
        `${w.derma.id}@16:20`,
        `${w.dentistB.id}@16:30`,
      ]);
      expect(slots.map(label)).not.toContain(`${w.dentist.id}@16:30`); // booked
      expect(slots.map(label).some((l) => l.startsWith(w.closedDoc.id))).toBe(false);

      const dent = AvailabilitySearchResultSchema.parse(
        (
          await patient
            .get('/availability/search?specialty=dent&date=2026-12-13&after=16:00')
            .expect(200)
        ).body,
      ).slots;
      expect(dent.every((s) => s.doctor.specialty.key === 'dent')).toBe(true);
      expect(dent.map(label)).not.toContain(`${w.dentist.id}@17:30`); // time off
    });

    it('keeps staff inside their own clinic', async () => {
      const w = await world();
      const res = await (
        await as(w.adminB.email)
      )
        .get('/availability/search?date=2026-12-13&limit=20')
        .expect(200);
      const ids = new Set(
        AvailabilitySearchResultSchema.parse(res.body).slots.map((s) => s.doctor.id),
      );
      expect([...ids]).toEqual([w.dentistB.id]);
    });

    it('searches several days when asked, and nothing on a closed day', async () => {
      const w = await world();
      const patient = await as(w.patient.email);
      const today = await patient.get('/availability/search').expect(200);
      expect(AvailabilitySearchResultSchema.parse(today.body).slots).toEqual([]);
      const week = await patient.get('/availability/search?days=7&limit=1').expect(200);
      expect(AvailabilitySearchResultSchema.parse(week.body).slots[0]?.startsAt).toBe(
        '2026-12-13T09:00:00+02:00',
      );
    });

    it.each([
      ['after=20:00&before=16:00', 'before', 'endBeforeStart'],
      ['limit=21', 'limit', 'limitInvalid'],
      ['days=31', 'days', 'daysInvalid'],
      ['date=2026-13-01', 'date', 'dateInvalid'],
      ['after=4pm', 'after', 'timeInvalid'],
      ['specialty=DROP%20TABLE', 'specialty', 'specialtyInvalid'],
    ])('400s %s', async (query, path, message) => {
      const w = await world();
      const res = await (
        await as(w.patient.email)
      )
        .get(`/availability/search?${query}`)
        .expect(400);
      const { error } = ApiErrorSchema.parse(res.body);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toEqual([{ path, message }]);
    });
  });
});
