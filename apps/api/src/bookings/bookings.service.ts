import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import {
  type AdminBookingsQuery,
  type AdminCreateBookingInput,
  type Booking,
  BOOKING_LEAD_MINUTES,
  type BookingList,
  type BookingResponse,
  CANCEL_WINDOW_HOURS,
  type CreateBookingInput,
  type DoctorBookingStatusInput,
  type DoctorBookingsQuery,
  ErrorCode,
  IDEMPOTENCY_KEY_TTL_HOURS,
  type MyBookingsQuery,
  type RescheduleBookingInput,
  type StaffBooking,
  type StaffBookingList,
  type StaffBookingResponse,
} from '@mawid/shared';

import { requireClinicId } from '../auth/clinic-scope';
import { AvailabilityCache } from '../availability/availability.cache';
import { AvailabilityService } from '../availability/availability.service';
import { Clock } from '../common/time/clock';
import {
  addDays,
  type LocalDate,
  toIsoWithOffset,
  toZonedParts,
  zonedTimeToUtc,
} from '../common/time/zoned-time';
import { cancelledByClinicNotification } from '../notifications/notification-content';
import {
  type BookingDoctor,
  type BookingRecord,
  type BookingScope,
  BookingsRepository,
  type TimeWindow,
} from './bookings.repository';

import type { AuthPrincipal } from '../auth/principal';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function notFound(what = 'Booking'): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: `${what} not found` });
}

function conflict(code: ErrorCode, message: string): ConflictException {
  return new ConflictException({ code, message });
}

const notActive = () => conflict(ErrorCode.BOOKING_NOT_ACTIVE, 'This booking is no longer active.');

export function toBooking(record: BookingRecord): Booking {
  const timeZone = record.clinic.timeZone;
  return {
    id: record.id,
    code: record.code,
    status: record.status,
    source: record.source,
    startsAt: toIsoWithOffset(record.startsAt, timeZone),
    endsAt: toIsoWithOffset(record.endsAt, timeZone),
    timeZone,
    doctor: record.doctor,
    cancelledAt: record.cancelledAt ? toIsoWithOffset(record.cancelledAt, timeZone) : null,
    rescheduledFromId: record.rescheduledFromId,
    rescheduledTo: record.rescheduledTo
      ? {
          id: record.rescheduledTo.id,
          startsAt: toIsoWithOffset(record.rescheduledTo.startsAt, timeZone),
        }
      : null,
    needsReschedule: record.needsReschedule,
  };
}

export function toStaffBooking(record: BookingRecord): StaffBooking {
  // A phone booking keeps the name it was made with; the shared phone patient may have been
  // booked under other names since (MAW-31).
  return {
    ...toBooking(record),
    patient: { ...record.patient, fullName: record.patientName ?? record.patient.fullName },
  };
}

/** The slot a booking would take, in the clinic's offset; what the agent's confirm card shows. */
export interface BookingPreview {
  doctorId: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
}

function previewOf(doctor: BookingDoctor, startsAt: Date): BookingPreview {
  const endsAt = new Date(startsAt.getTime() + doctor.visitMinutes * MINUTE_MS);
  return {
    doctorId: doctor.id,
    startsAt: toIsoWithOffset(startsAt, doctor.timeZone),
    endsAt: toIsoWithOffset(endsAt, doctor.timeZone),
    timeZone: doctor.timeZone,
  };
}

/** `2026-12-13` → local date (the query schema has already checked it is a real date). */
function parseLocalDate(value: string): LocalDate {
  const [year, month, day] = value.split('-').map(Number);
  return { year: year ?? 0, month: month ?? 0, day: day ?? 0 };
}

/** The real-time span of one clinic-local day (23 or 25 hours on DST days). */
function dayWindow(date: string | undefined, timeZone: string, now: Date): TimeWindow {
  const local = date ? parseLocalDate(date) : toZonedParts(now, timeZone);
  const day = { year: local.year, month: local.month, day: local.day };
  return {
    startsAt: zonedTimeToUtc(day, 0, timeZone),
    endsAt: zonedTimeToUtc(addDays(day, 1), 0, timeZone),
  };
}

