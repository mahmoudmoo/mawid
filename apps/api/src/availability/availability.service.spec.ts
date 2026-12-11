import { NotFoundException } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { AvailabilityCache } from './availability.cache';
import { AvailabilityService } from './availability.service';

import type {
  AvailabilityRepository,
  BookableDoctor,
  ScheduleInputs,
} from './availability.repository';

const NOW = new Date('2026-12-09T08:00:00Z'); // Wednesday 10:00 in Cairo
const patient = { userId: 'u1', role: 'PATIENT' as const, clinicId: null };
const admin = { userId: 'u2', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };

function doctor(id: string, overrides: Partial<BookableDoctor> = {}): BookableDoctor {
  return {
    id,
    nameEn: `Dr. ${id}`,
    nameAr: `د. ${id}`,
    feeEgp: 300,
    visitMinutes: 30,
    specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
    timeZone: 'Africa/Cairo',
    ...overrides,
  };
}

/** Sunday 16:00–17:00 for every doctor. */
const sunday: ScheduleInputs = {
  hours: [{ weekday: 0, startMinute: 960, endMinute: 1020 }],
  timeOff: [],
  bookings: [],
};

function setup(doctors: BookableDoctor[] = [doctor('d1')]) {
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const cache = new AvailabilityCache(clock);
  const repo = {
    findBookable: jest.fn().mockResolvedValue(doctors[0] ?? null),
    listBookable: jest.fn().mockResolvedValue(doctors),
    loadInputs: jest.fn((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, structuredClone(sunday)]))),
    ),
  };
  const service = new AvailabilityService(repo as unknown as AvailabilityRepository, cache, clock);
  return { repo, cache, service };
}

