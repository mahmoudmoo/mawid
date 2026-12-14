// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { DoctorWeekStatsSchema, OverviewSchema } from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { Clock } from '../../src/common/time/clock';
import { useTestDatabase } from '../db';
import {
  createAgentMessage,
  createAgentToolCall,
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createPendingAgentAction,
  createSpecialty,
  createUser,
} from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

/** Wednesday 9 Dec 2026, 10:00 in Cairo (UTC+2): ISO week 2026-W50 runs Mon 7 to Sun 13 Dec. */
const NOW = new Date('2026-12-09T08:00:00Z');
const at = (iso: string) => new Date(iso);

describe('GET /admin/stats/overview and /doctor/stats/week (integration)', () => {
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

  /**
   * Two clinics. Clinic A has bookings on both sides of the Cairo week boundaries: the UTC date of
   * the Monday 00:30 visit is still Sunday, and Sunday 23:30 is Monday in no zone but UTC+2 + 30 min.
   */
  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id);
    const adminB = await createClinicAdmin(db.prisma, clinicB.id);
    const patient = await createUser(db.prisma);
    const doctorUser = await createUser(db.prisma, { role: 'DOCTOR', clinicId: clinicA.id });
    const specialty = await createSpecialty(db.prisma);
    const sara = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: specialty.id,
      nameEn: 'Dr. Sara',
      userId: doctorUser.id,
    });
    const omar = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: specialty.id,
      nameEn: 'Dr. Omar',
    });
    const other = await createDoctor(db.prisma, clinicB.id, { specialtyId: specialty.id });
    const book = (
      doctor: typeof sara,
      startsAt: string,
      extra: Parameters<typeof createBooking>[3] = {},
    ) => createBooking(db.prisma, doctor, patient.id, { startsAt: at(startsAt), ...extra });

    // This week (W50)
    await book(sara, '2026-12-06T22:30:00Z'); // Mon 00:30 Cairo, still Sunday in UTC
    await book(sara, '2026-12-08T08:00:00Z', {
      status: 'CANCELLED',
      cancelledAt: at('2026-12-07T08:00:00Z'),
    }); // cancelled: not counted
    await book(sara, '2026-12-09T08:30:00Z', { status: 'ATTENDED' }); // today 10:30
    await book(omar, '2026-12-09T10:00:00Z', {
      status: 'NO_SHOW',
      source: 'PHONE',
      patientName: 'Walk In',
    }); // today 12:00
    await book(sara, '2026-12-09T14:00:00Z', { source: 'AGENT' }); // today 16:00
    await book(sara, '2026-12-13T21:30:00Z', { source: 'AGENT' }); // Sun 23:30 Cairo
    // Next week: Mon 14 Dec 00:30 Cairo is Sunday 22:30 in UTC
    await book(sara, '2026-12-13T22:30:00Z');
    // Previous week (W49): Sun 6 Dec 23:30 Cairo is the last minute of it
    await book(sara, '2026-12-06T21:30:00Z', { status: 'ATTENDED' });
    await book(sara, '2026-12-02T08:00:00Z', { status: 'NO_SHOW' });
    await book(sara, '2026-12-03T08:00:00Z', { status: 'ATTENDED' });
    await book(sara, '2026-12-04T08:00:00Z', { status: 'ATTENDED' });
    // Clinic B must never leak in
    await createBooking(db.prisma, other, patient.id, {
      startsAt: at('2026-12-09T09:00:00Z'),
      source: 'AGENT',
    });
    return { adminA, adminB, patient, doctorUser, sara, omar, clinicA, clinicB };
  }

  async function conversation(
    clinicId: string,
    patientId: string,
    createdAt: string,
    tools: string[] = [],
    actionKind?: 'BOOK' | 'CANCEL' | 'RESCHEDULE',
    startedAt?: string,
  ) {
    // `createdAt` is when the activity happened; the conversation itself may be older.
    const created = await db.prisma.agentConversation.create({
      data: { clinicId, patientId, createdAt: at(startedAt ?? createdAt) },
    });
    await createAgentMessage(db.prisma, created.id, { createdAt: at(createdAt) });
    for (const name of tools) {
      await createAgentToolCall(db.prisma, created.id, { name, createdAt: at(createdAt) });
    }
    if (actionKind) {
      await createPendingAgentAction(db.prisma, created, {
        kind: actionKind,
        createdAt: at(createdAt),
      });
    }
    return created;
  }

  it("computes the clinic's week in the clinic time zone, not UTC", async () => {
    const w = await world();
    const res = await get(w.adminA, '/admin/stats/overview').expect(200);
    const body = OverviewSchema.parse(res.body);

    expect(body).toMatchObject({
      week: '2026-W50',
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      today: '2026-12-09',
      timeZone: 'Africa/Cairo',
      // Mon 00:30 + today's 3 + Sun 23:30; the cancelled one and next Monday 00:30 are out.
      bookings: { total: 5, previous: 4, changePct: 25 },
      assistant: { count: 2, sharePct: 40 },
      // 1 no-show of 2 visits with an outcome (one attended); previous week: 1 of 4.
      noShow: { ratePct: 50, previousRatePct: 25 },
      topDoctor: { id: w.sara.id, bookings: 4 },
    });
    expect(body.perDay).toEqual([
      { date: '2026-12-07', count: 1 },
      { date: '2026-12-08', count: 0 },
      { date: '2026-12-09', count: 3 },
      { date: '2026-12-10', count: 0 },
      { date: '2026-12-11', count: 0 },
      { date: '2026-12-12', count: 0 },
      { date: '2026-12-13', count: 1 },
    ]);
  });

  it("lists today's bookings in clinic time with the phone name, earliest first", async () => {
    const w = await world();
    const { todayBookings } = OverviewSchema.parse(
      (await get(w.adminA, '/admin/stats/overview').expect(200)).body,
    );
    expect(todayBookings.map((b) => [b.startsAt, b.source, b.status, b.doctor.nameEn])).toEqual([
      ['2026-12-09T10:30:00+02:00', 'APP', 'ATTENDED', 'Dr. Sara'],
      ['2026-12-09T12:00:00+02:00', 'PHONE', 'NO_SHOW', 'Dr. Omar'],
      ['2026-12-09T16:00:00+02:00', 'AGENT', 'CONFIRMED', 'Dr. Sara'],
    ]);
    expect(todayBookings[1]?.patientName).toBe('Walk In');
  });

  it('returns another week on request, and the previous week compares to the one before', async () => {
    const w = await world();
    const body = OverviewSchema.parse(
      (await get(w.adminA, '/admin/stats/overview?week=2026-W49').expect(200)).body,
    );
    // W49 holds Sun 6 Dec 23:30 Cairo (its last minute) and the three earlier visits.
    expect(body).toMatchObject({
      week: '2026-W49',
      weekStart: '2026-11-30',
      bookings: { total: 4, previous: 0, changePct: null },
      noShow: { ratePct: 25, previousRatePct: null },
    });
  });

  it('derives assistant topics from tools and proposals, in this week and clinic only', async () => {
    const w = await world();
    const week = '2026-12-09T08:00:00Z';
    await conversation(w.clinicA.id, w.patient.id, week, ['propose_booking']);
    await conversation(w.clinicA.id, w.patient.id, week, ['search_doctors', 'get_availability']);
    await conversation(w.clinicA.id, w.patient.id, week, ['search_doctors']);
    await conversation(w.clinicA.id, w.patient.id, week, ['list_my_bookings'], 'CANCEL');
    await conversation(w.clinicA.id, w.patient.id, week);
    // Out of scope: Monday 00:30 Cairo of next week, and another clinic.
    await conversation(w.clinicA.id, w.patient.id, '2026-12-13T22:30:00Z', ['propose_cancel']);
    await conversation(w.clinicB.id, w.patient.id, week, ['propose_booking']);

    const body = OverviewSchema.parse(
      (await get(w.adminA, '/admin/stats/overview').expect(200)).body,
    );
    expect(body.conversations).toBe(5);
    expect(body.topics).toEqual([
      { topic: 'book', conversations: 2, sharePct: 40 },
      { topic: 'prices', conversations: 1, sharePct: 20 },
      { topic: 'reschedule', conversations: 1, sharePct: 20 },
      { topic: 'other', conversations: 1, sharePct: 20 },
    ]);
  });

  it('counts a chat by its messages: one started Sunday 23:50 Cairo that went on Monday is this week', async () => {
    const w = await world();
    // Sun 13 Dec 23:50 Cairo (21:50Z) starts the chat; it continues Mon 00:10 Cairo (W51).
    const sundayNight = '2026-12-13T21:50:00Z';
    const mondayNight = '2026-12-13T22:10:00Z';
    await conversation(
      w.clinicA.id,
      w.patient.id,
      mondayNight,
      ['propose_booking'],
      undefined,
      sundayNight,
    );
    // A Sunday chat with nothing after midnight stays in the old week.
    await conversation(w.clinicA.id, w.patient.id, sundayNight, ['propose_cancel']);

    const thisWeek = OverviewSchema.parse(
      (await get(w.adminA, '/admin/stats/overview?week=2026-W51').expect(200)).body,
    );
    expect(thisWeek.conversations).toBe(1);
    expect(thisWeek.topics.find((t) => t.topic === 'book')?.conversations).toBe(1);

    const lastWeek = OverviewSchema.parse(
      (await get(w.adminA, '/admin/stats/overview?week=2026-W50').expect(200)).body,
    );
    expect(lastWeek.conversations).toBe(1);
    expect(lastWeek.topics.find((t) => t.topic === 'reschedule')?.conversations).toBe(1);
  });

  it('is empty, not an error, for a clinic with nothing this week, and never shows another clinic', async () => {
    const w = await world();
    const body = OverviewSchema.parse(
      (await get(w.adminB, '/admin/stats/overview').expect(200)).body,
    );
    // Clinic B has exactly one booking, the agent one; nothing of clinic A.
    expect(body.bookings.total).toBe(1);
    expect(body.topDoctor?.id).not.toBe(w.sara.id);
    const empty = OverviewSchema.parse(
      (await get(w.adminB, '/admin/stats/overview?week=2026-W20').expect(200)).body,
    );
    expect(empty).toMatchObject({
      bookings: { total: 0, previous: 0, changePct: null },
      assistant: { count: 0, sharePct: null },
      noShow: { ratePct: null },
      topDoctor: null,
      todayBookings: expect.any(Array) as unknown[],
      conversations: 0,
    });
    expect(empty.perDay.every((day) => day.count === 0)).toBe(true);
  });

  it('serves the same answer for 60 seconds', async () => {
    const w = await world();
    const first = (await get(w.adminA, '/admin/stats/overview').expect(200)).body as unknown;
    await createBooking(db.prisma, w.omar, w.patient.id, {
      startsAt: at('2026-12-10T09:00:00Z'),
    });
    const second = (await get(w.adminA, '/admin/stats/overview').expect(200)).body as unknown;
    expect(second).toEqual(first);
  });

  it('rejects a bad week (400), a patient (403), a doctor (403) and no session (401)', async () => {
    const w = await world();
    await get(w.adminA, '/admin/stats/overview?week=2026-W60').expect(400);
    await get(w.adminA, '/admin/stats/overview?week=today').expect(400);
    await get(w.patient, '/admin/stats/overview').expect(403);
    await get(w.doctorUser, '/admin/stats/overview').expect(403);
    await request(server()).get('/admin/stats/overview').set('X-Client', 'mobile').expect(401);
  });

  it('gives a doctor only their own week, and keeps admins and patients out', async () => {
    const w = await world();
    const body = DoctorWeekStatsSchema.parse(
      (await get(w.doctorUser, '/doctor/stats/week').expect(200)).body,
    );
    // Dr. Sara: Mon 00:30, today 10:30 (attended) and 16:00 (assistant), Sun 23:30. Omar's no-show is not hers.
    expect(body).toEqual({ week: '2026-W50', bookings: 4, viaAssistant: 2, noShowPct: 0 });
    await get(w.adminA, '/doctor/stats/week').expect(403);
    await get(w.patient, '/doctor/stats/week').expect(403);
    await request(server()).get('/doctor/stats/week').set('X-Client', 'mobile').expect(401);
  });

  it('answers 404 for a doctor login not linked to a profile', async () => {
    const w = await world();
    const unlinked = await createUser(db.prisma, { role: 'DOCTOR', clinicId: w.clinicA.id });
    await get(unlinked, '/doctor/stats/week').expect(404);
  });
});
