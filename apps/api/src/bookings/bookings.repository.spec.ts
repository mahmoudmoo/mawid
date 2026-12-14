import { ConflictException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { Prisma } from '../generated/prisma/client';
import { BOOKING_LOCK_NAMESPACE, BookingsRepository } from './bookings.repository';

import type { PrismaService } from '../database/prisma.service';

/** The error the `pg` adapter raises when `booking_no_overlap` rejects a row. */
const exclusionViolation = () =>
  new Prisma.PrismaClientKnownRequestError('db error', {
    code: 'P2039',
    clientVersion: 'test',
    meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
  });

const NOW = new Date('2026-12-09T08:00:00Z');
const newBooking = {
  clinicId: 'c1',
  doctorId: 'd1',
  patientId: 'p1',
  startsAt: new Date('2026-12-13T14:00:00Z'),
  endsAt: new Date('2026-12-13T14:30:00Z'),
  source: 'APP' as const,
};

function setup() {
  const booking = {
    findFirst: jest.fn().mockResolvedValue({ id: 'b1' }),
    findUnique: jest.fn().mockResolvedValue({ id: 'b1' }),
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({ id: 'b2' }),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const doctor = {
    findFirst: jest.fn().mockResolvedValue({
      id: 'd1',
      clinicId: 'c1',
      visitMinutes: 30,
      clinic: { timeZone: 'Africa/Cairo' },
    }),
    findUnique: jest.fn().mockResolvedValue({ id: 'd1', clinic: { timeZone: 'Africa/Cairo' } }),
  };
  const clinic = { findUnique: jest.fn().mockResolvedValue({ timeZone: 'Africa/Cairo' }) };
  const user = { upsert: jest.fn().mockResolvedValue({ id: 'u9' }) };
  // Records the order of writes, so tests can check the slot lock comes first.
  const calls: string[] = [];
  const $executeRaw = jest.fn<Promise<number>, unknown[]>(() => {
    calls.push('lock');
    return Promise.resolve(1);
  });
  booking.create.mockImplementation(() => {
    calls.push('create');
    return Promise.resolve({ id: 'b2' });
  });
  const notification = { create: jest.fn().mockResolvedValue({}) };
  const tx = { booking, notification, $executeRaw };
  const prisma = {
    booking,
    doctor,
    clinic,
    user,
    $executeRaw,
    $transaction: jest.fn((arg: ((t: typeof tx) => unknown) | Promise<unknown>[]) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(tx),
    ),
  };
  return {
    booking,
    notification,
    doctor,
    clinic,
    user,
    prisma,
    calls,
    $executeRaw,
    repo: new BookingsRepository(prisma as unknown as PrismaService),
  };
}

/** The per-doctor advisory lock was taken for `doctorId` (values of the tagged template). */
function expectDoctorLock($executeRaw: jest.Mock, doctorId: string): void {
  const [strings, ...values] = $executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
  expect(strings.join('?')).toContain('pg_advisory_xact_lock');
  expect(values).toEqual([BOOKING_LOCK_NAMESPACE, doctorId]);
}

function expectSlotTaken(error: unknown): void {
  expect(error).toBeInstanceOf(ConflictException);
  expect((error as ConflictException).getResponse()).toMatchObject({ code: ErrorCode.SLOT_TAKEN });
}

describe('BookingsRepository', () => {
  it('finds a bookable doctor, optionally inside one clinic', async () => {
    const { doctor, repo } = setup();
    await expect(repo.findBookableDoctor('d1')).resolves.toEqual({
      id: 'd1',
      clinicId: 'c1',
      visitMinutes: 30,
      timeZone: 'Africa/Cairo',
    });
    expect(doctor.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'd1', acceptingBookings: true } }),
    );
    await repo.findBookableDoctor('d1', 'c1');
    expect(doctor.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'd1', acceptingBookings: true, clinicId: 'c1' } }),
    );
    doctor.findFirst.mockResolvedValueOnce(null);
    await expect(repo.findBookableDoctor('nope')).resolves.toBeNull();
  });

  it("finds the doctor profile of a login, and a clinic's time zone", async () => {
    const { doctor, clinic, repo } = setup();
    await expect(repo.findDoctorByUser('u1')).resolves.toEqual({
      id: 'd1',
      timeZone: 'Africa/Cairo',
    });
    doctor.findUnique.mockResolvedValueOnce(null);
    await expect(repo.findDoctorByUser('u2')).resolves.toBeNull();
    await expect(repo.clinicTimeZone('c1')).resolves.toBe('Africa/Cairo');
    clinic.findUnique.mockResolvedValueOnce(null);
    await expect(repo.clinicTimeZone('gone')).resolves.toBeNull();
  });

  it('always applies the scope when reading one booking', async () => {
    const { booking, repo } = setup();
    await repo.findOne('b1', { patientId: 'p1' });
    expect(booking.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'b1', patientId: 'p1' } }),
    );
  });

  it('looks up and releases idempotency keys per patient', async () => {
    const { booking, repo } = setup();
    await repo.findByIdempotencyKey('p1', 'k1');
    expect(booking.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { patientId_idempotencyKey: { patientId: 'p1', idempotencyKey: 'k1' } },
      }),
    );
    await repo.releaseIdempotencyKey('b1');
    expect(booking.update).toHaveBeenCalledWith({
      where: { id: 'b1' },
      data: { idempotencyKey: null },
    });
  });

  it('creates CONFIRMED bookings and maps 23P01 to SLOT_TAKEN', async () => {
    const { booking, repo } = setup();
    await expect(repo.create(newBooking)).resolves.toEqual({ id: 'b2' });
    expect(booking.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { ...newBooking, status: 'CONFIRMED' } }),
    );
    booking.create.mockRejectedValueOnce(exclusionViolation());
    expectSlotTaken(await repo.create(newBooking).catch((e: unknown) => e));
  });

  it("inserts under the doctor's slot lock, in the same transaction", async () => {
    const { prisma, calls, $executeRaw, repo } = setup();
    await repo.create(newBooking);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction.mock.calls[0]?.[0]).toHaveLength(2);
    expect(calls).toEqual(['lock', 'create']);
    expectDoctorLock($executeRaw, 'd1');
  });

  it('lists upcoming and past bookings of a patient', async () => {
    const { booking, repo } = setup();
    await repo.listForPatient('p1', 'upcoming', NOW);
    expect(booking.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { patientId: 'p1', status: 'CONFIRMED', endsAt: { gt: NOW } },
        orderBy: { startsAt: 'asc' },
      }),
    );
    await repo.listForPatient('p1', 'past', NOW);
    expect(booking.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { patientId: 'p1', NOT: { status: 'CONFIRMED', endsAt: { gt: NOW } } },
        orderBy: { startsAt: 'desc' },
        take: 100,
      }),
    );
  });

  it('lists a window without cancelled bookings', async () => {
    const { booking, repo } = setup();
    const window = { startsAt: NOW, endsAt: new Date(NOW.getTime() + 1) };
    await repo.listInWindow({ clinicId: 'c1', doctorId: 'd1' }, window);
    expect(booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          clinicId: 'c1',
          doctorId: 'd1',
          status: { not: 'CANCELLED' },
          startsAt: { gte: window.startsAt, lt: window.endsAt },
        },
      }),
    );
  });

  it('cancels only a booking that is still CONFIRMED', async () => {
    const { booking, repo } = setup();
    await expect(repo.cancel('b1', NOW)).resolves.toEqual({ id: 'b1' });
    expect(booking.updateMany).toHaveBeenCalledWith({
      where: { id: 'b1', status: 'CONFIRMED' },
      data: { status: 'CANCELLED', cancelledAt: NOW, needsReschedule: false },
    });
    booking.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(repo.cancel('b1', NOW)).resolves.toBeNull();
  });

  it('writes the clinic-cancel notification with the cancel, only if it did the cancelling', async () => {
    const { booking, notification, repo } = setup();
    const draft = {
      userId: 'p1',
      type: 'BOOKING_CANCELLED_BY_CLINIC' as const,
      payload: {} as never,
    };
    await repo.cancel('b1', NOW, draft);
    expect(notification.create).toHaveBeenCalledWith({ data: draft });

    notification.create.mockClear();
    booking.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(repo.cancel('b1', NOW, draft)).resolves.toBeNull();
    expect(notification.create).not.toHaveBeenCalled();
  });

  it('does not write a notification for a patient cancel', async () => {
    const { notification, repo } = setup();
    await repo.cancel('b1', NOW);
    expect(notification.create).not.toHaveBeenCalled();
  });

  describe('reschedule', () => {
    it('cancels the old booking and inserts the linked new one in one transaction', async () => {
      const { booking, prisma, repo } = setup();
      await expect(repo.reschedule('b1', newBooking, NOW)).resolves.toEqual({ id: 'b2' });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(booking.updateMany).toHaveBeenCalledWith({
        where: { id: 'b1', status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: NOW, needsReschedule: false },
      });
      expect(booking.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { ...newBooking, status: 'CONFIRMED', rescheduledFromId: 'b1' },
        }),
      );
    });

    it("holds the doctor's slot lock before writing", async () => {
      const { calls, $executeRaw, repo } = setup();
      await repo.reschedule('b1', newBooking, NOW);
      expect(calls).toEqual(['lock', 'create']);
      expectDoctorLock($executeRaw, 'd1');
    });

    it('does not insert when the old booking is no longer CONFIRMED', async () => {
      const { booking, repo } = setup();
      booking.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(repo.reschedule('b1', newBooking, NOW)).resolves.toBeNull();
      expect(booking.create).not.toHaveBeenCalled();
    });

    it('propagates a constraint failure as SLOT_TAKEN (the transaction rolls back)', async () => {
      const { booking, repo } = setup();
      booking.create.mockRejectedValueOnce(exclusionViolation());
      expectSlotTaken(await repo.reschedule('b1', newBooking, NOW).catch((e: unknown) => e));
    });
  });

  it('sets a status only from the expected one, mapping constraint failures', async () => {
    const { booking, repo } = setup();
    await expect(repo.setStatus('b1', 'CONFIRMED', 'ATTENDED')).resolves.toEqual({ id: 'b1' });
    expect(booking.updateMany).toHaveBeenCalledWith({
      where: { id: 'b1', status: 'CONFIRMED' },
      data: { status: 'ATTENDED' },
    });
    booking.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(repo.setStatus('b1', 'NO_SHOW', 'CONFIRMED')).resolves.toBeNull();
    booking.updateMany.mockRejectedValueOnce(exclusionViolation());
    expectSlotTaken(await repo.setStatus('b1', 'NO_SHOW', 'CONFIRMED').catch((e: unknown) => e));
  });

  it('keys phone patients by a synthetic .invalid email, never by a real account phone', async () => {
    const { user, repo } = setup();
    await expect(repo.upsertPhonePatient('Mona Adel', '+20 100-123-4567')).resolves.toEqual({
      id: 'u9',
    });
    expect(user.upsert).toHaveBeenCalledWith({
      where: { email: 'phone-201001234567@phone.mawid.invalid' },
      create: {
        email: 'phone-201001234567@phone.mawid.invalid',
        fullName: 'Mona Adel',
        phone: '+201001234567',
        role: 'PATIENT',
      },
      update: {},
      select: { id: true },
    });
    await repo.upsertPhonePatient('Ali', '0100 123 4567');
    expect(user.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ phone: '01001234567' }) as unknown,
      }),
    );
  });
});