describe('AvailabilityService', () => {
  describe('forDoctor', () => {
    it('answers days from today (clinic date) with slots in the clinic offset', async () => {
      const { repo, service } = setup();
      const result = await service.forDoctor(patient, 'd1', {});
      expect(repo.findBookable).toHaveBeenCalledWith('d1', undefined);
      expect(result.doctorId).toBe('d1');
      expect(result.timeZone).toBe('Africa/Cairo');
      expect(result.visitMinutes).toBe(30);
      expect(result.days.map((d) => d.date)).toEqual([
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
        '2026-12-13',
        '2026-12-14',
        '2026-12-15',
      ]);
      expect(result.days[4]).toEqual({
        date: '2026-12-13',
        closed: false,
        slots: [
          {
            startsAt: '2026-12-13T16:00:00+02:00',
            endsAt: '2026-12-13T16:30:00+02:00',
            available: true,
          },
          {
            startsAt: '2026-12-13T16:30:00+02:00',
            endsAt: '2026-12-13T17:00:00+02:00',
            available: true,
          },
        ],
      });
      expect(result.days[0]?.closed).toBe(true);
    });

    it('honours from/days and loads only the window those days can touch', async () => {
      const { repo, service } = setup();
      const result = await service.forDoctor(admin, 'd1', { from: '2026-12-13', days: 2 });
      expect(repo.findBookable).toHaveBeenCalledWith('d1', 'c1');
      expect(result.days.map((d) => d.date)).toEqual(['2026-12-13', '2026-12-14']);
      expect(repo.loadInputs).toHaveBeenCalledWith(['d1'], {
        startsAt: new Date('2026-12-12T10:00:00Z'),
        endsAt: new Date('2026-12-15T14:00:00Z'),
      });
    });

    it('404s an unknown, non-bookable or other-clinic doctor', async () => {
      const { repo, service } = setup();
      repo.findBookable.mockResolvedValue(null);
      await expect(service.forDoctor(admin, 'dX', {})).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.loadInputs).not.toHaveBeenCalled();
    });

    it('serves repeated requests from the cache until the doctor is invalidated', async () => {
      const { repo, cache, service } = setup();
      await service.forDoctor(patient, 'd1', { from: '2026-12-13', days: 3 });
      await service.forDoctor(patient, 'd1', { from: '2026-12-13', days: 3 });
      await service.forDoctor(patient, 'd1', { from: '2026-12-14', days: 2 }); // subset: cached
      expect(repo.loadInputs).toHaveBeenCalledTimes(1);

      await service.forDoctor(patient, 'd1', { from: '2026-12-13', days: 4 }); // one day missing
      expect(repo.loadInputs).toHaveBeenCalledTimes(2);

      cache.invalidateDoctor('d1');
      await service.forDoctor(patient, 'd1', { from: '2026-12-13', days: 3 });
      expect(repo.loadInputs).toHaveBeenCalledTimes(3);
    });

    it('works for a doctor with no stored inputs at all', async () => {
      const { repo, service } = setup();
      repo.loadInputs.mockResolvedValue(new Map());
      const result = await service.forDoctor(patient, 'd1', { from: '2026-12-13', days: 1 });
      expect(result.days).toEqual([{ date: '2026-12-13', closed: true, slots: [] }]);
    });
  });

  describe('search', () => {
    it('returns the earliest free slots across doctors with their public details', async () => {
      const { repo, service } = setup([doctor('d2'), doctor('d1', { feeEgp: 450 })]);
      repo.loadInputs.mockResolvedValue(
        new Map([
          ['d1', structuredClone(sunday)],
          [
            'd2',
            {
              ...structuredClone(sunday),
              bookings: [
                {
                  startsAt: new Date('2026-12-13T14:00:00Z'),
                  endsAt: new Date('2026-12-13T14:30:00Z'),
                },
              ],
            },
          ],
        ]),
      );
      const result = await service.search(patient, {
        specialty: 'dent',
        date: '2026-12-13',
        limit: 3,
      });
      expect(repo.listBookable).toHaveBeenCalledWith(undefined, 'dent');
      expect(result.slots.map((s) => `${s.doctor.id}@${s.startsAt}`)).toEqual([
        'd1@2026-12-13T16:00:00+02:00',
        'd1@2026-12-13T16:30:00+02:00',
        'd2@2026-12-13T16:30:00+02:00',
      ]);
      expect(result.slots[0]).toEqual({
        doctor: {
          id: 'd1',
          nameEn: 'Dr. d1',
          nameAr: 'د. d1',
          specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
          feeEgp: 450,
        },
        startsAt: '2026-12-13T16:00:00+02:00',
        endsAt: '2026-12-13T16:30:00+02:00',
      });
    });

    it('applies after/before and defaults to today, one day, five results', async () => {
      const { repo, service } = setup();
      const today = await service.search(admin, {});
      expect(repo.listBookable).toHaveBeenCalledWith('c1', undefined);
      expect(today.slots).toEqual([]); // Wednesday: closed

      const windowed = await service.search(admin, {
        date: '2026-12-13',
        after: '16:30',
        before: '17:00',
      });
      expect(windowed.slots.map((s) => s.startsAt)).toEqual(['2026-12-13T16:30:00+02:00']);

      const week = await service.search(admin, { days: 7 });
      expect(week.slots.map((s) => s.startsAt)).toEqual([
        '2026-12-13T16:00:00+02:00',
        '2026-12-13T16:30:00+02:00',
      ]);
    });

    it('does not query bookings when no doctor matches', async () => {
      const { repo, service } = setup([]);
      await expect(service.search(patient, { specialty: 'none' })).resolves.toEqual({ slots: [] });
      expect(repo.loadInputs).not.toHaveBeenCalled();
    });
  });

  describe('slotStatus', () => {
    const target = { id: 'd1', timeZone: 'Africa/Cairo', visitMinutes: 30 };

    it('reads the database, not the cache, for the requested day', async () => {
      const { repo, cache, service } = setup();
      await service.forDoctor(patient, 'd1', { from: '2026-12-13', days: 1 });
      await expect(service.slotStatus(target, new Date('2026-12-13T14:00:00Z'))).resolves.toBe(
        'FREE',
      );
      expect(repo.loadInputs).toHaveBeenCalledTimes(2);
      expect(repo.loadInputs).toHaveBeenLastCalledWith(
        ['d1'],
        expect.objectContaining({ startsAt: expect.any(Date) as unknown }),
        undefined,
      );
      expect(cache.get('d1', '2026-12-13')).toBeDefined();
    });

    it('is TAKEN when a confirmed booking overlaps the slot', async () => {
      const { repo, service } = setup();
      repo.loadInputs.mockResolvedValueOnce(
        new Map([
          [
            'd1',
            {
              ...sunday,
              bookings: [
                {
                  startsAt: new Date('2026-12-13T14:00:00Z'),
                  endsAt: new Date('2026-12-13T14:30:00Z'),
                },
              ],
            },
          ],
        ]),
      );
      await expect(
        service.slotStatus(target, new Date('2026-12-13T14:00:00Z'), { excludeBookingId: 'b9' }),
      ).resolves.toBe('TAKEN');
      expect(repo.loadInputs).toHaveBeenCalledWith(['d1'], expect.anything(), 'b9');
    });

    it.each([
      ['off the visit grid', '2026-12-13T14:10:00Z'],
      ['outside the working range', '2026-12-13T16:00:00Z'],
      ['on a closed day', '2026-12-14T14:00:00Z'],
      ['in the past', '2026-12-06T14:00:00Z'],
    ])('is OUTSIDE_HOURS %s', async (_label, iso) => {
      const { service } = setup();
      await expect(service.slotStatus(target, new Date(iso))).resolves.toBe('OUTSIDE_HOURS');
    });

    it('is OUTSIDE_HOURS when the doctor has no inputs at all', async () => {
      const { repo, service } = setup();
      repo.loadInputs.mockResolvedValueOnce(new Map());
      await expect(service.slotStatus(target, new Date('2026-12-13T14:00:00Z'))).resolves.toBe(
        'OUTSIDE_HOURS',
      );
    });
  });
});
