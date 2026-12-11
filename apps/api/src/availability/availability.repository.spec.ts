import { AvailabilityRepository } from './availability.repository';

import type { PrismaService } from '../database/prisma.service';

const row = {
  id: 'd1',
  nameEn: 'Dr. A',
  nameAr: 'د. أ',
  feeEgp: 300,
  visitMinutes: 30,
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  clinic: { timeZone: 'Africa/Cairo' },
};

function setup() {
  const prisma = {
    doctor: {
      findFirst: jest.fn().mockResolvedValue(row),
      findMany: jest.fn().mockResolvedValue([row]),
    },
    workingHours: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ doctorId: 'd1', weekday: 0, startMinute: 960, endMinute: 1200 }]),
    },
    timeOff: {
      findMany: jest.fn().mockResolvedValue([
        {
          doctorId: 'd2',
          startsAt: new Date('2026-12-13T00:00:00Z'),
          endsAt: new Date('2026-12-14T00:00:00Z'),
        },
        { doctorId: 'gone', startsAt: new Date(0), endsAt: new Date(1) },
      ]),
    },
    booking: {
      findMany: jest.fn().mockResolvedValue([
        {
          doctorId: 'd1',
          startsAt: new Date('2026-12-13T14:00:00Z'),
          endsAt: new Date('2026-12-13T14:30:00Z'),
        },
      ]),
    },
  };
  return { prisma, repo: new AvailabilityRepository(prisma as unknown as PrismaService) };
}

const doctor = {
  id: 'd1',
  nameEn: 'Dr. A',
  nameAr: 'د. أ',
  feeEgp: 300,
  visitMinutes: 30,
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  timeZone: 'Africa/Cairo',
};

describe('AvailabilityRepository (unit)', () => {
  it('finds a bookable doctor, scoped to a clinic when one is given', async () => {
    const { prisma, repo } = setup();
    await expect(repo.findBookable('d1', 'c1')).resolves.toEqual(doctor);
    expect(prisma.doctor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd1', acceptingBookings: true, clinicId: 'c1' } }),
    );
    await repo.findBookable('d1', undefined);
    expect(prisma.doctor.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'd1', acceptingBookings: true } }),
    );
    prisma.doctor.findFirst.mockResolvedValue(null);
    await expect(repo.findBookable('d9', 'c1')).resolves.toBeNull();
  });

  it('lists bookable doctors by clinic and specialty', async () => {
    const { prisma, repo } = setup();
    await expect(repo.listBookable('c1', 'dent')).resolves.toEqual([doctor]);
    expect(prisma.doctor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { acceptingBookings: true, clinicId: 'c1', specialty: { key: 'dent' } },
        orderBy: { id: 'asc' },
      }),
    );
    await repo.listBookable(undefined, undefined);
    expect(prisma.doctor.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { acceptingBookings: true } }),
    );
  });

  it('loads inputs of several doctors in three overlapping-window queries', async () => {
    const { prisma, repo } = setup();
    const window = {
      startsAt: new Date('2026-12-12T10:00:00Z'),
      endsAt: new Date('2026-12-15T14:00:00Z'),
    };
    const inputs = await repo.loadInputs(['d1', 'd2'], window);
    const overlapping = { startsAt: { lt: window.endsAt }, endsAt: { gt: window.startsAt } };
    expect(prisma.timeOff.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { doctorId: { in: ['d1', 'd2'] }, ...overlapping } }),
    );
    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { doctorId: { in: ['d1', 'd2'] }, status: 'CONFIRMED', ...overlapping },
      }),
    );
    expect(inputs.get('d1')).toEqual({
      hours: [{ weekday: 0, startMinute: 960, endMinute: 1200 }],
      timeOff: [],
      bookings: [
        { startsAt: new Date('2026-12-13T14:00:00Z'), endsAt: new Date('2026-12-13T14:30:00Z') },
      ],
    });
    expect(inputs.get('d2')?.timeOff).toHaveLength(1);
    expect(inputs.has('gone')).toBe(false);
  });

  it('can leave one booking out of the inputs (a reschedule moving within its own slot)', async () => {
    const { prisma, repo } = setup();
    const window = { startsAt: new Date(0), endsAt: new Date(1) };
    await repo.loadInputs(['d1'], window, 'b1');
    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: 'b1' } }) as unknown,
      }),
    );
  });

  it('skips the queries when there is no doctor', async () => {
    const { prisma, repo } = setup();
    const inputs = await repo.loadInputs([], { startsAt: new Date(0), endsAt: new Date(1) });
    expect(inputs.size).toBe(0);
    expect(prisma.workingHours.findMany).not.toHaveBeenCalled();
  });
});