/**
 * Creating, cancelling and moving bookings, and recording attendance.
 *
 * Integrity is layered (ADR 0006):
 * 1. **Re-check** — the requested time must be a real, free slot right now, read from the
 *    database through the availability engine (never the cache). This gives precise errors
 *    (`OUTSIDE_WORKING_HOURS`, `BOOKING_TOO_SOON`) and catches most conflicts early.
 * 2. **Exclusion constraint** — two requests can both pass the re-check at the same instant; the
 *    `booking_no_overlap` constraint lets only one insert commit, and the loser gets 409
 *    `SLOT_TAKEN`. This is what makes double-booking impossible, not the re-check.
 * 3. **Idempotency key** — a retried request (flaky network, double tap) returns the booking it
 *    already created instead of creating a second one.
 *
 * Scoping comes from the token only: patients reach their own bookings, admins their clinic's,
 * doctors their own profile's. Anything else is 404, so booking ids cannot be probed.
 */
@Injectable()
export class BookingsService {
  constructor(
    private readonly repo: BookingsRepository,
    private readonly availability: AvailabilityService,
    private readonly cache: AvailabilityCache,
    private readonly clock: Clock,
  ) {}

  /**
   * Books a slot for the signed-in patient. Replaying the same `Idempotency-Key` with the same
   * body returns the original booking; with a different body it is 409 `IDEMPOTENCY_MISMATCH`.
   *
   * @throws NotFoundException unknown or non-bookable doctor.
   * @throws UnprocessableEntityException `BOOKING_TOO_SOON` / `OUTSIDE_WORKING_HOURS`.
   * @throws ConflictException `SLOT_TAKEN` / `IDEMPOTENCY_MISMATCH`.
   */
  async create(
    principal: AuthPrincipal,
    idempotencyKey: string,
    input: CreateBookingInput,
    source: 'APP' | 'AGENT' = 'APP',
  ): Promise<BookingResponse> {
    const replayed = await this.replay(principal.userId, idempotencyKey, input);
    if (replayed) return { booking: toBooking(replayed) };

    const doctor = await this.repo.findBookableDoctor(input.doctorId);
    if (!doctor) throw notFound('Doctor');
    const startsAt = new Date(input.startsAt);
    let record: BookingRecord;
    try {
      await this.assertBookable(doctor, startsAt, BOOKING_LEAD_MINUTES);
      record = await this.repo.create({
        clinicId: doctor.clinicId,
        doctorId: doctor.id,
        patientId: principal.userId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + doctor.visitMinutes * MINUTE_MS),
        source,
        idempotencyKey,
      });
    } catch (error) {
      // A concurrent copy of this very request (same key) may have booked the slot first — seen
      // either by the re-check (TAKEN) or by the insert (unique/exclusion violation). The client
      // must get that booking back as a replay, not a 409 for its own slot.
      if (!(error instanceof ConflictException)) throw error;
      const winner = await this.replay(principal.userId, idempotencyKey, input);
      if (winner) return { booking: toBooking(winner) };
      throw error;
    }
    this.cache.invalidateDoctor(doctor.id);
    return { booking: toBooking(record) };
  }

  /** The patient's own bookings: upcoming (default) or past. */
  async listMine(principal: AuthPrincipal, query: MyBookingsQuery): Promise<BookingList> {
    const records = await this.repo.listForPatient(
      principal.userId,
      query.status ?? 'upcoming',
      this.clock.now(),
    );
    return { bookings: records.map(toBooking) };
  }

  /**
   * Cancels a CONFIRMED booking. A patient may cancel their own until 2 hours before the start;
   * a clinic admin may cancel any of the clinic's bookings at any time, and the patient is then
   * told in the app (`BOOKING_CANCELLED_BY_CLINIC`; none for phone bookings, whose patient record
   * cannot sign in). Cancelling clears `needsReschedule`.
   *
   * @throws NotFoundException not the caller's (or the clinic's) booking.
   * @throws ConflictException `BOOKING_NOT_ACTIVE` / `TOO_LATE_TO_CANCEL`.
   */
  async cancel(principal: AuthPrincipal, id: string): Promise<BookingResponse> {
    const record = await this.findCancellable(principal, id);
    const byClinic = principal.role === 'CLINIC_ADMIN' && record.source !== 'PHONE';
    const now = this.clock.now();
    const cancelled = byClinic
      ? await this.repo.cancel(
          record.id,
          now,
          cancelledByClinicNotification(record, record.clinic.timeZone),
        )
      : await this.repo.cancel(record.id, now);
    if (!cancelled) throw notActive();
    this.cache.invalidateDoctor(record.doctorId);
    return { booking: toBooking(cancelled) };
  }

  /**
   * Dry run of {@link create} for the AI agent's `propose_booking` tool: the same lead-time and
   * slot re-check, but nothing is written. The agent only ever proposes; the booking is created
   * later by {@link create} when the patient confirms (Standards §10), which checks everything
   * again — this answer can be stale by then.
   *
   * @throws NotFoundException unknown or non-bookable doctor.
   * @throws UnprocessableEntityException `BOOKING_TOO_SOON` / `OUTSIDE_WORKING_HOURS`.
   * @throws ConflictException `SLOT_TAKEN`.
   */
  async previewCreate(input: CreateBookingInput): Promise<BookingPreview> {
    const doctor = await this.repo.findBookableDoctor(input.doctorId);
    if (!doctor) throw notFound('Doctor');
    const startsAt = new Date(input.startsAt);
    await this.assertBookable(doctor, startsAt, BOOKING_LEAD_MINUTES);
    return previewOf(doctor, startsAt);
  }

  /**
   * Dry run of {@link cancel} for the agent's `propose_cancel` tool: the booking must be the
   * caller's own, still CONFIRMED and outside the cancellation window. Nothing is written.
   *
   * @throws NotFoundException not the caller's booking.
   * @throws ConflictException `BOOKING_NOT_ACTIVE` / `TOO_LATE_TO_CANCEL`.
   */
  async previewCancel(principal: AuthPrincipal, id: string): Promise<Booking> {
    return toBooking(await this.findCancellable(principal, id));
  }

  /**
   * Dry run of {@link reschedule} for the agent's `propose_reschedule` tool. Nothing is written.
   *
   * @throws NotFoundException not the patient's booking, or the doctor stopped taking bookings.
   * @throws ConflictException `BOOKING_NOT_ACTIVE` / `TOO_LATE_TO_CANCEL` / `SLOT_TAKEN`.
   * @throws UnprocessableEntityException `BOOKING_TOO_SOON` / `OUTSIDE_WORKING_HOURS`.
   */
  async previewReschedule(
    principal: AuthPrincipal,
    id: string,
    input: RescheduleBookingInput,
  ): Promise<{ booking: Booking; to: BookingPreview }> {
    const { record, doctor, startsAt } = await this.checkReschedule(principal, id, input);
    return { booking: toBooking(record), to: previewOf(doctor, startsAt) };
  }

  /**
   * Moves the patient's booking to another slot of the same doctor, atomically: either the new
   * booking exists and the old one is CANCELLED, or nothing changed.
   *
   * @throws NotFoundException not the patient's booking, or the doctor stopped taking bookings.
   * @throws ConflictException `BOOKING_NOT_ACTIVE` / `TOO_LATE_TO_CANCEL` / `SLOT_TAKEN`.
   * @throws UnprocessableEntityException `BOOKING_TOO_SOON` / `OUTSIDE_WORKING_HOURS`.
   */
  async reschedule(
    principal: AuthPrincipal,
    id: string,
    input: RescheduleBookingInput,
    source: 'APP' | 'AGENT' = 'APP',
  ): Promise<BookingResponse> {
    const { record, doctor, startsAt } = await this.checkReschedule(principal, id, input);
    const now = this.clock.now();
    const moved = await this.repo.reschedule(
      record.id,
      {
        clinicId: doctor.clinicId,
        doctorId: doctor.id,
        patientId: principal.userId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + doctor.visitMinutes * MINUTE_MS),
        source,
      },
      now,
    );
    if (!moved) throw notActive();
    this.cache.invalidateDoctor(doctor.id);
    return { booking: toBooking(moved) };
  }

  /** The signed-in doctor's bookings for one clinic-local day (today by default). */
  async listForDoctor(
    principal: AuthPrincipal,
    query: DoctorBookingsQuery,
  ): Promise<StaffBookingList> {
    const doctor = await this.repo.findDoctorByUser(principal.userId);
    if (!doctor) throw notFound('Doctor profile');
    const window = dayWindow(query.date, doctor.timeZone, this.clock.now());
    const records = await this.repo.listInWindow({ doctorId: doctor.id }, window);
    return { bookings: records.map(toStaffBooking) };
  }

  /**
   * Records attendance on one of the doctor's own bookings: ATTENDED, NO_SHOW, or back to
   * CONFIRMED (undo). Only for visits that have started — a future visit cannot be "attended".
   *
   * @throws NotFoundException not this doctor's booking.
   * @throws ConflictException `BOOKING_NOT_STARTED` / `BOOKING_NOT_ACTIVE`.
   */
  async setStatus(
    principal: AuthPrincipal,
    id: string,
    input: DoctorBookingStatusInput,
  ): Promise<StaffBookingResponse> {
    const doctor = await this.repo.findDoctorByUser(principal.userId);
    if (!doctor) throw notFound('Doctor profile');
    const record = await this.repo.findOne(id, { doctorId: doctor.id });
    if (!record) throw notFound();
    if (record.startsAt.getTime() > this.clock.now().getTime()) {
      throw conflict(ErrorCode.BOOKING_NOT_STARTED, 'This visit has not started yet.');
    }
    const from = record.status;
    if (from !== 'CONFIRMED' && from !== 'ATTENDED' && from !== 'NO_SHOW') throw notActive();
    if (from === input.status) return { booking: toStaffBooking(record) };

    const updated = await this.repo.setStatus(record.id, from, input.status);
    if (!updated) throw notActive();
    this.cache.invalidateDoctor(doctor.id);
    return { booking: toStaffBooking(updated) };
  }

  /** The admin's clinic bookings for one clinic-local day, optionally of one doctor. */
  async listForClinic(
    principal: AuthPrincipal,
    query: AdminBookingsQuery,
  ): Promise<StaffBookingList> {
    const clinicId = requireClinicId(principal);
    const timeZone = await this.repo.clinicTimeZone(clinicId);
    if (!timeZone) throw notFound('Clinic');
    const window = dayWindow(query.date, timeZone, this.clock.now());
    const records = await this.repo.listInWindow(
      { clinicId, ...(query.doctorId === undefined ? {} : { doctorId: query.doctorId }) },
      window,
    );
    return { bookings: records.map(toStaffBooking) };
  }

  /**
   * A booking taken over the phone (`source: PHONE`). Staff may book right up to the start (no
   * lead time: the patient may be at the desk), but never in the past or outside a real slot.
   *
   * @throws NotFoundException the doctor is not in the admin's clinic or not taking bookings.
   * @throws UnprocessableEntityException `BOOKING_TOO_SOON` / `OUTSIDE_WORKING_HOURS`.
   * @throws ConflictException `SLOT_TAKEN`.
   */
  async createByAdmin(
    principal: AuthPrincipal,
    input: AdminCreateBookingInput,
  ): Promise<StaffBookingResponse> {
    const clinicId = requireClinicId(principal);
    const doctor = await this.repo.findBookableDoctor(input.doctorId, clinicId);
    if (!doctor) throw notFound('Doctor');
    const startsAt = new Date(input.startsAt);
    await this.assertBookable(doctor, startsAt, 0);

    const patient = await this.repo.upsertPhonePatient(input.patientName, input.patientPhone);
    const record = await this.repo.create({
      clinicId: doctor.clinicId,
      doctorId: doctor.id,
      patientId: patient.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + doctor.visitMinutes * MINUTE_MS),
      source: 'PHONE',
      patientName: input.patientName,
    });
    this.cache.invalidateDoctor(doctor.id);
    return { booking: toStaffBooking(record) };
  }

  /**
   * The booking an earlier request with this key created, if the key is still live.
   *
   * Why compare the body: a client bug that reuses one key for two different bookings must not
   * silently get the first booking back as if the second had succeeded.
   */
  private async replay(
    patientId: string,
    key: string,
    input: CreateBookingInput,
  ): Promise<BookingRecord | null> {
    const existing = await this.repo.findByIdempotencyKey(patientId, key);
    if (!existing) return null;
    const ttl = IDEMPOTENCY_KEY_TTL_HOURS * HOUR_MS;
    if (existing.createdAt.getTime() + ttl <= this.clock.now().getTime()) {
      await this.repo.releaseIdempotencyKey(existing.id);
      return null;
    }
    const sameRequest =
      existing.doctorId === input.doctorId &&
      existing.startsAt.getTime() === new Date(input.startsAt).getTime();
    if (!sameRequest) {
      throw conflict(
        ErrorCode.IDEMPOTENCY_MISMATCH,
        'This Idempotency-Key was already used for a different booking.',
      );
    }
    return existing;
  }

  /**
   * A CONFIRMED booking the caller may cancel: a patient their own (until the cancellation
   * window), a clinic admin any of the clinic's. Others' bookings are 404, so ids cannot be probed.
   */
  private async findCancellable(principal: AuthPrincipal, id: string): Promise<BookingRecord> {
    const isAdmin = principal.role === 'CLINIC_ADMIN';
    const scope: BookingScope = isAdmin
      ? { clinicId: requireClinicId(principal) }
      : { patientId: principal.userId };
    const record = await this.repo.findOne(id, scope);
    if (!record) throw notFound();
    if (record.status !== 'CONFIRMED') throw notActive();
    if (!isAdmin) this.assertCancelWindow(record, this.clock.now());
    return record;
  }

  /** Every rule of a reschedule, checked without writing anything. */
  private async checkReschedule(
    principal: AuthPrincipal,
    id: string,
    input: RescheduleBookingInput,
  ): Promise<{ record: BookingRecord; doctor: BookingDoctor; startsAt: Date }> {
    const record = await this.repo.findOne(id, { patientId: principal.userId });
    if (!record) throw notFound();
    if (record.status !== 'CONFIRMED') throw notActive();
    // Rescheduling cancels the original visit, so the cancellation window applies to it.
    this.assertCancelWindow(record, this.clock.now());

    const doctor = await this.repo.findBookableDoctor(record.doctorId);
    if (!doctor) throw notFound('Doctor');
    const startsAt = new Date(input.startsAt);
    await this.assertBookable(doctor, startsAt, BOOKING_LEAD_MINUTES, record.id);
    return { record, doctor, startsAt };
  }

  private assertCancelWindow(record: BookingRecord, now: Date): void {
    if (record.startsAt.getTime() - now.getTime() < CANCEL_WINDOW_HOURS * HOUR_MS) {
      throw conflict(
        ErrorCode.TOO_LATE_TO_CANCEL,
        `Bookings can be changed until ${CANCEL_WINDOW_HOURS} hours before the visit.`,
      );
    }
  }

  /** Lead time first (clear message for a stale screen), then the database re-check. */
  private async assertBookable(
    doctor: BookingDoctor,
    startsAt: Date,
    leadMinutes: number,
    excludeBookingId?: string,
  ): Promise<void> {
    if (startsAt.getTime() < this.clock.now().getTime() + leadMinutes * MINUTE_MS) {
      throw new UnprocessableEntityException({
        code: ErrorCode.BOOKING_TOO_SOON,
        message: 'This time has passed or is too soon to book.',
      });
    }
    const status = await this.availability.slotStatus(
      doctor,
      startsAt,
      excludeBookingId === undefined ? {} : { excludeBookingId },
    );
    if (status === 'OUTSIDE_HOURS') {
      throw new UnprocessableEntityException({
        code: ErrorCode.OUTSIDE_WORKING_HOURS,
        message: 'The doctor does not see patients at this time.',
      });
    }
    if (status === 'TAKEN') {
      throw conflict(
        ErrorCode.SLOT_TAKEN,
        'This time slot was just booked. Please pick another time.',
      );
    }
  }
}
