import { ScheduleRepository } from './schedule.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const doctor = {
    findFirst: jest.fn().mockResolvedValue({ id: 'd1', clinic: { timeZone: 'Africa/Cairo' } }),
    findUnique: jest.fn().mockResolvedValue({ id: 'd1', clinic: { timeZone: 'Africa/Cairo' } }),
  };
  const workingHours = {
    findMany: jest.fn().mockResolvedValue([]),
    deleteMany: jest.fn().mockReturnValue('delete-op'),
    createMany: jest.fn().mockReturnValue('create-op'),
  };
  const timeOff = {
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({ id: 't1' }),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const booking = {
    findMany: jest.fn().mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const notification = { createMany: jest.fn().mockResolvedValue({ count: 0 }) };
  const tx = { timeOff, booking, notification };
  const prisma = {
    doctor,
    workingHours,
    timeOff,
    booking,
    $transaction: jest.fn((arg: unknown) =>
      typeof arg === 'function' ? (arg as (t: typeof tx) => unknown)(tx) : Promise.resolve(arg),
    ),
  };
  return {
    doctor,
    workingHours,
    timeOff,
    booking,
    notification,
    prisma,
    repo: new ScheduleRepository(prisma as unknown as PrismaService),
  };
}

const range = {
  startsAt: new Date('2026-12-12T14:00:00Z'),
  endsAt: new Date('2026-12-12T16:00:00Z'),
};

const notify = jest.fn((booking: { patientId: string }) => ({
  userId: booking.patientId,
  type: 'BOOKING_NEEDS_RESCHEDULE' as const,
  payload: {} as never,
}));

describe('ScheduleRepository (unit)', () => {
  beforeEach(() => notify.mockClear());

  it('finds a doctor only inside the given clinic', async () => {
    const { doctor, repo } = setup();
    await expect(repo.findTargetInClinic('d1', 'c1')).resolves.toEqual({
      doctorId: 'd1',
      timeZone: 'Africa/Cairo',
    });
    expect(doctor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd1', clinicId: 'c1' } }),
    );
    doctor.findFirst.mockResolvedValue(null);
    await expect(repo.findTargetInClinic('d1', 'other')).resolves.toBeNull();
  });

  it('finds the doctor profile of a user', async () => {
    const { doctor, repo } = setup();
    await expect(repo.findTargetByUser('u1')).resolves.toMatchObject({ doctorId: 'd1' });
    expect(doctor.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' } }),
    );
    doctor.findUnique.mockResolvedValue(null);
    await expect(repo.findTargetByUser('u2')).resolves.toBeNull();
  });

  it('lists hours sorted by weekday then start', async () => {
    const { workingHours, repo } = setup();
    await repo.listHours('d1');
    expect(workingHours.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { doctorId: 'd1' },
        orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
      }),
    );
  });

  it('replaces the week in one transaction', async () => {
    const { prisma, workingHours, repo } = setup();
    await repo.replaceHours('d1', [{ weekday: 0, startMinute: 960, endMinute: 1200 }]);
    expect(workingHours.deleteMany).toHaveBeenCalledWith({ where: { doctorId: 'd1' } });
    expect(workingHours.createMany).toHaveBeenCalledWith({
      data: [{ doctorId: 'd1', weekday: 0, startMinute: 960, endMinute: 1200 }],
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(['delete-op', 'create-op']);
  });

  it('lists blocks that have not ended', async () => {
    const { timeOff, repo } = setup();
    const now = new Date();
    await repo.listTimeOff('d1', now);
    expect(timeOff.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { doctorId: 'd1', endsAt: { gt: now } } }),
    );
  });

  it('creates a block and flags overlapping confirmed bookings', async () => {
    const { booking, notification, repo } = setup();
    booking.findMany.mockResolvedValue([
      { id: 'b1', patientId: 'p1', source: 'APP' },
      { id: 'b2', patientId: 'p2', source: 'PHONE' },
    ]);
    const result = await repo.createTimeOff('d1', { ...range, reason: null }, notify);
    expect(booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          doctorId: 'd1',
          status: 'CONFIRMED',
          startsAt: { lt: range.endsAt },
          endsAt: { gt: range.startsAt },
        },
      }),
    );
    expect(booking.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['b1', 'b2'] } },
      data: { needsReschedule: true },
    });
    expect(result.affected).toHaveLength(2);
    // Same transaction; the phone booking's patient cannot sign in, so only the app one is told.
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: 'p1', type: 'BOOKING_NEEDS_RESCHEDULE' })],
    });
  });

  it('does not touch bookings when nothing overlaps', async () => {
    const { booking, notification, repo } = setup();
    await repo.createTimeOff('d1', { ...range, reason: 'x' }, notify);
    expect(booking.updateMany).not.toHaveBeenCalled();
    expect(notification.createMany).not.toHaveBeenCalled();
  });

  it('deletes only the doctor own block', async () => {
    const { timeOff, repo } = setup();
    await expect(repo.deleteTimeOff('d1', 't1')).resolves.toBe(true);
    expect(timeOff.deleteMany).toHaveBeenCalledWith({ where: { id: 't1', doctorId: 'd1' } });
    timeOff.deleteMany.mockResolvedValue({ count: 0 });
    await expect(repo.deleteTimeOff('d1', 'nope')).resolves.toBe(false);
  });
});
