import { randomUUID } from 'node:crypto';

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { AvailabilityCache } from '../availability/availability.cache';
import { Clock } from '../common/time/clock';
import { BookingsService, toBooking, toStaffBooking } from './bookings.service';

import type { AvailabilityService } from '../availability/availability.service';
import type { BookingRecord, BookingsRepository } from './bookings.repository';

/** Wednesday 9 Dec 2026, 10:00 in Cairo. */
const NOW = new Date('2026-12-09T08:00:00Z');
const HOUR_MS = 3_600_000;
const SUN_16 = '2026-12-13T16:00:00+02:00';
/** A fresh idempotency key per run (no key-like literals in the repo). */
const KEY = randomUUID();

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };
const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };
const doctorPrincipal = { userId: 'du1', role: 'DOCTOR' as const, clinicId: 'c1' };
const bookableDoctor = { id: 'd1', clinicId: 'c1', visitMinutes: 30, timeZone: 'Africa/Cairo' };

function record(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: 'b1',
    code: 'MW-2001',
    clinicId: 'c1',
    doctorId: 'd1',
    patientId: 'p1',
    startsAt: new Date(SUN_16),
    endsAt: new Date('2026-12-13T16:30:00+02:00'),
    status: 'CONFIRMED',
    source: 'APP',
    patientName: null,
    cancelledAt: null,
    rescheduledFromId: null,
    rescheduledTo: null,
    needsReschedule: false,
    createdAt: NOW,
    doctor: {
      id: 'd1',
      nameEn: 'Dr. Sara',
      nameAr: 'د. سارة',
      feeEgp: 400,
      specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
    },
    clinic: { timeZone: 'Africa/Cairo' },
    patient: { id: 'p1', fullName: 'Mona Adel', phone: null },
    ...overrides,
  };
}

function setup() {
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const cache = new AvailabilityCache(clock);
  const invalidate = jest.spyOn(cache, 'invalidateDoctor');
  const repo = {
    findBookableDoctor: jest.fn().mockResolvedValue(bookableDoctor),
    findDoctorByUser: jest.fn().mockResolvedValue({ id: 'd1', timeZone: 'Africa/Cairo' }),
    clinicTimeZone: jest.fn().mockResolvedValue('Africa/Cairo'),
    findOne: jest.fn().mockResolvedValue(record()),
    findByIdempotencyKey: jest.fn().mockResolvedValue(null),
    releaseIdempotencyKey: jest.fn().mockResolvedValue(undefined),
    create: jest.fn().mockResolvedValue(record()),
    listForPatient: jest.fn().mockResolvedValue([record()]),
    listInWindow: jest.fn().mockResolvedValue([record()]),
    cancel: jest.fn().mockResolvedValue(record({ status: 'CANCELLED', cancelledAt: NOW })),
    reschedule: jest.fn().mockResolvedValue(record({ id: 'b2', rescheduledFromId: 'b1' })),
    setStatus: jest.fn().mockResolvedValue(record({ status: 'ATTENDED' })),
    upsertPhonePatient: jest.fn().mockResolvedValue({ id: 'p9' }),
  };
  const availability = { slotStatus: jest.fn().mockResolvedValue('FREE') };
  const service = new BookingsService(
    repo as unknown as BookingsRepository,
    availability as unknown as AvailabilityService,
    cache,
    clock,
  );
  return { repo, availability, invalidate, service };
}

/** Awaits a promise expected to reject and returns the HTTP exception's `code`. */
async function codeOf(promise: Promise<unknown>, type: new (...args: never[]) => Error) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(type);
  return (error as { getResponse(): { code?: string } }).getResponse().code;
}

