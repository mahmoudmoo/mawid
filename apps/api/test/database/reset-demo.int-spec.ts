import { DEMO_ADMIN, DEMO_PATIENTS } from '../../prisma/seed/demo-data';
import { resetDemo } from '../../prisma/seed/reset-demo';
import { seedDemo } from '../../prisma/seed/seed-demo';
import { useTestDatabase } from '../db';
import {
  createAgentConversation,
  createAgentMessage,
  createClinic,
  createDoctor,
  createUser,
} from '../factories';

const PASSWORD = `test-${Math.random().toString(36).slice(2)}-pw`;
const MONDAY = new Date('2026-12-07T10:00:00Z');
// Two weeks later: a different clinic week, as after a few nightly runs.
const NEXT_WEEK = new Date('2026-12-21T10:00:00Z');

describe('resetDemo (integration)', () => {
  const db = useTestDatabase();

  const seed = () => seedDemo({ prisma: db.prisma, password: PASSWORD, now: MONDAY });

  it('does nothing when the database holds no demo clinic', async () => {
    await expect(resetDemo({ prisma: db.prisma, now: MONDAY })).resolves.toEqual({
      reset: false,
      bookings: 0,
    });
  });

  it('wipes demo conversations, notifications and sessions and removes visitor edits', async () => {
    await seed();
    const clinic = await db.prisma.clinic.findFirstOrThrow();
    const patient = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_PATIENTS[0].email },
    });
    const conversation = await createAgentConversation(db.prisma, patient.id, clinic.id);
    await createAgentMessage(db.prisma, conversation.id);
    await db.prisma.notification.create({
      data: { userId: patient.id, type: 'BOOKING_CANCELLED_BY_CLINIC', payload: {} },
    });
    await db.prisma.refreshToken.create({
      data: {
        userId: patient.id,
        familyId: 'f1',
        tokenHash: 'h1',
        expiresAt: new Date('2027-01-01T00:00:00Z'),
      },
    });
    await db.prisma.user.update({
      where: { id: patient.id },
      data: { fullName: 'Vandalised', locale: 'en', phone: '+201111111111' },
    });

    const result = await resetDemo({ prisma: db.prisma, now: MONDAY });

    expect(result.reset).toBe(true);
    await expect(db.prisma.agentConversation.count()).resolves.toBe(0);
    await expect(db.prisma.agentMessage.count()).resolves.toBe(0);
    await expect(db.prisma.notification.count()).resolves.toBe(0);
    await expect(db.prisma.refreshToken.count()).resolves.toBe(0);
    await expect(
      db.prisma.user.findUniqueOrThrow({ where: { id: patient.id } }),
    ).resolves.toMatchObject({ fullName: 'Youssef Ali', locale: 'ar', phone: null, isDemo: true });
  });

  it('re-creates the same shape of week, relative to the new "today"', async () => {
    await seed();
    const before = {
      bookings: await db.prisma.booking.count(),
      timeOff: await db.prisma.timeOff.count(),
      doctors: await db.prisma.doctor.count(),
    };

    const result = await resetDemo({ prisma: db.prisma, now: NEXT_WEEK });

    expect(result.bookings).toBe(before.bookings);
    await expect(db.prisma.booking.count()).resolves.toBe(before.bookings);
    await expect(db.prisma.timeOff.count()).resolves.toBe(1);
    await expect(db.prisma.doctor.count()).resolves.toBe(before.doctors);
    const earliest = await db.prisma.booking.findFirstOrThrow({ orderBy: { startsAt: 'asc' } });
    expect(earliest.startsAt.getTime()).toBeGreaterThan(new Date('2026-12-18T00:00:00Z').getTime());
    const statuses = await db.prisma.booking.groupBy({ by: ['status'], _count: true });
    expect(statuses.length).toBeGreaterThanOrEqual(3);
    expect(await db.prisma.booking.count({ where: { source: 'PHONE' } })).toBeGreaterThan(0);
    expect(await db.prisma.booking.count({ where: { source: 'AGENT' } })).toBeGreaterThan(0);
  });

  it('removes bookings made by visitors and is idempotent', async () => {
    await seed();
    const clinic = await db.prisma.clinic.findFirstOrThrow();
    const doctor = await db.prisma.doctor.findFirstOrThrow();
    const visitor = await createUser(db.prisma, {});
    await db.prisma.booking.create({
      data: {
        clinicId: clinic.id,
        doctorId: doctor.id,
        patientId: visitor.id,
        startsAt: new Date('2027-03-01T10:00:00Z'),
        endsAt: new Date('2027-03-01T10:30:00Z'),
        source: 'APP',
      },
    });

    await resetDemo({ prisma: db.prisma, now: MONDAY });
    const first = await db.prisma.booking.count();
    await resetDemo({ prisma: db.prisma, now: MONDAY });

    await expect(db.prisma.booking.count({ where: { patientId: visitor.id } })).resolves.toBe(0);
    await expect(db.prisma.booking.count()).resolves.toBe(first);
  });

  it('re-flags databases seeded before demo mode existed and leaves other clinics alone', async () => {
    await seed();
    await db.prisma.user.updateMany({ data: { isDemo: false } });
    const other = await createClinic(db.prisma);
    const otherDoctor = await createDoctor(db.prisma, other.id);
    const patient = await createUser(db.prisma, {});
    await db.prisma.booking.create({
      data: {
        clinicId: other.id,
        doctorId: otherDoctor.id,
        patientId: patient.id,
        startsAt: new Date('2027-03-01T10:00:00Z'),
        endsAt: new Date('2027-03-01T10:30:00Z'),
        source: 'APP',
      },
    });

    await resetDemo({ prisma: db.prisma, now: MONDAY });

    await expect(
      db.prisma.user.findUniqueOrThrow({ where: { email: DEMO_ADMIN.email } }),
    ).resolves.toMatchObject({ isDemo: true });
    await expect(db.prisma.user.count({ where: { isDemo: true } })).resolves.toBe(3);
    await expect(db.prisma.booking.count({ where: { clinicId: other.id } })).resolves.toBe(1);
  });
});
