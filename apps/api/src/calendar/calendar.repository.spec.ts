import { CalendarRepository } from './calendar.repository';

import type { PrismaService } from '../database/prisma.service';

const row = {
  id: 'd1',
  nameEn: 'Dr. A',
  nameAr: 'د. أ',
  visitMinutes: 30,
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  clinic: { timeZone: 'Africa/Cairo' },
  workingHours: [{ weekday: 0, startMinute: 960, endMinute: 1200 }],
};
const window = { startsAt: new Date(0), endsAt: new Date(1000) };

function setup() {
  const prisma = {
    doctor: { findMany: jest.fn().mockResolvedValue([row]) },
    timeOff: { findMany: jest.fn().mockResolvedValue([{ doctorId: 'd1' }]) },
    clinic: { findUnique: jest.fn().mockResolvedValue({ timeZone: 'Africa/Cairo' }) },
  };
  return { prisma, repo: new CalendarRepository(prisma as unknown as PrismaService) };
}

describe('CalendarRepository', () => {
  it("lists only the clinic's accepting doctors and flattens the time zone and hours", async () => {
    const { prisma, repo } = setup();
    const [doctor] = await repo.listColumns('c1');
    expect(doctor).toMatchObject({
      id: 'd1',
      timeZone: 'Africa/Cairo',
      hours: [{ weekday: 0, startMinute: 960, endMinute: 1200 }],
    });
    expect(doctor).not.toHaveProperty('clinic');
    expect(prisma.doctor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicId: 'c1', acceptingBookings: true } }),
    );
  });

  it('loads time off that overlaps the window, skipping the query with no doctors', async () => {
    const { prisma, repo } = setup();
    await expect(repo.listTimeOff([], window)).resolves.toEqual([]);
    expect(prisma.timeOff.findMany).not.toHaveBeenCalled();
    await repo.listTimeOff(['d1'], window);
    expect(prisma.timeOff.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          doctorId: { in: ['d1'] },
          startsAt: { lt: window.endsAt },
          endsAt: { gt: window.startsAt },
        },
      }),
    );
  });

  it('reads the clinic time zone, or null for an unknown clinic', async () => {
    const { prisma, repo } = setup();
    await expect(repo.clinicTimeZone('c1')).resolves.toBe('Africa/Cairo');
    prisma.clinic.findUnique.mockResolvedValueOnce(null);
    await expect(repo.clinicTimeZone('gone')).resolves.toBeNull();
  });
});
