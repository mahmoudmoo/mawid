import { StatsRepository } from './stats.repository';

import type { PrismaService } from '../database/prisma.service';

const window = {
  startsAt: new Date('2026-12-06T22:00:00Z'),
  endsAt: new Date('2026-12-13T22:00:00Z'),
};

function setup() {
  const prisma = {
    clinic: { findUnique: jest.fn().mockResolvedValue({ timeZone: 'Africa/Cairo' }) },
    doctor: {
      findUnique: jest.fn().mockResolvedValue({ id: 'd1' }),
      findMany: jest.fn().mockResolvedValue([{ id: 'd1', nameEn: 'Dr. A', nameAr: 'د. أ' }]),
    },
    booking: {
      groupBy: jest.fn(),
      findMany: jest.fn().mockResolvedValue([{ id: 'b1' }]),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ date: '2026-12-07', count: 1 }]),
  };
  return { prisma, repo: new StatsRepository(prisma as unknown as PrismaService) };
}

describe('StatsRepository', () => {
  it('reads the clinic zone, null when the clinic is gone', async () => {
    const { prisma, repo } = setup();
    await expect(repo.clinicTimeZone('c1')).resolves.toBe('Africa/Cairo');
    prisma.clinic.findUnique.mockResolvedValue(null);
    await expect(repo.clinicTimeZone('c1')).resolves.toBeNull();
  });

  it('finds the doctor profile by login', async () => {
    const { prisma, repo } = setup();
    await repo.findDoctorByUser('u1');
    expect(prisma.doctor.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' } }),
    );
  });

  it('groups by status and source within the clinic, and one doctor when asked', async () => {
    const { prisma, repo } = setup();
    prisma.booking.groupBy.mockResolvedValue([
      { status: 'CONFIRMED', source: 'AGENT', _count: { _all: 2 } },
    ]);
    await expect(repo.countByStatusAndSource({ clinicId: 'c1' }, window)).resolves.toEqual([
      { status: 'CONFIRMED', source: 'AGENT', count: 2 },
    ]);
    await repo.countByStatusAndSource({ clinicId: 'c1', doctorId: 'd1' }, window);
    const [first, second] = prisma.booking.groupBy.mock.calls.map(
      (call: [{ where: object }]) => call[0].where,
    );
    expect(first).toEqual({
      clinicId: 'c1',
      startsAt: { gte: window.startsAt, lt: window.endsAt },
    });
    expect(second).toMatchObject({ clinicId: 'c1', doctorId: 'd1' });
  });

  it('names the busiest doctors of the clinic and skips the lookup when nothing was booked', async () => {
    const { prisma, repo } = setup();
    prisma.booking.groupBy.mockResolvedValue([{ doctorId: 'd1', _count: { _all: 4 } }]);
    await expect(repo.countByDoctor('c1', window)).resolves.toEqual([
      { id: 'd1', nameEn: 'Dr. A', nameAr: 'د. أ', bookings: 4 },
    ]);
    expect(prisma.doctor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicId: 'c1', id: { in: ['d1'] } } }),
    );
    prisma.booking.groupBy.mockResolvedValue([]);
    prisma.doctor.findMany.mockClear();
    await expect(repo.countByDoctor('c1', window)).resolves.toEqual([]);
    expect(prisma.doctor.findMany).not.toHaveBeenCalled();
  });

  it('runs the per-day and topic aggregates in SQL and lists the day without cancelled visits', async () => {
    const { prisma, repo } = setup();
    await expect(repo.countPerLocalDay('c1', window, 'Africa/Cairo')).resolves.toEqual([
      { date: '2026-12-07', count: 1 },
    ]);
    await repo.countTopics('c1', window);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    await repo.listToday('c1', window);
    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ clinicId: 'c1', status: { not: 'CANCELLED' } }) as object,
      }),
    );
  });
});
