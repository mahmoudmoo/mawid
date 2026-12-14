import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { STATS_CACHE_TTL_MS, StatsService } from './stats.service';

import type { StatsRepository } from './stats.repository';

/** Wednesday 9 Dec 2026, 10:00 in Cairo (ISO week 2026-W50). */
const NOW = new Date('2026-12-09T08:00:00Z');
const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };
const doctorLogin = { userId: 'u1', role: 'DOCTOR' as const, clinicId: 'c1' };

const row = (status: string, source: string, count: number) => ({ status, source, count });

function setup() {
  let now = NOW.getTime();
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockImplementation(() => new Date(now));
  const repo = {
    clinicTimeZone: jest.fn().mockResolvedValue('Africa/Cairo'),
    findDoctorByUser: jest.fn().mockResolvedValue({
      id: 'd1',
      clinicId: 'c1',
      clinic: { timeZone: 'Africa/Cairo' },
    }),
    countByStatusAndSource: jest
      .fn()
      .mockResolvedValueOnce([
        row('CONFIRMED', 'AGENT', 3),
        row('ATTENDED', 'APP', 4),
        row('NO_SHOW', 'PHONE', 1),
        row('CANCELLED', 'AGENT', 9),
      ])
      .mockResolvedValueOnce([row('ATTENDED', 'APP', 4)]),
    countByDoctor: jest.fn().mockResolvedValue([
      { id: 'd2', nameEn: 'Dr. B', nameAr: 'ب', bookings: 4 },
      { id: 'd1', nameEn: 'Dr. A', nameAr: 'أ', bookings: 4 },
    ]),
    countPerLocalDay: jest.fn().mockResolvedValue([{ date: '2026-12-09', count: 8 }]),
    listToday: jest.fn().mockResolvedValue([
      {
        id: 'b1',
        startsAt: new Date('2026-12-09T14:00:00Z'),
        status: 'CONFIRMED',
        source: 'AGENT',
        patientName: null,
        patient: { fullName: 'Nour' },
        doctor: { id: 'd1', nameEn: 'Dr. A', nameAr: 'أ' },
      },
    ]),
    countTopics: jest.fn().mockResolvedValue([
      { topic: 'book', conversations: 3 },
      { topic: 'other', conversations: 1 },
    ]),
  };
  const service = new StatsService(repo as unknown as StatsRepository, clock);
  return { repo, service, advance: (ms: number) => (now += ms) };
}

describe('StatsService.overview', () => {
  it('derives every card from the aggregates', async () => {
    const { service, repo } = setup();
    const body = await service.overview(admin, {});

    expect(body).toMatchObject({
      week: '2026-W50',
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      today: '2026-12-09',
      // The cancelled bookings are not counted.
      bookings: { total: 8, previous: 4, changePct: 100 },
      assistant: { count: 3, sharePct: 38 },
      // 1 no-show of the 5 visits with an outcome.
      noShow: { ratePct: 20, previousRatePct: 0 },
      conversations: 4,
    });
    // Ties go to the doctor whose name sorts first.
    expect(body.topDoctor?.id).toBe('d1');
    expect(body.perDay).toHaveLength(7);
    expect(body.perDay[2]).toEqual({ date: '2026-12-09', count: 8 });
    expect(body.perDay[0]).toEqual({ date: '2026-12-07', count: 0 });
    expect(body.todayBookings[0]).toMatchObject({
      patientName: 'Nour',
      startsAt: '2026-12-09T16:00:00+02:00',
    });
    expect(body.topics.map((t) => [t.topic, t.sharePct])).toEqual([
      ['book', 75],
      ['prices', 0],
      ['reschedule', 0],
      ['other', 25],
    ]);
    // The week is cut at Cairo midnight (UTC+2 in December), not at UTC midnight.
    const [, current] = repo.countByStatusAndSource.mock.calls[0] as [unknown, { startsAt: Date }];
    expect(current.startsAt.toISOString()).toBe('2026-12-06T22:00:00.000Z');
  });

  it('uses the requested week, and the phone name over the account name', async () => {
    const { service, repo } = setup();
    repo.listToday.mockResolvedValue([
      {
        id: 'b2',
        startsAt: NOW,
        status: 'CONFIRMED',
        source: 'PHONE',
        patientName: 'Walk In',
        patient: { fullName: 'Phone line' },
        doctor: { id: 'd1', nameEn: 'A', nameAr: 'أ' },
      },
    ]);
    const body = await service.overview(admin, { week: '2026-W49' });
    expect(body.weekStart).toBe('2026-11-30');
    expect(body.todayBookings[0]?.patientName).toBe('Walk In');
  });

  it('reports nulls for an empty week instead of dividing by zero', async () => {
    const { service, repo } = setup();
    repo.countByStatusAndSource.mockReset().mockResolvedValue([]);
    repo.countByDoctor.mockResolvedValue([]);
    repo.countTopics.mockResolvedValue([]);
    const body = await service.overview(admin, {});
    expect(body).toMatchObject({
      bookings: { total: 0, changePct: null },
      assistant: { sharePct: null },
      noShow: { ratePct: null, previousRatePct: null },
      topDoctor: null,
      conversations: 0,
    });
    expect(body.topics.every((t) => t.sharePct === 0)).toBe(true);
  });

  it('caches per clinic for 60 seconds and then recomputes', async () => {
    const { service, repo, advance } = setup();
    repo.countByStatusAndSource.mockResolvedValue([]);
    await service.overview(admin, {});
    await service.overview(admin, {});
    expect(repo.clinicTimeZone).toHaveBeenCalledTimes(1);
    await service.overview({ ...admin, clinicId: 'c2' }, {});
    expect(repo.clinicTimeZone).toHaveBeenCalledTimes(2);
    advance(STATS_CACHE_TTL_MS + 1);
    await service.overview(admin, {});
    expect(repo.clinicTimeZone).toHaveBeenCalledTimes(3);
  });

  it('bounds the cache', async () => {
    const { service, repo } = setup();
    repo.countByStatusAndSource.mockResolvedValue([]);
    for (let i = 0; i < 250; i += 1) {
      await service.overview({ ...admin, clinicId: `c${i}` }, {});
    }
    expect(repo.clinicTimeZone).toHaveBeenCalledTimes(250);
  });

  it('refuses a patient and a vanished clinic', async () => {
    const { service, repo } = setup();
    await expect(
      service.overview({ userId: 'p', role: 'PATIENT', clinicId: null }, {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    repo.clinicTimeZone.mockResolvedValue(null);
    await expect(service.overview(admin, {})).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('StatsService.doctorWeek', () => {
  it("counts the doctor's own week", async () => {
    const { service, repo } = setup();
    repo.countByStatusAndSource
      .mockReset()
      .mockResolvedValue([
        row('CONFIRMED', 'AGENT', 2),
        row('ATTENDED', 'APP', 3),
        row('NO_SHOW', 'APP', 1),
      ]);
    await expect(service.doctorWeek(doctorLogin)).resolves.toEqual({
      week: '2026-W50',
      bookings: 6,
      viaAssistant: 2,
      noShowPct: 25,
    });
    expect(repo.countByStatusAndSource).toHaveBeenCalledWith(
      { clinicId: 'c1', doctorId: 'd1' },
      expect.anything(),
    );
  });

  it('answers 404 for a login without a doctor profile', async () => {
    const { service, repo } = setup();
    repo.findDoctorByUser.mockResolvedValue(null);
    await expect(service.doctorWeek(doctorLogin)).rejects.toBeInstanceOf(NotFoundException);
  });
});