describe('BookingsService', () => {
  describe('create', () => {
    const input = { doctorId: 'd1', startsAt: SUN_16 };

    it('re-checks the slot, inserts with a derived end, and invalidates the cache', async () => {
      const { repo, availability, invalidate, service } = setup();
      const result = await service.create(patient, KEY, input);
      expect(availability.slotStatus).toHaveBeenCalledWith(bookableDoctor, new Date(SUN_16), {});
      expect(repo.create).toHaveBeenCalledWith({
        clinicId: 'c1',
        doctorId: 'd1',
        patientId: 'p1',
        startsAt: new Date(SUN_16),
        endsAt: new Date('2026-12-13T14:30:00Z'),
        source: 'APP',
        idempotencyKey: KEY,
      });
      expect(invalidate).toHaveBeenCalledWith('d1');
      expect(result.booking).toMatchObject({
        code: 'MW-2001',
        startsAt: '2026-12-13T16:00:00+02:00',
        endsAt: '2026-12-13T16:30:00+02:00',
        timeZone: 'Africa/Cairo',
        cancelledAt: null,
      });
      expect(result.booking).not.toHaveProperty('patient');
    });

    it('records the agent as the source when asked', async () => {
      const { repo, service } = setup();
      await service.create(patient, KEY, input, 'AGENT');
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ source: 'AGENT' }));
    });

    it('replays the same request without touching anything', async () => {
      const { repo, availability, service } = setup();
      repo.findByIdempotencyKey.mockResolvedValue(record());
      const result = await service.create(patient, KEY, {
        doctorId: 'd1',
        startsAt: '2026-12-13T14:00:00Z',
      });
      expect(result.booking.id).toBe('b1');
      expect(availability.slotStatus).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });

    it.each([
      ['another doctor', { doctorId: 'd2', startsAt: SUN_16 }],
      ['another time', { doctorId: 'd1', startsAt: '2026-12-13T16:30:00+02:00' }],
    ])('409 IDEMPOTENCY_MISMATCH when the key was used for %s', async (_label, other) => {
      const { repo, service } = setup();
      repo.findByIdempotencyKey.mockResolvedValue(record());
      await expect(codeOf(service.create(patient, KEY, other), ConflictException)).resolves.toBe(
        ErrorCode.IDEMPOTENCY_MISMATCH,
      );
    });

    it('releases a key older than 24 hours and books afresh', async () => {
      const { repo, service } = setup();
      repo.findByIdempotencyKey.mockResolvedValueOnce(
        record({ id: 'old', createdAt: new Date(NOW.getTime() - 24 * HOUR_MS) }),
      );
      await service.create(patient, KEY, { doctorId: 'd9', startsAt: SUN_16 });
      expect(repo.releaseIdempotencyKey).toHaveBeenCalledWith('old');
      expect(repo.create).toHaveBeenCalled();
    });

    it('answers a lost insert race on the same key as a replay', async () => {
      const { repo, service } = setup();
      repo.create.mockRejectedValueOnce(new ConflictException({ code: ErrorCode.CONFLICT }));
      repo.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(record({ id: 'won' }));
      await expect(service.create(patient, KEY, input)).resolves.toMatchObject({
        booking: { id: 'won' },
      });
    });

    it('answers as a replay when the re-check sees the slot taken by a copy of this request', async () => {
      const { repo, availability, service } = setup();
      availability.slotStatus.mockResolvedValueOnce('TAKEN');
      repo.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(record({ id: 'won' }));
      await expect(service.create(patient, KEY, input)).resolves.toMatchObject({
        booking: { id: 'won' },
      });
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('rethrows unexpected errors without a replay lookup', async () => {
      const { repo, service } = setup();
      repo.create.mockRejectedValueOnce(new Error('connection lost'));
      await expect(service.create(patient, KEY, input)).rejects.toThrow('connection lost');
      expect(repo.findByIdempotencyKey).toHaveBeenCalledTimes(1);
    });

    it('rethrows SLOT_TAKEN from the constraint when no request with the key won', async () => {
      const { repo, invalidate, service } = setup();
      repo.create.mockRejectedValueOnce(new ConflictException({ code: ErrorCode.SLOT_TAKEN }));
      await expect(codeOf(service.create(patient, KEY, input), ConflictException)).resolves.toBe(
        ErrorCode.SLOT_TAKEN,
      );
      expect(invalidate).not.toHaveBeenCalled();
    });

    it('404 for an unknown or non-bookable doctor', async () => {
      const { repo, service } = setup();
      repo.findBookableDoctor.mockResolvedValue(null);
      await expect(service.create(patient, KEY, input)).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      ['in the past', '2026-12-08T16:00:00+02:00'],
      ['inside the 30-minute lead time', '2026-12-09T10:29:00+02:00'],
    ])('422 BOOKING_TOO_SOON %s', async (_label, startsAt) => {
      const { availability, service } = setup();
      await expect(
        codeOf(
          service.create(patient, KEY, { doctorId: 'd1', startsAt }),
          UnprocessableEntityException,
        ),
      ).resolves.toBe(ErrorCode.BOOKING_TOO_SOON);
      expect(availability.slotStatus).not.toHaveBeenCalled();
    });

    it('accepts a slot exactly at the end of the lead time', async () => {
      const { repo, service } = setup();
      await service.create(patient, KEY, { doctorId: 'd1', startsAt: '2026-12-09T10:30:00+02:00' });
      expect(repo.create).toHaveBeenCalled();
    });

    it('422 OUTSIDE_WORKING_HOURS / 409 SLOT_TAKEN from the re-check', async () => {
      const { availability, repo, service } = setup();
      availability.slotStatus.mockResolvedValueOnce('OUTSIDE_HOURS');
      await expect(
        codeOf(service.create(patient, KEY, input), UnprocessableEntityException),
      ).resolves.toBe(ErrorCode.OUTSIDE_WORKING_HOURS);
      availability.slotStatus.mockResolvedValueOnce('TAKEN');
      await expect(codeOf(service.create(patient, KEY, input), ConflictException)).resolves.toBe(
        ErrorCode.SLOT_TAKEN,
      );
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  it('lists my upcoming bookings by default, or past ones', async () => {
    const { repo, service } = setup();
    await expect(service.listMine(patient, {})).resolves.toMatchObject({
      bookings: [{ id: 'b1' }],
    });
    expect(repo.listForPatient).toHaveBeenCalledWith('p1', 'upcoming', NOW);
    await service.listMine(patient, { status: 'past' });
    expect(repo.listForPatient).toHaveBeenLastCalledWith('p1', 'past', NOW);
  });

  describe('cancel', () => {
    it("scopes a patient to their own bookings and an admin to the clinic's", async () => {
      const { repo, invalidate, service } = setup();
      const result = await service.cancel(patient, 'b1');
      expect(repo.findOne).toHaveBeenCalledWith('b1', { patientId: 'p1' });
      expect(repo.cancel).toHaveBeenCalledWith('b1', NOW);
      expect(invalidate).toHaveBeenCalledWith('d1');
      expect(result.booking).toMatchObject({
        status: 'CANCELLED',
        cancelledAt: '2026-12-09T10:00:00+02:00',
      });
      await service.cancel(admin, 'b1');
      expect(repo.findOne).toHaveBeenLastCalledWith('b1', { clinicId: 'c1' });
    });

    it('tells the patient when the clinic cancels, but not for their own cancel', async () => {
      const { repo, service } = setup();
      await service.cancel(admin, 'b1');
      expect(repo.cancel).toHaveBeenLastCalledWith(
        'b1',
        NOW,
        expect.objectContaining({
          userId: 'p1',
          type: 'BOOKING_CANCELLED_BY_CLINIC',
          payload: expect.objectContaining({
            bookingId: 'b1',
            bookingCode: 'MW-2001',
          }) as unknown,
        }),
      );
      await service.cancel(patient, 'b1');
      expect(repo.cancel).toHaveBeenLastCalledWith('b1', NOW);
    });

    it('does not notify the lightweight patient of a phone booking', async () => {
      const { repo, service } = setup();
      repo.findOne.mockResolvedValueOnce(record({ source: 'PHONE' }));
      await service.cancel(admin, 'b1');
      expect(repo.cancel).toHaveBeenLastCalledWith('b1', NOW);
    });

    it('404 when the booking is not in scope', async () => {
      const { repo, service } = setup();
      repo.findOne.mockResolvedValue(null);
      await expect(service.cancel(patient, 'b1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('403 for an admin token without a clinic (fails closed)', async () => {
      const { service } = setup();
      await expect(service.cancel({ ...admin, clinicId: null }, 'b1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('409 BOOKING_NOT_ACTIVE for a booking that is not CONFIRMED, or lost a race', async () => {
      const { repo, service } = setup();
      repo.findOne.mockResolvedValueOnce(record({ status: 'CANCELLED', cancelledAt: NOW }));
      await expect(codeOf(service.cancel(patient, 'b1'), ConflictException)).resolves.toBe(
        ErrorCode.BOOKING_NOT_ACTIVE,
      );
      repo.cancel.mockResolvedValueOnce(null);
      await expect(codeOf(service.cancel(patient, 'b1'), ConflictException)).resolves.toBe(
        ErrorCode.BOOKING_NOT_ACTIVE,
      );
    });

    it('409 TOO_LATE_TO_CANCEL for a patient inside 2 hours; the admin may cancel', async () => {
      const { repo, service } = setup();
      const soon = record({ startsAt: new Date(NOW.getTime() + 2 * HOUR_MS - 1) });
      repo.findOne.mockResolvedValue(soon);
      await expect(codeOf(service.cancel(patient, 'b1'), ConflictException)).resolves.toBe(
        ErrorCode.TOO_LATE_TO_CANCEL,
      );
      await expect(service.cancel(admin, 'b1')).resolves.toBeDefined();
      repo.findOne.mockResolvedValue(record({ startsAt: new Date(NOW.getTime() + 2 * HOUR_MS) }));
      await expect(service.cancel(patient, 'b1')).resolves.toBeDefined();
    });
  });

  describe('toBooking', () => {
    it('exposes the replacement of a moved booking in the clinic offset', () => {
      const moved = toBooking(
        record({
          status: 'CANCELLED',
          rescheduledTo: { id: 'b2', startsAt: new Date('2026-12-14T16:30:00Z') },
        }),
      );
      expect(moved.rescheduledTo).toEqual({ id: 'b2', startsAt: '2026-12-14T18:30:00+02:00' });
      expect(toBooking(record()).rescheduledTo).toBeNull();
    });
  });

  describe('reschedule', () => {
    const input = { startsAt: '2026-12-13T17:00:00+02:00' };

    it('re-checks ignoring the booking itself, then moves it atomically', async () => {
      const { repo, availability, invalidate, service } = setup();
      const result = await service.reschedule(patient, 'b1', input);
      expect(repo.findOne).toHaveBeenCalledWith('b1', { patientId: 'p1' });
      expect(availability.slotStatus).toHaveBeenCalledWith(
        bookableDoctor,
        new Date(input.startsAt),
        { excludeBookingId: 'b1' },
      );
      expect(repo.reschedule).toHaveBeenCalledWith(
        'b1',
        {
          clinicId: 'c1',
          doctorId: 'd1',
          patientId: 'p1',
          startsAt: new Date(input.startsAt),
          endsAt: new Date('2026-12-13T15:30:00Z'),
          source: 'APP',
        },
        NOW,
      );
      expect(invalidate).toHaveBeenCalledWith('d1');
      expect(result.booking).toMatchObject({ id: 'b2', rescheduledFromId: 'b1' });
    });

    it('404 for a booking that is not mine, or a doctor no longer bookable', async () => {
      const { repo, service } = setup();
      repo.findOne.mockResolvedValueOnce(null);
      await expect(service.reschedule(patient, 'b1', input)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      repo.findBookableDoctor.mockResolvedValueOnce(null);
      await expect(service.reschedule(patient, 'b1', input)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('409 for an inactive booking, the cancel window, or a lost race', async () => {
      const { repo, service } = setup();
      repo.findOne.mockResolvedValueOnce(record({ status: 'ATTENDED' }));
      await expect(
        codeOf(service.reschedule(patient, 'b1', input), ConflictException),
      ).resolves.toBe(ErrorCode.BOOKING_NOT_ACTIVE);
      repo.findOne.mockResolvedValueOnce(record({ startsAt: new Date(NOW.getTime() + HOUR_MS) }));
      await expect(
        codeOf(service.reschedule(patient, 'b1', input), ConflictException),
      ).resolves.toBe(ErrorCode.TOO_LATE_TO_CANCEL);
      repo.reschedule.mockResolvedValueOnce(null);
      await expect(
        codeOf(service.reschedule(patient, 'b1', input), ConflictException),
      ).resolves.toBe(ErrorCode.BOOKING_NOT_ACTIVE);
    });

    it('leaves everything untouched when the new slot is taken (re-check or constraint)', async () => {
      const { repo, availability, invalidate, service } = setup();
      availability.slotStatus.mockResolvedValueOnce('TAKEN');
      await expect(
        codeOf(service.reschedule(patient, 'b1', input), ConflictException),
      ).resolves.toBe(ErrorCode.SLOT_TAKEN);
      expect(repo.reschedule).not.toHaveBeenCalled();
      repo.reschedule.mockRejectedValueOnce(new ConflictException({ code: ErrorCode.SLOT_TAKEN }));
      await expect(
        codeOf(service.reschedule(patient, 'b1', input), ConflictException),
      ).resolves.toBe(ErrorCode.SLOT_TAKEN);
      expect(invalidate).not.toHaveBeenCalled();
    });
  });

  describe('doctor', () => {
    it("lists the doctor's own clinic-local day (today by default)", async () => {
      const { repo, service } = setup();
      const result = await service.listForDoctor(doctorPrincipal, { date: '2026-12-13' });
      expect(repo.findDoctorByUser).toHaveBeenCalledWith('du1');
      expect(repo.listInWindow).toHaveBeenCalledWith(
        { doctorId: 'd1' },
        { startsAt: new Date('2026-12-12T22:00:00Z'), endsAt: new Date('2026-12-13T22:00:00Z') },
      );
      expect(result.bookings[0]?.patient).toEqual({ id: 'p1', fullName: 'Mona Adel', phone: null });
      await service.listForDoctor(doctorPrincipal, {});
      expect(repo.listInWindow).toHaveBeenLastCalledWith(
        { doctorId: 'd1' },
        { startsAt: new Date('2026-12-08T22:00:00Z'), endsAt: new Date('2026-12-09T22:00:00Z') },
      );
    });

    it('404 for a doctor login without a profile', async () => {
      const { repo, service } = setup();
      repo.findDoctorByUser.mockResolvedValue(null);
      await expect(service.listForDoctor(doctorPrincipal, {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.setStatus(doctorPrincipal, 'b1', { status: 'ATTENDED' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    describe('setStatus', () => {
      const started = () => record({ startsAt: new Date(NOW.getTime() - HOUR_MS) });

      it.each([
        ['CONFIRMED', 'ATTENDED'],
        ['CONFIRMED', 'NO_SHOW'],
        ['ATTENDED', 'NO_SHOW'],
        ['ATTENDED', 'CONFIRMED'],
        ['NO_SHOW', 'CONFIRMED'],
      ] as const)('%s → %s on a started visit of my own', async (from, to) => {
        const { repo, invalidate, service } = setup();
        repo.findOne.mockResolvedValue(record({ ...started(), status: from }));
        await service.setStatus(doctorPrincipal, 'b1', { status: to });
        expect(repo.findOne).toHaveBeenCalledWith('b1', { doctorId: 'd1' });
        expect(repo.setStatus).toHaveBeenCalledWith('b1', from, to);
        expect(invalidate).toHaveBeenCalledWith('d1');
      });

      it('is a no-op when the status is already the requested one', async () => {
        const { repo, service } = setup();
        repo.findOne.mockResolvedValue(record({ ...started(), status: 'ATTENDED' }));
        await expect(
          service.setStatus(doctorPrincipal, 'b1', { status: 'ATTENDED' }),
        ).resolves.toMatchObject({ booking: { status: 'ATTENDED' } });
        expect(repo.setStatus).not.toHaveBeenCalled();
      });

      it("404 for another doctor's booking", async () => {
        const { repo, service } = setup();
        repo.findOne.mockResolvedValue(null);
        await expect(
          service.setStatus(doctorPrincipal, 'b1', { status: 'ATTENDED' }),
        ).rejects.toBeInstanceOf(NotFoundException);
      });

      it('409 BOOKING_NOT_STARTED for a future visit', async () => {
        const { service } = setup();
        await expect(
          codeOf(
            service.setStatus(doctorPrincipal, 'b1', { status: 'ATTENDED' }),
            ConflictException,
          ),
        ).resolves.toBe(ErrorCode.BOOKING_NOT_STARTED);
      });

      it.each(['CANCELLED', 'COMPLETED'] as const)(
        '409 BOOKING_NOT_ACTIVE from %s',
        async (status) => {
          const { repo, service } = setup();
          repo.findOne.mockResolvedValue(record({ ...started(), status }));
          await expect(
            codeOf(
              service.setStatus(doctorPrincipal, 'b1', { status: 'ATTENDED' }),
              ConflictException,
            ),
          ).resolves.toBe(ErrorCode.BOOKING_NOT_ACTIVE);
        },
      );

      it('409 BOOKING_NOT_ACTIVE when a concurrent mark changed it first', async () => {
        const { repo, service } = setup();
        repo.findOne.mockResolvedValue(started());
        repo.setStatus.mockResolvedValueOnce(null);
        await expect(
          codeOf(
            service.setStatus(doctorPrincipal, 'b1', { status: 'ATTENDED' }),
            ConflictException,
          ),
        ).resolves.toBe(ErrorCode.BOOKING_NOT_ACTIVE);
      });
    });
  });

  describe('admin', () => {
    it("lists the clinic's day, optionally for one doctor", async () => {
      const { repo, service } = setup();
      await service.listForClinic(admin, { date: '2026-12-13', doctorId: 'd1' });
      expect(repo.clinicTimeZone).toHaveBeenCalledWith('c1');
      expect(repo.listInWindow).toHaveBeenCalledWith(
        { clinicId: 'c1', doctorId: 'd1' },
        expect.objectContaining({ startsAt: new Date('2026-12-12T22:00:00Z') }),
      );
      await service.listForClinic(admin, {});
      expect(repo.listInWindow).toHaveBeenLastCalledWith({ clinicId: 'c1' }, expect.anything());
    });

    it('404 when the clinic is gone', async () => {
      const { repo, service } = setup();
      repo.clinicTimeZone.mockResolvedValue(null);
      await expect(service.listForClinic(admin, {})).rejects.toBeInstanceOf(NotFoundException);
    });

    describe('createByAdmin', () => {
      const input = {
        doctorId: 'd1',
        startsAt: '2026-12-09T10:10:00+02:00',
        patientName: 'Mona Adel',
        patientPhone: '+20 100 123 4567',
      };

      it('books a PHONE booking with no lead time, for a lightweight patient', async () => {
        const { repo, availability, invalidate, service } = setup();
        const result = await service.createByAdmin(admin, input);
        expect(repo.findBookableDoctor).toHaveBeenCalledWith('d1', 'c1');
        expect(availability.slotStatus).toHaveBeenCalled();
        expect(repo.upsertPhonePatient).toHaveBeenCalledWith('Mona Adel', '+20 100 123 4567');
        expect(repo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            patientId: 'p9',
            source: 'PHONE',
            patientName: 'Mona Adel',
          }),
        );
        expect(repo.create).not.toHaveBeenCalledWith(
          expect.objectContaining({ idempotencyKey: expect.anything() as unknown }),
        );
        expect(invalidate).toHaveBeenCalledWith('d1');
        expect(result.booking).toHaveProperty('patient');
      });

      it('404 for a doctor of another clinic; 422 for a past time', async () => {
        const { repo, service } = setup();
        repo.findBookableDoctor.mockResolvedValueOnce(null);
        await expect(service.createByAdmin(admin, input)).rejects.toBeInstanceOf(NotFoundException);
        await expect(
          codeOf(
            service.createByAdmin(admin, { ...input, startsAt: '2026-12-09T09:30:00+02:00' }),
            UnprocessableEntityException,
          ),
        ).resolves.toBe(ErrorCode.BOOKING_TOO_SOON);
        expect(repo.upsertPhonePatient).not.toHaveBeenCalled();
      });
    });
  });

  it('formats a staff booking with the patient and offsets in clinic time', () => {
    expect(toStaffBooking(record({ status: 'CANCELLED', cancelledAt: NOW }))).toMatchObject({
      cancelledAt: '2026-12-09T10:00:00+02:00',
      patient: { fullName: 'Mona Adel' },
    });
  });

  it('shows a phone booking under the name it was made with, not the shared patient name', () => {
    const phone = record({
      source: 'PHONE',
      patientName: 'Ahmed',
      patient: { id: 'p9', fullName: 'Mona Adel', phone: '01001234567' },
    });
    expect(toStaffBooking(phone).patient).toEqual({
      id: 'p9',
      fullName: 'Ahmed',
      phone: '01001234567',
    });
  });

  /** The agent's propose tools: same rules as the real writes, and nothing is ever written. */
  describe('previews (agent dry runs)', () => {
    function expectNoWrites(repo: ReturnType<typeof setup>['repo']) {
      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.cancel).not.toHaveBeenCalled();
      expect(repo.reschedule).not.toHaveBeenCalled();
    }

    it('previewCreate re-checks the slot and returns it in clinic time without booking', async () => {
      const { repo, availability, service } = setup();
      const preview = await service.previewCreate({ doctorId: 'd1', startsAt: SUN_16 });
      expect(availability.slotStatus).toHaveBeenCalledWith(bookableDoctor, new Date(SUN_16), {});
      expect(preview).toEqual({
        doctorId: 'd1',
        startsAt: '2026-12-13T16:00:00+02:00',
        endsAt: '2026-12-13T16:30:00+02:00',
        timeZone: 'Africa/Cairo',
      });
      expectNoWrites(repo);
    });

    it('previewCreate rejects an unknown doctor and a taken slot', async () => {
      const { repo, availability, service } = setup();
      repo.findBookableDoctor.mockResolvedValueOnce(null);
      await expect(
        service.previewCreate({ doctorId: 'x', startsAt: SUN_16 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      availability.slotStatus.mockResolvedValueOnce('TAKEN');
      expect(
        await codeOf(
          service.previewCreate({ doctorId: 'd1', startsAt: SUN_16 }),
          ConflictException,
        ),
      ).toBe(ErrorCode.SLOT_TAKEN);
      expectNoWrites(repo);
    });

    it("previewCancel returns the patient's own cancellable booking", async () => {
      const { repo, service } = setup();
      const booking = await service.previewCancel(patient, 'b1');
      expect(repo.findOne).toHaveBeenCalledWith('b1', { patientId: 'p1' });
      expect(booking).toMatchObject({ id: 'b1', status: 'CONFIRMED' });
      expectNoWrites(repo);
    });

    it("previewCancel: someone else's booking is 404, a late one is TOO_LATE_TO_CANCEL", async () => {
      const { repo, service } = setup();
      repo.findOne.mockResolvedValueOnce(null);
      await expect(service.previewCancel(patient, 'b9')).rejects.toBeInstanceOf(NotFoundException);
      repo.findOne.mockResolvedValueOnce(record({ startsAt: new Date(NOW.getTime() + HOUR_MS) }));
      expect(await codeOf(service.previewCancel(patient, 'b1'), ConflictException)).toBe(
        ErrorCode.TOO_LATE_TO_CANCEL,
      );
    });

    it('previewReschedule checks the new slot (ignoring the booking itself) without moving it', async () => {
      const { repo, availability, service } = setup();
      const input = { startsAt: '2026-12-13T17:00:00+02:00' };
      const result = await service.previewReschedule(patient, 'b1', input);
      expect(availability.slotStatus).toHaveBeenCalledWith(
        bookableDoctor,
        new Date(input.startsAt),
        { excludeBookingId: 'b1' },
      );
      expect(result.booking.id).toBe('b1');
      expect(result.to).toEqual({
        doctorId: 'd1',
        startsAt: '2026-12-13T17:00:00+02:00',
        endsAt: '2026-12-13T17:30:00+02:00',
        timeZone: 'Africa/Cairo',
      });
      expectNoWrites(repo);
    });
  });
});
