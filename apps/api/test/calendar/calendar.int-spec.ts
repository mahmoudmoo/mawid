// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { CalendarDaySchema } from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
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

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

/** Wednesday 9 Dec 2026, 10:00 in Cairo. Doctors work Sundays 16:00–20:00. */
const NOW = new Date('2026-12-09T08:00:00Z');
const SUN = '/admin/calendar?date=2026-12-13';
const at = (iso: string) => new Date(iso);

describe('GET /admin/calendar (integration)', () => {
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

  function get(user: Pick<User, 'id' | 'role' | 'clinicId'>, path: string) {
    const token = tokens.signAccessToken({
      userId: user.id,
      role: user.role,
      clinicId: user.clinicId,
    });
    return request(server())
      .get(path)
      .set('X-Client', 'mobile')
      .set('Authorization', `Bearer ${token}`);
  }

  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id);
    const adminB = await createClinicAdmin(db.prisma, clinicB.id);
    const patient = await createUser(db.prisma);
    const dent = await createSpecialty(db.prisma, { key: 'dent' });
    const dentist = await createDoctor(db.prisma, clinicA.id, { specialtyId: dent.id });
    const hidden = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: dent.id,
      acceptingBookings: false,
    });
    const doctorB = await createDoctor(db.prisma, clinicB.id, { specialtyId: dent.id });
    for (const doctor of [dentist, hidden, doctorB]) {
      await createWorkingHours(db.prisma, doctor.id);
    }
    return { adminA, adminB, patient, dentist, hidden, doctorB };
  }

  it('shows free, booked and time-off cells for accepting doctors of the admin clinic only', async () => {
    const w = await world();
    await createBooking(db.prisma, w.dentist, w.patient.id, {
      startsAt: at('2026-12-13T16:30:00+02:00'),
    });
    await createTimeOff(db.prisma, w.dentist.id, {
      startsAt: at('2026-12-13T17:00:00+02:00'),
      endsAt: at('2026-12-13T18:00:00+02:00'),
      reason: 'Conference',
    });
    const res = await get(w.adminA, SUN).expect(200);
    const day = CalendarDaySchema.parse(res.body);
    expect(day.doctors.map((d) => d.id)).toEqual([w.dentist.id]);
    const slots = day.doctors[0]?.slots ?? [];
    expect(slots.map((s) => s.state)).toEqual([
      'FREE',
      'BOOKED',
      'TIME_OFF',
      'TIME_OFF',
      'FREE',
      'FREE',
      'FREE',
      'FREE',
    ]);
    expect(slots[1]?.booking?.patient.id).toBe(w.patient.id);
    expect(slots[2]?.timeOffReason).toBe('Conference');
    expect(slots.every((s) => !s.past)).toBe(true);
  });

  it("never shows another clinic's doctors or bookings", async () => {
    const w = await world();
    await createBooking(db.prisma, w.doctorB, w.patient.id, {
      startsAt: at('2026-12-13T16:00:00+02:00'),
    });
    const day = CalendarDaySchema.parse((await get(w.adminA, SUN).expect(200)).body);
    expect(day.doctors.flatMap((d) => d.slots).every((s) => s.booking === null)).toBe(true);
    const other = CalendarDaySchema.parse((await get(w.adminB, SUN).expect(200)).body);
    expect(other.doctors.map((d) => d.id)).toEqual([w.doctorB.id]);
  });

  it('a cancelled booking frees its cell', async () => {
    const w = await world();
    await createBooking(db.prisma, w.dentist, w.patient.id, {
      startsAt: at('2026-12-13T16:00:00+02:00'),
      status: 'CANCELLED',
      cancelledAt: NOW,
    });
    const day = CalendarDaySchema.parse((await get(w.adminA, SUN).expect(200)).body);
    expect(day.doctors[0]?.slots[0]?.state).toBe('FREE');
  });

  it('rejects a bad date (400), a patient (403) and no session (401)', async () => {
    const w = await world();
    await get(w.adminA, '/admin/calendar?date=2026-13-01').expect(400);
    await get(w.patient, SUN).expect(403);
    await request(server()).get(SUN).set('X-Client', 'mobile').expect(401);
  });
});
