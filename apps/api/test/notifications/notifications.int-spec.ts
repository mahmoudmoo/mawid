// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  NotificationListSchema,
  NotificationSchema,
  ReadAllResponseSchema,
  UnreadCountSchema,
} from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import {
  addDays,
  toIsoWithOffset,
  toZonedParts,
  zonedTimeToUtc,
} from '../../src/common/time/zoned-time';
import { useTestDatabase } from '../db';
import {
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createNotification,
  createUser,
  createWorkingHours,
} from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

const TIME_ZONE = 'Africa/Cairo';

/**
 * The first Sunday at least 3 days ahead, at `hhmm` Cairo time. Real time on purpose: the time-off
 * rules ("not in the past", "within 60 days") use the real clock, and doctors work Sundays
 * 16:00–20:00, so the slots below are always real, bookable ones.
 */
function sunday(minuteOfDay: number): string {
  let day = addDays(toZonedParts(new Date(), TIME_ZONE), 3);
  while (new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay() !== 0) {
    day = addDays(day, 1);
  }
  return toIsoWithOffset(zonedTimeToUtc(day, minuteOfDay, TIME_ZONE), TIME_ZONE);
}

const SUN_16 = sunday(16 * 60);
const SUN_1630 = sunday(16 * 60 + 30);
const SUN_17 = sunday(17 * 60);
const SUN_18 = sunday(18 * 60);

const SAMPLE_PAYLOAD = {
  bookingId: 'b1',
  bookingCode: 'MW-1',
  startsAt: SUN_16,
  timeZone: TIME_ZONE,
  doctorNameEn: 'Dr. A',
  doctorNameAr: 'د. أ',
  title: { en: 't', ar: 'ع' },
  body: { en: 'b', ar: 'ن' },
};

