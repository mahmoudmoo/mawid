import { BadRequestException, NotFoundException } from '@nestjs/common';

import { ScheduleService } from './schedule.service';

import type { AvailabilityCache } from '../availability/availability.cache';
import type { ScheduleRepository, ScheduleTarget } from './schedule.repository';

const CAIRO = 'Africa/Cairo';
const target: ScheduleTarget = { doctorId: 'd1', timeZone: CAIRO };

function setup() {
  const repo = {
    findTargetInClinic: jest.fn().mockResolvedValue(target),
    findTargetByUser: jest.fn().mockResolvedValue(target),
    listHours: jest.fn().mockResolvedValue([{ weekday: 0, startMinute: 960, endMinute: 1200 }]),
    replaceHours: jest.fn().mockResolvedValue(undefined),
    listTimeOff: jest.fn().mockResolvedValue([]),
    createTimeOff: jest.fn(),
    deleteTimeOff: jest.fn().mockResolvedValue(true),
  };
  const cache = { invalidateDoctor: jest.fn() };
  return {
    repo,
    cache,
    service: new ScheduleService(
      repo as unknown as ScheduleRepository,
      cache as unknown as AvailabilityCache,
    ),
  };
}

describe('ScheduleService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-11T10:00:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  describe('targets', () => {
    it('resolves a doctor of the admin clinic, 404 otherwise', async () => {
      const { repo, service } = setup();
      await expect(service.adminTarget('c1', 'd1')).resolves.toBe(target);
      expect(repo.findTargetInClinic).toHaveBeenCalledWith('d1', 'c1');
      repo.findTargetInClinic.mockResolvedValue(null);
      await expect(service.adminTarget('c2', 'd1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('resolves the signed-in doctor own profile, 404 when unlinked', async () => {
      const { repo, service } = setup();
      const principal = { userId: 'u1', role: 'DOCTOR' as const, clinicId: 'c1' };
      await expect(service.ownTarget(principal)).resolves.toBe(target);
      expect(repo.findTargetByUser).toHaveBeenCalledWith('u1');
      repo.findTargetByUser.mockResolvedValue(null);
      await expect(service.ownTarget(principal)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('hours', () => {
    it('formats stored minutes as HH:MM', async () => {
      const { service } = setup();
      await expect(service.getHours(target)).resolves.toEqual([
        { weekday: 0, start: '16:00', end: '20:00' },
      ]);
    });

    it('stores HH:MM as minutes and answers with the stored week', async () => {
      const { repo, cache, service } = setup();
      await service.replaceHours(target, [{ weekday: 2, start: '09:15', end: '12:30' }]);
      expect(repo.replaceHours).toHaveBeenCalledWith('d1', [
        { weekday: 2, startMinute: 555, endMinute: 750 },
      ]);
      expect(repo.listHours).toHaveBeenCalled();
      expect(cache.invalidateDoctor).toHaveBeenCalledWith('d1');
    });
  });

  describe('time off', () => {
    const record = {
      id: 't1',
      startsAt: new Date('2026-12-12T14:00:00Z'),
      endsAt: new Date('2026-12-12T16:00:00Z'),
      reason: 'Conference',
    };

    it('lists upcoming blocks in the clinic offset', async () => {
      const { repo, service } = setup();
      repo.listTimeOff.mockResolvedValue([record]);
      await expect(service.listTimeOff(target)).resolves.toEqual([
        {
          id: 't1',
          startsAt: '2026-12-12T16:00:00+02:00',
          endsAt: '2026-12-12T18:00:00+02:00',
          reason: 'Conference',
        },
      ]);
      expect(repo.listTimeOff).toHaveBeenCalledWith('d1', new Date('2026-12-11T10:00:00Z'));
    });

    it('creates a block and lists the affected bookings', async () => {
      const { repo, cache, service } = setup();
      repo.createTimeOff.mockResolvedValue({
        timeOff: record,
        affected: [
          {
            id: 'b1',
            code: 'MW-1',
            patientId: 'p1',
            startsAt: new Date('2026-12-12T14:30:00Z'),
            endsAt: new Date('2026-12-12T15:00:00Z'),
            doctor: { nameEn: 'Dr. Sara', nameAr: 'د. سارة' },
          },
        ],
      });
      const result = await service.createTimeOff(target, {
        startsAt: '2026-12-12T16:00:00+02:00',
        endsAt: '2026-12-12T18:00:00+02:00',
        reason: '',
      });
      expect(repo.createTimeOff).toHaveBeenCalledWith(
        'd1',
        { startsAt: record.startsAt, endsAt: record.endsAt, reason: null },
        expect.any(Function),
      );
      // The callback it hands the repository builds the patient's bilingual notification.
      const call = repo.createTimeOff.mock.calls[0] as unknown[];
      const notify = call[2] as (b: unknown) => unknown;
      expect(
        notify({
          id: 'b1',
          code: 'MW-1',
          patientId: 'p1',
          startsAt: new Date('2026-12-12T14:30:00Z'),
          doctor: { nameEn: 'Dr. Sara', nameAr: 'د. سارة' },
        }),
      ).toMatchObject({ userId: 'p1', type: 'BOOKING_NEEDS_RESCHEDULE' });
      expect(cache.invalidateDoctor).toHaveBeenCalledWith('d1');
      expect(result.affectedBookings).toEqual([
        {
          id: 'b1',
          code: 'MW-1',
          startsAt: '2026-12-12T16:30:00+02:00',
          endsAt: '2026-12-12T17:00:00+02:00',
        },
      ]);
    });

    it('rejects a block that already ended', async () => {
      const { service } = setup();
      await expect(
        service.createTimeOff(target, {
          startsAt: '2026-12-10T10:00:00Z',
          endsAt: '2026-12-11T09:00:00Z',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a block more than 60 days ahead, accepts one just inside', async () => {
      const { repo, service } = setup();
      repo.createTimeOff.mockResolvedValue({ timeOff: record, affected: [] });
      await expect(
        service.createTimeOff(target, {
          startsAt: '2027-02-09T10:00:00Z',
          endsAt: '2027-02-09T11:00:00Z',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.createTimeOff(target, {
          startsAt: '2027-02-08T10:00:00Z',
          endsAt: '2027-02-08T11:00:00Z',
        }),
      ).resolves.toBeDefined();
    });

    it('deletes, or 404 when the block is not the doctor own', async () => {
      const { repo, cache, service } = setup();
      await expect(service.deleteTimeOff(target, 't1')).resolves.toBeUndefined();
      expect(cache.invalidateDoctor).toHaveBeenCalledTimes(1);
      repo.deleteTimeOff.mockResolvedValue(false);
      await expect(service.deleteTimeOff(target, 't2')).rejects.toBeInstanceOf(NotFoundException);
      expect(cache.invalidateDoctor).toHaveBeenCalledTimes(1);
    });
  });

  describe('timeOffDays', () => {
    it('returns 60 days from today in the clinic zone, marking closed weekdays', async () => {
      const { service } = setup();
      const { timeZone, days } = await service.timeOffDays(target);
      expect(timeZone).toBe(CAIRO);
      expect(days).toHaveLength(60);
      // 2026-12-11 is a Friday; Sunday (weekday 0) is the only open day.
      expect(days[0]).toEqual({ date: '2026-12-11', weekday: 5, offset: '+02:00', open: false });
      expect(days[2]).toEqual({ date: '2026-12-13', weekday: 0, offset: '+02:00', open: true });
    });

    it('starts on the clinic-local date, not the UTC one', async () => {
      jest.setSystemTime(new Date('2026-12-11T23:30:00Z')); // already 01:30 on the 12th in Cairo
      const { service } = setup();
      const { days } = await service.timeOffDays(target);
      expect(days[0]?.date).toBe('2026-12-12');
    });

    it('switches to the DST offset when the clock changes', async () => {
      jest.setSystemTime(new Date('2026-04-20T10:00:00Z'));
      const { service } = setup();
      const { days } = await service.timeOffDays(target);
      expect(days.find((d) => d.date === '2026-04-23')?.offset).toBe('+02:00');
      expect(days.find((d) => d.date === '2026-04-24')?.offset).toBe('+03:00');
    });
  });
});
