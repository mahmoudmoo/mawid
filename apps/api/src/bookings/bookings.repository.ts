import { Injectable } from '@nestjs/common';

import type { BookingSource, BookingStatus } from '@mawid/shared';

import { mapPrismaError } from '../database/prisma-errors';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { type NotificationDraft } from '../notifications/notification-content';

/** Everything any booking answer needs, in one select (no N+1 when listing a day). */
const BOOKING_SELECT = {
  id: true,
  code: true,
  clinicId: true,
  doctorId: true,
  patientId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  source: true,
  patientName: true,
  cancelledAt: true,
  rescheduledFromId: true,
  rescheduledTo: { select: { id: true, startsAt: true } },
  needsReschedule: true,
  createdAt: true,
  doctor: {
    select: {
      id: true,
      nameEn: true,
      nameAr: true,
      feeEgp: true,
      specialty: { select: { key: true, nameEn: true, nameAr: true } },
    },
  },
  clinic: { select: { timeZone: true } },
  patient: { select: { id: true, fullName: true, phone: true } },
} satisfies Prisma.BookingSelect;

export type BookingRecord = Prisma.BookingGetPayload<{ select: typeof BOOKING_SELECT }>;

/** A doctor that can be booked, with what creating a booking needs. */
export interface BookingDoctor {
  id: string;
  clinicId: string;
  visitMinutes: number;
  timeZone: string;
}

/** The doctor profile linked to a DOCTOR login. */
export interface OwnDoctor {
  id: string;
  timeZone: string;
}

/** Who may see a booking: its patient, its clinic's staff, or its doctor. */
export type BookingScope = { patientId: string } | { clinicId: string } | { doctorId: string };

export interface NewBooking {
  clinicId: string;
  doctorId: string;
  patientId: string;
  startsAt: Date;
  endsAt: Date;
  source: BookingSource;
  /** Name given at booking time (PHONE bookings only). */
  patientName?: string | null;
  idempotencyKey?: string | null;
}

export interface TimeWindow {
  startsAt: Date;
  endsAt: Date;
}

/** Statuses a doctor's mark may change, and the ones it may set. */
type MarkableStatus = Extract<BookingStatus, 'CONFIRMED' | 'ATTENDED' | 'NO_SHOW'>;

/** Most past bookings returned at once (the app shows recent history). */
const PAST_LIMIT = 100;

/**
 * First key of the per-doctor advisory lock (the second is a hash of the doctor id), so it can
 * never collide with an advisory lock taken for another purpose.
 */
export const BOOKING_LOCK_NAMESPACE = 6006;

type Db = Pick<PrismaService, '$executeRaw'>;

/**
 * Serializes, per doctor, the writes that can enter the `booking_no_overlap` constraint. The lock
 * is transaction-scoped, so it must run in the same transaction as the write, and is released
 * on commit or rollback.
 *
 * Why: Postgres checks an exclusion constraint *after* inserting the index entry, so two
 * concurrent inserts into one slot can each wait for the other's transaction — a deadlock, and
 * Postgres aborts one with `40P01` instead of the `23P01` we map to SLOT_TAKEN (MAW-28). With
 * the lock, the next writer only inserts once the previous one has committed, so it always sees
 * a committed overlap and gets a clean `23P01`. Hash collisions only serialize two doctors'
 * bookings needlessly; they cannot break correctness.
 */
