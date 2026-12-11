import { randomUUID } from 'node:crypto';

import {
  AdminBookingsController,
  BookingsController,
  DoctorBookingsController,
} from './bookings.controller';
import { AdminBookingsQueryDto } from './dto/admin-bookings-query.dto';
import { AdminCreateBookingDto } from './dto/admin-create-booking.dto';
import { CreateBookingDto } from './dto/create-booking.dto';
import { DoctorBookingStatusDto } from './dto/doctor-booking-status.dto';
import { DoctorBookingsQueryDto } from './dto/doctor-bookings-query.dto';
import { MyBookingsQueryDto } from './dto/my-bookings-query.dto';
import { RescheduleBookingDto } from './dto/reschedule-booking.dto';

import type { BookingsService } from './bookings.service';

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };
/** A fresh idempotency key per run (no key-like literals in the repo). */
const KEY = randomUUID();
const STARTS_AT = '2026-12-13T16:00:00+02:00';

function setup() {
  const service = {
    create: jest.fn().mockResolvedValue('created'),
    listMine: jest.fn().mockResolvedValue('mine'),
    cancel: jest.fn().mockResolvedValue('cancelled'),
    reschedule: jest.fn().mockResolvedValue('moved'),
    listForDoctor: jest.fn().mockResolvedValue('doctor-day'),
    setStatus: jest.fn().mockResolvedValue('marked'),
    listForClinic: jest.fn().mockResolvedValue('clinic-day'),
    createByAdmin: jest.fn().mockResolvedValue('phone'),
  };
  const s = service as unknown as BookingsService;
  return {
    service,
    bookings: new BookingsController(s),
    doctor: new DoctorBookingsController(s),
    admin: new AdminBookingsController(s),
  };
}

describe('bookings controllers', () => {
  it('patient routes pass the principal, key and validated body through', async () => {
    const { service, bookings } = setup();
    const body = Object.assign(new CreateBookingDto(), { doctorId: 'd1', startsAt: STARTS_AT });
    await expect(bookings.create(patient, KEY, body)).resolves.toBe('created');
    expect(service.create).toHaveBeenCalledWith(patient, KEY, body);
    const query = Object.assign(new MyBookingsQueryDto(), { status: 'past' as const });
    await expect(bookings.mine(patient, query)).resolves.toBe('mine');
    expect(service.listMine).toHaveBeenCalledWith(patient, query);
    await expect(bookings.cancel(patient, 'b1')).resolves.toBe('cancelled');
    expect(service.cancel).toHaveBeenCalledWith(patient, 'b1');
    const move = Object.assign(new RescheduleBookingDto(), { startsAt: STARTS_AT });
    await expect(bookings.reschedule(patient, 'b1', move)).resolves.toBe('moved');
    expect(service.reschedule).toHaveBeenCalledWith(patient, 'b1', move);
  });

  it('doctor routes', async () => {
    const { service, doctor } = setup();
    const principal = { userId: 'du1', role: 'DOCTOR' as const, clinicId: 'c1' };
    const query = Object.assign(new DoctorBookingsQueryDto(), { date: '2026-12-13' });
    await expect(doctor.list(principal, query)).resolves.toBe('doctor-day');
    expect(service.listForDoctor).toHaveBeenCalledWith(principal, query);
    const mark = Object.assign(new DoctorBookingStatusDto(), { status: 'NO_SHOW' as const });
    await expect(doctor.setStatus(principal, 'b1', mark)).resolves.toBe('marked');
    expect(service.setStatus).toHaveBeenCalledWith(principal, 'b1', mark);
  });

  it('admin routes', async () => {
    const { service, admin } = setup();
    const principal = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };
    const query = Object.assign(new AdminBookingsQueryDto(), { doctorId: 'd1' });
    await expect(admin.list(principal, query)).resolves.toBe('clinic-day');
    expect(service.listForClinic).toHaveBeenCalledWith(principal, query);
    const body = Object.assign(new AdminCreateBookingDto(), {
      doctorId: 'd1',
      startsAt: STARTS_AT,
      patientName: 'Mona Adel',
      patientPhone: '01001234567',
    });
    await expect(admin.create(principal, body)).resolves.toBe('phone');
    expect(service.createByAdmin).toHaveBeenCalledWith(principal, body);
  });
});
