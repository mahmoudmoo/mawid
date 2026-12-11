import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { CalendarService } from './calendar.service';

import type { BookingsService } from '../bookings/bookings.service';
import type { CalendarRepository } from './calendar.repository';

/** Sunday 13 Dec 2026, 16:10 in Cairo: the 16:00 slot has started, 16:30 has not. */
const NOW = new Date('2026-12-13T14:10:00Z');
const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };

const doctor = {
  id: 'd1',
  nameEn: 'Dr. Sara',
  nameAr: 'د. سارة',
  visitMinutes: 30,
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  timeZone: 'Africa/Cairo',
  hours: [{ weekday: 0, startMinute: 16 * 60, endMinute: 18 * 60 }],
};

const booking = {
  id: 'b1',
  doctor: { id: 'd1' },
  startsAt: '2026-12-13T17:00:00+02:00',
  endsAt: '2026-12-13T17:30:00+02:00',
};

function setup() {
  const repo = {
    clinicTimeZone: jest.fn().mockResolvedValue('Africa/Cairo'),
    listColumns: jest.fn().mockResolvedValue([doctor]),
    listTimeOff: jest.fn().mockResolvedValue([
      {
        doctorId: 'd1',
        startsAt: new Date('2026-12-13T14:30:00Z'),
        endsAt: new Date('2026-12-13T15:00:00Z'),
        reason: 'Conference',
      },
    ]),
  };
  const bookings = { listForClinic: jest.fn().mockResolvedValue({ bookings: [booking] }) };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const service = new CalendarService(
    repo as unknown as CalendarRepository,
    bookings as unknown as BookingsService,
    clock,
  );
  return { repo, bookings, service };
}

describe('CalendarService', () => {
  it('lays every slot of the day and marks booked, time off and free cells', async () => {
    const { service } = setup();
    const day = await service.day(admin, { date: '2026-12-13' });
    expect(day).toMatchObject({ date: '2026-12-13', timeZone: 'Africa/Cairo' });
    const slots = day.doctors[0]?.slots ?? [];
    expect(slots.map((s) => [s.startsAt.slice(11, 16), s.state, s.past])).toEqual([
      ['16:00', 'FREE', true],
      ['16:30', 'TIME_OFF', false],
      ['17:00', 'BOOKED', false],
      ['17:30', 'FREE', false],
    ]);
    expect(slots[1]?.timeOffReason).toBe('Conference');
    expect(slots[2]?.booking?.id).toBe('b1');
    expect(slots[0]?.booking).toBeNull();
  });

  it("defaults to today in the clinic's time zone and has no cells on a closed day", async () => {
    const { service, bookings } = setup();
    const today = await service.day(admin, {});
    expect(today.date).toBe('2026-12-13');
    expect(today.doctors[0]?.slots).toHaveLength(4);
    expect(bookings.listForClinic).toHaveBeenCalledWith(admin, {});
    const monday = await service.day(admin, { date: '2026-12-14' });
    expect(monday.doctors[0]?.slots).toEqual([]);
  });

  it('is 404 for an unknown clinic and 403 for a patient', async () => {
    const { service, repo } = setup();
    repo.clinicTimeZone.mockResolvedValueOnce(null);
    await expect(service.day(admin, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.day({ userId: 'p1', role: 'PATIENT', clinicId: null }, {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
