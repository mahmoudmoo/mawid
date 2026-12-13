import { describe, expect, it } from 'vitest';

import {
  AdminBookingsQuerySchema,
  AdminCreateBookingSchema,
  CreateBookingSchema,
  DoctorBookingStatusSchema,
  DoctorBookingsQuerySchema,
  IdempotencyKeySchema,
  MyBookingsQuerySchema,
  RescheduleBookingSchema,
  StaffBookingSchema,
} from './bookings';

const STARTS_AT = '2026-12-13T16:00:00+02:00';

describe('CreateBookingSchema', () => {
  it('accepts a doctor and an instant with an offset', () => {
    expect(CreateBookingSchema.parse({ doctorId: 'doc_1', startsAt: STARTS_AT })).toEqual({
      doctorId: 'doc_1',
      startsAt: STARTS_AT,
    });
  });

  it('strips fields the server owns (endsAt, status, source, patientId)', () => {
    const parsed = CreateBookingSchema.parse({
      doctorId: 'doc_1',
      startsAt: STARTS_AT,
      endsAt: '2026-12-13T19:00:00+02:00',
      status: 'ATTENDED',
      source: 'PHONE',
      patientId: 'someone-else',
    });
    expect(parsed).toEqual({ doctorId: 'doc_1', startsAt: STARTS_AT });
  });

  it.each([
    [{ doctorId: '', startsAt: STARTS_AT }, 'doctorInvalid'],
    [{ doctorId: 'x'.repeat(65), startsAt: STARTS_AT }, 'doctorInvalid'],
    [{ doctorId: 'doc_1', startsAt: '2026-12-13T16:00:00' }, 'instantInvalid'],
    [{ doctorId: 'doc_1', startsAt: 'tomorrow' }, 'instantInvalid'],
  ])('rejects %j', (body, message) => {
    const result = CreateBookingSchema.safeParse(body);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe('IdempotencyKeySchema', () => {
  it('accepts a UUID', () => {
    expect(IdempotencyKeySchema.safeParse('7c9e6679-7425-40de-944b-e07fc1f90ae7').success).toBe(
      true,
    );
  });

  it.each(['', 'retry-1', '7c9e6679742540de944be07fc1f90ae7'])('rejects %j', (key) => {
    expect(IdempotencyKeySchema.safeParse(key).success).toBe(false);
  });
});

describe('RescheduleBookingSchema', () => {
  it('needs only the new start', () => {
    expect(RescheduleBookingSchema.parse({ startsAt: STARTS_AT, doctorId: 'x' })).toEqual({
      startsAt: STARTS_AT,
    });
  });
});

describe('AdminCreateBookingSchema', () => {
  it('trims the patient name and phone', () => {
    expect(
      AdminCreateBookingSchema.parse({
        doctorId: 'doc_1',
        startsAt: STARTS_AT,
        patientName: '  Mona Adel ',
        patientPhone: ' +20 100 123 4567 ',
      }),
    ).toEqual({
      doctorId: 'doc_1',
      startsAt: STARTS_AT,
      patientName: 'Mona Adel',
      patientPhone: '+20 100 123 4567',
    });
  });

  it('rejects a bad phone', () => {
    const result = AdminCreateBookingSchema.safeParse({
      doctorId: 'doc_1',
      startsAt: STARTS_AT,
      patientName: 'Mona Adel',
      patientPhone: 'call me',
    });
    expect(result.error?.issues[0]?.message).toBe('phoneInvalid');
  });
});

describe('DoctorBookingStatusSchema', () => {
  it.each(['ATTENDED', 'NO_SHOW', 'CONFIRMED'])('accepts %s', (status) => {
    expect(DoctorBookingStatusSchema.parse({ status })).toEqual({ status });
  });

  it.each(['CANCELLED', 'COMPLETED', 'attended'])('rejects %s', (status) => {
    expect(DoctorBookingStatusSchema.safeParse({ status }).error?.issues[0]?.message).toBe(
      'statusInvalid',
    );
  });
});

describe('list queries', () => {
  it('accepts upcoming and past', () => {
    expect(MyBookingsQuerySchema.parse({ status: 'past' })).toEqual({ status: 'past' });
    expect(MyBookingsQuerySchema.parse({})).toEqual({});
    expect(MyBookingsQuerySchema.safeParse({ status: 'all' }).success).toBe(false);
  });

  it('checks dates are real calendar dates', () => {
    expect(DoctorBookingsQuerySchema.parse({ date: '2026-12-13' })).toEqual({ date: '2026-12-13' });
    expect(DoctorBookingsQuerySchema.safeParse({ date: '2026-02-30' }).success).toBe(false);
    expect(AdminBookingsQuerySchema.parse({ doctorId: 'doc_1' })).toEqual({ doctorId: 'doc_1' });
  });
});

describe('StaffBookingSchema', () => {
  it('adds the patient to a booking', () => {
    const booking = {
      id: 'b1',
      code: 'MW-2001',
      status: 'CONFIRMED',
      source: 'PHONE',
      startsAt: STARTS_AT,
      endsAt: '2026-12-13T16:30:00+02:00',
      timeZone: 'Africa/Cairo',
      doctor: {
        id: 'doc_1',
        nameEn: 'Dr. Sara',
        nameAr: 'د. سارة',
        specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
        feeEgp: 400,
      },
      cancelledAt: null,
      rescheduledFromId: null,
      rescheduledTo: null,
      needsReschedule: false,
      patient: { id: 'p1', fullName: 'Mona Adel', phone: '+201001234567' },
    };
    expect(StaffBookingSchema.parse(booking)).toEqual(booking);
  });
});
