import { ConflictException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { mapPrismaError } from '../../src/database/prisma-errors';
import { useTestDatabase } from '../db';
import {
  createBooking,
  createClinic,
  createDoctor,
  createTimeOff,
  createUser,
  createWorkingHours,
} from '../factories';

import type { Doctor, User } from '../../src/generated/prisma/client';

const at = (iso: string): Date => new Date(iso);

async function expectDomainError(promise: Promise<unknown>, code: string): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  const mapped = mapPrismaError(error);
  expect(mapped).toBeInstanceOf(ConflictException);
  expect((mapped as ConflictException).getResponse()).toMatchObject({ code });
}

describe('database constraints (integration)', () => {
  const db = useTestDatabase();
  let doctor: Doctor;
  let patient: User;

  beforeEach(async () => {
    const clinic = await createClinic(db.prisma);
    doctor = await createDoctor(db.prisma, clinic.id);
    patient = await createUser(db.prisma);
  });

  describe('booking_no_overlap', () => {
    const slot = { startsAt: at('2030-03-02T14:00:00Z'), endsAt: at('2030-03-02T14:30:00Z') };

    it('rejects a second overlapping CONFIRMED booking for the same doctor (→ SLOT_TAKEN)', async () => {
      const other = await createUser(db.prisma);
      await createBooking(db.prisma, doctor, patient.id, slot);

      const overlapping = createBooking(db.prisma, doctor, other.id, {
        startsAt: at('2030-03-02T14:15:00Z'),
        endsAt: at('2030-03-02T14:45:00Z'),
      });

      await expectDomainError(overlapping, ErrorCode.SLOT_TAKEN);
      await expect(db.prisma.booking.count()).resolves.toBe(1);
    });

    it('lets exactly one of two concurrent inserts for the same slot win', async () => {
      const other = await createUser(db.prisma);

      const results = await Promise.allSettled([
        createBooking(db.prisma, doctor, patient.id, slot),
        createBooking(db.prisma, doctor, other.id, slot),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find((result) => result.status === 'rejected');
      const mapped = mapPrismaError(rejected?.reason) as ConflictException;
      expect(mapped.getResponse()).toMatchObject({ code: ErrorCode.SLOT_TAKEN });
    });

    it('does not let a CANCELLED booking block the slot', async () => {
      await createBooking(db.prisma, doctor, patient.id, {
        ...slot,
        status: 'CANCELLED',
        cancelledAt: at('2030-03-01T10:00:00Z'),
      });

      await expect(createBooking(db.prisma, doctor, patient.id, slot)).resolves.toMatchObject({
        status: 'CONFIRMED',
      });
    });

    it.each(['ATTENDED', 'NO_SHOW', 'COMPLETED'] as const)(
      'does not let a %s booking block the slot',
      async (status) => {
        await createBooking(db.prisma, doctor, patient.id, { ...slot, status });

        await expect(createBooking(db.prisma, doctor, patient.id, slot)).resolves.toBeDefined();
      },
    );

    it('allows back-to-back bookings ([) bounds)', async () => {
      await createBooking(db.prisma, doctor, patient.id, slot);

      await expect(
        createBooking(db.prisma, doctor, patient.id, {
          startsAt: slot.endsAt,
          endsAt: at('2030-03-02T15:00:00Z'),
        }),
      ).resolves.toBeDefined();
    });

    it('allows the same time with a different doctor', async () => {
      const otherDoctor = await createDoctor(db.prisma, doctor.clinicId);
      await createBooking(db.prisma, doctor, patient.id, slot);

      await expect(createBooking(db.prisma, otherDoctor, patient.id, slot)).resolves.toBeDefined();
    });

    it('blocks re-confirming a cancelled booking over a newer one', async () => {
      const cancelled = await createBooking(db.prisma, doctor, patient.id, {
        ...slot,
        status: 'CANCELLED',
        cancelledAt: at('2030-03-01T10:00:00Z'),
      });
      await createBooking(db.prisma, doctor, patient.id, slot);

      await expectDomainError(
        db.prisma.booking.update({
          where: { id: cancelled.id },
          data: { status: 'CONFIRMED', cancelledAt: null },
        }),
        ErrorCode.SLOT_TAKEN,
      );
    });
  });

  describe('booking columns', () => {
    it('numbers bookings MW-2001, MW-2002, … from a sequence', async () => {
      const first = await createBooking(db.prisma, doctor, patient.id);
      const second = await createBooking(db.prisma, doctor, patient.id);

      expect(first.code).toMatch(/^MW-\d{4,}$/);
      expect(Number(second.code.slice(3))).toBeGreaterThan(Number(first.code.slice(3)));
    });

    it('rejects a reused idempotency key for the same patient (→ CONFLICT)', async () => {
      await createBooking(db.prisma, doctor, patient.id, { idempotencyKey: 'key-1' });

      await expectDomainError(
        createBooking(db.prisma, doctor, patient.id, { idempotencyKey: 'key-1' }),
        ErrorCode.CONFLICT,
      );
    });

    it('allows the same idempotency key for different patients, and many null keys', async () => {
      const other = await createUser(db.prisma);
      await createBooking(db.prisma, doctor, patient.id, { idempotencyKey: 'key-1' });
      await createBooking(db.prisma, doctor, patient.id, { idempotencyKey: null });

      await expect(
        createBooking(db.prisma, doctor, other.id, { idempotencyKey: 'key-1' }),
      ).resolves.toBeDefined();
      await expect(
        createBooking(db.prisma, doctor, patient.id, { idempotencyKey: null }),
      ).resolves.toBeDefined();
    });

    it("rejects a booking whose clinic is not the doctor's clinic", async () => {
      const otherClinic = await createClinic(db.prisma);

      await expect(
        createBooking(db.prisma, doctor, patient.id, { clinicId: otherClinic.id }),
      ).rejects.toThrow(/Booking_doctorId_clinicId_fkey/);
    });
  });

  describe('check constraints', () => {
    it('rejects a booking that ends before it starts', async () => {
      await expect(
        createBooking(db.prisma, doctor, patient.id, {
          startsAt: at('2030-03-02T14:30:00Z'),
          endsAt: at('2030-03-02T14:30:00Z'),
        }),
      ).rejects.toThrow(/Booking_time_range_check/);
    });

    it('rejects a cancelled booking without cancelledAt, and cancelledAt on a live one', async () => {
      await expect(
        createBooking(db.prisma, doctor, patient.id, { status: 'CANCELLED' }),
      ).rejects.toThrow(/Booking_cancelledAt_check/);
      await expect(
        createBooking(db.prisma, doctor, patient.id, { cancelledAt: new Date() }),
      ).rejects.toThrow(/Booking_cancelledAt_check/);
    });

    it('rejects time off that ends before it starts', async () => {
      await expect(
        createTimeOff(db.prisma, doctor.id, {
          startsAt: at('2030-01-02T00:00:00Z'),
          endsAt: at('2030-01-01T00:00:00Z'),
        }),
      ).rejects.toThrow(/TimeOff_time_range_check/);
    });

    it.each([
      ['start after end', { startMinute: 20 * 60, endMinute: 16 * 60 }],
      ['an empty interval', { startMinute: 16 * 60, endMinute: 16 * 60 }],
      ['a negative start', { startMinute: -30, endMinute: 60 }],
      ['an end past midnight', { startMinute: 22 * 60, endMinute: 1441 }],
    ])('rejects working hours with %s', async (_label, minutes) => {
      await expect(createWorkingHours(db.prisma, doctor.id, minutes)).rejects.toThrow(
        /WorkingHours_minute_range_check/,
      );
    });

    it('rejects a weekday outside 0–6', async () => {
      await expect(createWorkingHours(db.prisma, doctor.id, { weekday: 7 })).rejects.toThrow(
        /WorkingHours_weekday_check/,
      );
    });

    it('rejects two working-hour rows starting at the same minute (→ CONFLICT)', async () => {
      await createWorkingHours(db.prisma, doctor.id);

      await expectDomainError(createWorkingHours(db.prisma, doctor.id), ErrorCode.CONFLICT);
    });

    it.each([
      ['a zero fee', { feeEgp: 0 }, /Doctor_feeEgp_check/],
      ['a negative fee', { feeEgp: -100 }, /Doctor_feeEgp_check/],
      ['a zero visit length', { visitMinutes: 0 }, /Doctor_visitMinutes_check/],
      ['a rating above 5', { ratingAvg: 5.5 }, /Doctor_rating_check/],
    ])('rejects a doctor with %s', async (_label, overrides, constraint) => {
      await expect(createDoctor(db.prisma, doctor.clinicId, overrides)).rejects.toThrow(constraint);
    });

    it('rejects an email that is not lower-cased', async () => {
      await expect(createUser(db.prisma, { email: 'Youssef@Test.example' })).rejects.toThrow(
        /User_email_lowercase_check/,
      );
    });

    it('rejects a patient tied to a clinic and staff without one', async () => {
      await expect(createUser(db.prisma, { clinicId: doctor.clinicId })).rejects.toThrow(
        /User_clinic_role_check/,
      );
      await expect(createUser(db.prisma, { role: 'CLINIC_ADMIN' })).rejects.toThrow(
        /User_clinic_role_check/,
      );
    });

    it('rejects a duplicate email (→ CONFLICT)', async () => {
      await expectDomainError(createUser(db.prisma, { email: patient.email }), ErrorCode.CONFLICT);
    });
  });
});