describe('Notifications (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let tokens: TokenService;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = app.get(TokenService);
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
    const auth = (r: request.Test) =>
      r.set('X-Client', 'mobile').set('Authorization', `Bearer ${token}`);
    return {
      get: (path: string) => auth(request(server()).get(path)),
      post: (path: string) => auth(request(server()).post(path)),
    };
  }

  async function world() {
    const clinic = await createClinic(db.prisma);
    const admin = await createClinicAdmin(db.prisma, clinic.id);
    const patient = await createUser(db.prisma);
    const otherPatient = await createUser(db.prisma);
    const doctor = await createDoctor(db.prisma, clinic.id);
    await createWorkingHours(db.prisma, doctor.id);
    return { clinic, admin, patient, otherPatient, doctor };
  }

  /** The doctor blocks Sunday 16:00–17:00 (through the clinic admin's endpoint). */
  function blockTime(w: Awaited<ReturnType<typeof world>>) {
    return as(w.admin)
      .post(`/admin/doctors/${w.doctor.id}/time-off`)
      .send({ startsAt: SUN_16, endsAt: SUN_17 });
  }

  describe('time off over a booking', () => {
    it('flags the booking, tells the patient in both languages, and leaves it CONFIRMED', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.doctor, w.patient.id, {
        startsAt: new Date(SUN_16),
      });
      await blockTime(w).expect(201);

      const row = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(row).toMatchObject({ status: 'CONFIRMED', needsReschedule: true });

      const res = await as(w.patient).get('/notifications/me').expect(200);
      const list = NotificationListSchema.parse(res.body);
      expect(list.nextCursor).toBeNull();
      expect(list.notifications).toHaveLength(1);
      expect(list.notifications[0]).toMatchObject({
        type: 'BOOKING_NEEDS_RESCHEDULE',
        readAt: null,
        payload: {
          bookingId: booking.id,
          bookingCode: booking.code,
          startsAt: SUN_16,
          doctorNameEn: w.doctor.nameEn,
        },
      });
      expect(list.notifications[0]?.payload.title.ar).not.toBe('');
      expect(list.notifications[0]?.payload.body.en).toContain(w.doctor.nameEn);
    });

    it('notifies only affected patients, and nobody when nothing overlaps', async () => {
      const w = await world();
      await createBooking(db.prisma, w.doctor, w.patient.id, { startsAt: new Date(SUN_1630) });
      await createBooking(db.prisma, w.doctor, w.otherPatient.id, { startsAt: new Date(SUN_18) });
      await blockTime(w).expect(201);

      expect(await db.prisma.notification.count({ where: { userId: w.patient.id } })).toBe(1);
      expect(await db.prisma.notification.count({ where: { userId: w.otherPatient.id } })).toBe(0);
    });

    it('does not notify the lightweight patient of a phone booking, but still flags it', async () => {
      const w = await world();
      const phone = await createBooking(db.prisma, w.doctor, w.patient.id, {
        startsAt: new Date(SUN_16),
        source: 'PHONE',
      });
      await blockTime(w).expect(201);
      expect(await db.prisma.notification.count()).toBe(0);
      expect(
        (await db.prisma.booking.findUniqueOrThrow({ where: { id: phone.id } })).needsReschedule,
      ).toBe(true);
    });

    it('clears the flag when the patient reschedules', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.doctor, w.patient.id, {
        startsAt: new Date(SUN_16),
      });
      await blockTime(w).expect(201);

      const res = await as(w.patient)
        .post(`/bookings/${booking.id}/reschedule`)
        .send({ startsAt: SUN_17 })
        .expect(200);
      const moved = (res.body as { booking: { id: string; needsReschedule: boolean } }).booking;
      expect(moved.needsReschedule).toBe(false);
      const old = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(old).toMatchObject({ status: 'CANCELLED', needsReschedule: false });
    });

    it('clears the flag when the patient cancels', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.doctor, w.patient.id, {
        startsAt: new Date(SUN_16),
      });
      await blockTime(w).expect(201);
      await as(w.patient).post(`/bookings/${booking.id}/cancel`).expect(200);
      const row = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(row).toMatchObject({ status: 'CANCELLED', needsReschedule: false });
      // Their own cancel is not news to them.
      expect(
        await db.prisma.notification.count({ where: { type: 'BOOKING_CANCELLED_BY_CLINIC' } }),
      ).toBe(0);
    });
  });

  describe('cancellation by the clinic', () => {
    it('tells the patient when an admin cancels', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.doctor, w.patient.id, {
        startsAt: new Date(SUN_16),
      });
      await as(w.admin).post(`/bookings/${booking.id}/cancel`).expect(200);

      const res = await as(w.patient).get('/notifications/me').expect(200);
      const [first] = NotificationListSchema.parse(res.body).notifications;
      expect(first).toMatchObject({
        type: 'BOOKING_CANCELLED_BY_CLINIC',
        payload: { bookingId: booking.id, startsAt: SUN_16 },
      });
    });

    it('tells nobody about a phone booking', async () => {
      const w = await world();
      const booking = await createBooking(db.prisma, w.doctor, w.patient.id, {
        startsAt: new Date(SUN_16),
        source: 'PHONE',
      });
      await as(w.admin).post(`/bookings/${booking.id}/cancel`).expect(200);
      expect(await db.prisma.notification.count()).toBe(0);
    });
  });

  describe('reading', () => {
    it('requires a session and the patient role', async () => {
      const w = await world();
      await request(server()).get('/notifications/me').set('X-Client', 'mobile').expect(401);
      await request(server())
        .get('/notifications/me/unread-count')
        .set('X-Client', 'mobile')
        .expect(401);
      await as(w.admin).get('/notifications/me').expect(403);
      await as(w.admin).post('/notifications/read-all').expect(403);
    });

    it('counts unread, marks one read (keeping the first read time), then all', async () => {
      const w = await world();
      const make = (userId: string) =>
        createNotification(db.prisma, userId, {
          type: 'BOOKING_NEEDS_RESCHEDULE',
          payload: SAMPLE_PAYLOAD,
        });
      const a = await make(w.patient.id);
      await make(w.patient.id);
      await make(w.otherPatient.id);
      const me = as(w.patient);

      const count = async () =>
        UnreadCountSchema.parse((await me.get('/notifications/me/unread-count').expect(200)).body)
          .count;
      expect(await count()).toBe(2);

      const first = NotificationSchema.parse(
        (await me.post(`/notifications/${a.id}/read`).expect(200)).body,
      );
      expect(first.readAt).not.toBeNull();
      expect(await count()).toBe(1);
      const again = NotificationSchema.parse(
        (await me.post(`/notifications/${a.id}/read`).expect(200)).body,
      );
      expect(again.readAt).toBe(first.readAt);

      const all = ReadAllResponseSchema.parse(
        (await me.post('/notifications/read-all').expect(200)).body,
      );
      expect(all.updated).toBe(1);
      expect(await count()).toBe(0);
      // Someone else's notification is untouched.
      expect(await db.prisma.notification.count({ where: { readAt: null } })).toBe(1);
    });

    it("never shows or touches another user's notifications (404, ids cannot be probed)", async () => {
      const w = await world();
      const theirs = await createNotification(db.prisma, w.otherPatient.id, {
        type: 'BOOKING_NEEDS_RESCHEDULE',
        payload: SAMPLE_PAYLOAD,
      });
      const list = await as(w.patient).get('/notifications/me').expect(200);
      expect(NotificationListSchema.parse(list.body).notifications).toEqual([]);
      await as(w.patient).post(`/notifications/${theirs.id}/read`).expect(404);
      expect(
        (await db.prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } })).readAt,
      ).toBeNull();
      await as(w.patient).post('/notifications/not%20an%20id/read').expect(400);
    });

    it('pages newest first with an opaque cursor', async () => {
      const w = await world();
      for (let i = 0; i < 25; i += 1) {
        await createNotification(db.prisma, w.patient.id, {
          type: 'BOOKING_CANCELLED_BY_CLINIC',
          payload: SAMPLE_PAYLOAD,
          createdAt: new Date(Date.now() - i * 60_000),
        });
      }
      const me = as(w.patient);
      const page1 = NotificationListSchema.parse(
        (await me.get('/notifications/me').expect(200)).body,
      );
      expect(page1.notifications).toHaveLength(20);
      expect(page1.nextCursor).not.toBeNull();
      const page2 = NotificationListSchema.parse(
        (await me.get(`/notifications/me?cursor=${page1.nextCursor}`).expect(200)).body,
      );
      expect(page2.notifications).toHaveLength(5);
      expect(page2.nextCursor).toBeNull();
      const ids = [...page1.notifications, ...page2.notifications].map((n) => n.id);
      expect(new Set(ids).size).toBe(25);
      const times = [...page1.notifications, ...page2.notifications].map((n) => n.createdAt);
      expect([...times].sort().reverse()).toEqual(times);
    });
  });
});