export function lockDoctorSlots(db: Db, doctorId: string) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(${BOOKING_LOCK_NAMESPACE}::int4, hashtext(${doctorId}))`;
}

/**
 * Database access for bookings (module pattern: the only Prisma layer of this module). Every
 * read takes a scope, so a query can never forget whose bookings it may return. Writes that race
 * (cancel, status, reschedule) are conditional on the current status, so two concurrent requests
 * cannot both succeed.
 */
@Injectable()
export class BookingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** A doctor accepting bookings; `clinicId` restricts it to one clinic (staff). */
  async findBookableDoctor(id: string, clinicId?: string): Promise<BookingDoctor | null> {
    const row = await this.prisma.doctor.findFirst({
      where: { id, acceptingBookings: true, ...(clinicId === undefined ? {} : { clinicId }) },
      select: {
        id: true,
        clinicId: true,
        visitMinutes: true,
        clinic: { select: { timeZone: true } },
      },
    });
    return row
      ? {
          id: row.id,
          clinicId: row.clinicId,
          visitMinutes: row.visitMinutes,
          timeZone: row.clinic.timeZone,
        }
      : null;
  }

  async findDoctorByUser(userId: string): Promise<OwnDoctor | null> {
    const row = await this.prisma.doctor.findUnique({
      where: { userId },
      select: { id: true, clinic: { select: { timeZone: true } } },
    });
    return row ? { id: row.id, timeZone: row.clinic.timeZone } : null;
  }

  async clinicTimeZone(clinicId: string): Promise<string | null> {
    const row = await this.prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { timeZone: true },
    });
    return row?.timeZone ?? null;
  }

  findOne(id: string, scope: BookingScope): Promise<BookingRecord | null> {
    return this.prisma.booking.findFirst({ where: { id, ...scope }, select: BOOKING_SELECT });
  }

  findByIdempotencyKey(patientId: string, idempotencyKey: string): Promise<BookingRecord | null> {
    return this.prisma.booking.findUnique({
      where: { patientId_idempotencyKey: { patientId, idempotencyKey } },
      select: BOOKING_SELECT,
    });
  }

  /** Frees an expired key so the patient may use it again (the booking itself stays). */
  async releaseIdempotencyKey(id: string): Promise<void> {
    await this.prisma.booking.update({ where: { id }, data: { idempotencyKey: null } });
  }

  /**
   * Inserts a CONFIRMED booking under the doctor's slot lock (see {@link lockDoctorSlots}). The
   * code (`MW-2001`) comes from a database sequence. A batch transaction, not an interactive
   * one: it needs no conditional logic, and has no transaction timeout to trip under load.
   *
   * @throws ConflictException `SLOT_TAKEN` when the overlap constraint rejects it (a concurrent
   * booking won the race), `CONFLICT` on a duplicate idempotency key.
   */
  async create(data: NewBooking): Promise<BookingRecord> {
    try {
      const [, record] = await this.prisma.$transaction([
        lockDoctorSlots(this.prisma, data.doctorId),
        this.prisma.booking.create({
          data: { ...data, status: 'CONFIRMED' },
          select: BOOKING_SELECT,
        }),
      ]);
      return record;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** Upcoming = CONFIRMED and not over yet (soonest first); past = everything else (latest first). */
  listForPatient(
    patientId: string,
    which: 'upcoming' | 'past',
    now: Date,
  ): Promise<BookingRecord[]> {
    if (which === 'upcoming') {
      return this.prisma.booking.findMany({
        where: { patientId, status: 'CONFIRMED', endsAt: { gt: now } },
        orderBy: { startsAt: 'asc' },
        select: BOOKING_SELECT,
      });
    }
    return this.prisma.booking.findMany({
      where: { patientId, NOT: { status: 'CONFIRMED', endsAt: { gt: now } } },
      orderBy: { startsAt: 'desc' },
      take: PAST_LIMIT,
      select: BOOKING_SELECT,
    });
  }

  /** Bookings starting inside `window`, cancelled ones left out (they no longer hold a slot). */
  listInWindow(
    scope: { doctorId: string } | { clinicId: string; doctorId?: string },
    window: TimeWindow,
  ): Promise<BookingRecord[]> {
    return this.prisma.booking.findMany({
      where: {
        ...scope,
        status: { not: 'CANCELLED' },
        startsAt: { gte: window.startsAt, lt: window.endsAt },
      },
      orderBy: [{ startsAt: 'asc' }, { doctorId: 'asc' }],
      select: BOOKING_SELECT,
    });
  }

  /**
   * Cancels a booking that is still CONFIRMED; `null` when it no longer is (lost a race). A
   * cancelled visit no longer needs rescheduling, so the flag is cleared. `notification` (the
   * clinic cancelled) is written in the same transaction, and only if this call did the cancelling.
   */
  cancel(id: string, now: Date, notification?: NotificationDraft): Promise<BookingRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.booking.updateMany({
        where: { id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: now, needsReschedule: false },
      });
      if (count === 0) return null;
      if (notification) await tx.notification.create({ data: notification });
      return tx.booking.findUnique({ where: { id }, select: BOOKING_SELECT });
    });
  }

  /**
   * Moves a booking in **one transaction**: cancel the old one (only if still CONFIRMED), then
   * insert the new one linked by `rescheduledFromId`. If the insert fails — typically the overlap
   * constraint because someone took the new slot — the whole transaction rolls back and the
   * original booking is untouched. Cancelling first lets a visit move into a slot that overlaps
   * its own old time. Returns `null` when the old booking was no longer CONFIRMED. Like
   * {@link create}, it holds the doctor's slot lock for the whole transaction.
   *
   * @throws ConflictException `SLOT_TAKEN` when the new slot was taken.
   */
  async reschedule(oldId: string, data: NewBooking, now: Date): Promise<BookingRecord | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockDoctorSlots(tx, data.doctorId);
        const { count } = await tx.booking.updateMany({
          where: { id: oldId, status: 'CONFIRMED' },
          data: { status: 'CANCELLED', cancelledAt: now, needsReschedule: false },
        });
        if (count === 0) return null;
        return tx.booking.create({
          data: { ...data, status: 'CONFIRMED', rescheduledFromId: oldId },
          select: BOOKING_SELECT,
        });
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /**
   * Sets a doctor's attendance mark, only if the status is still `from` (so two taps cannot
   * interleave). Undoing to CONFIRMED re-enters the overlap constraint, hence the mapping.
   */
  async setStatus(
    id: string,
    from: MarkableStatus,
    to: MarkableStatus,
  ): Promise<BookingRecord | null> {
    try {
      const { count } = await this.prisma.booking.updateMany({
        where: { id, status: from },
        data: { status: to },
      });
      return count === 0
        ? null
        : await this.prisma.booking.findUnique({ where: { id }, select: BOOKING_SELECT });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /**
   * The lightweight patient record behind a phone booking, created on first use. It is keyed by a
   * synthetic `@phone.mawid.invalid` email derived from the phone number, never by matching the
   * phone of a real account.
   *
   * Threat: phone numbers on accounts are not verified, so matching them would let anyone who
   * typed a victim's number into their profile see the victim's phone bookings. The `.invalid`
   * TLD (RFC 2606) can never receive mail or pass Google's `email_verified`, and the record has no
   * password, so nobody can sign in as it or link it.
   */
  upsertPhonePatient(fullName: string, phone: string): Promise<{ id: string }> {
    const digits = phone.replace(/\D/g, '');
    return this.prisma.user.upsert({
      where: { email: `phone-${digits}@phone.mawid.invalid` },
      create: {
        email: `phone-${digits}@phone.mawid.invalid`,
        fullName,
        phone: phone.startsWith('+') ? `+${digits}` : digits,
        role: 'PATIENT',
      },
      update: {},
      select: { id: true },
    });
  }
}
