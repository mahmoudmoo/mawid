import { z } from 'zod';

import { FullNameSchema, PhoneSchema } from './auth';
import { LocalDateSchema } from './availability';
import { SpecialtySchema } from './doctors';
import { InstantSchema } from './schedule';

/** A patient may cancel or reschedule until this many hours before the visit (admins: any time). */
export const CANCEL_WINDOW_HOURS = 2;
/** How long an `Idempotency-Key` is remembered; after that the same key starts a new request. */
export const IDEMPOTENCY_KEY_TTL_HOURS = 24;
/** Header carrying the client-generated idempotency key of `POST /bookings`. */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
/** Booking writes per user per minute (Standards §10). */
export const BOOKING_RATE_LIMIT_PER_MINUTE = 30;

export const BookingStatusSchema = z.enum([
  'CONFIRMED',
  'CANCELLED',
  'ATTENDED',
  'NO_SHOW',
  'COMPLETED',
]);
export type BookingStatus = z.infer<typeof BookingStatusSchema>;

export const BookingSourceSchema = z.enum(['APP', 'AGENT', 'PHONE']);
export type BookingSource = z.infer<typeof BookingSourceSchema>;

/** The `Idempotency-Key` header: a client-generated UUID, one per booking attempt. */
export const IdempotencyKeySchema = z.uuid({ error: 'idempotencyKeyInvalid' });

const DoctorIdSchema = z.string().trim().min(1, { error: 'doctorInvalid' }).max(64, {
  error: 'doctorInvalid',
});

/**
 * Body of `POST /bookings`. There is no `endsAt`, `status`, `source` or patient: the server
 * derives the end from the doctor's visit length and the patient from the token, so a client
 * cannot book a 3-hour visit or book in someone else's name.
 */
export const CreateBookingSchema = z.object({ doctorId: DoctorIdSchema, startsAt: InstantSchema });
export type CreateBookingInput = z.infer<typeof CreateBookingSchema>;

/** Body of `POST /bookings/:id/reschedule`: same doctor, new start. */
export const RescheduleBookingSchema = z.object({ startsAt: InstantSchema });
export type RescheduleBookingInput = z.infer<typeof RescheduleBookingSchema>;

/** Body of `POST /admin/bookings`: a booking taken over the phone for a walk-up patient. */
export const AdminCreateBookingSchema = z.object({
  doctorId: DoctorIdSchema,
  startsAt: InstantSchema,
  patientName: FullNameSchema,
  patientPhone: PhoneSchema,
});
export type AdminCreateBookingInput = z.infer<typeof AdminCreateBookingSchema>;

/** Body of `POST /doctor/bookings/:id/status`. `CONFIRMED` undoes an attended/no-show mark. */
export const DoctorBookingStatusSchema = z.object({
  status: z.enum(['ATTENDED', 'NO_SHOW', 'CONFIRMED'], { error: 'statusInvalid' }),
});
export type DoctorBookingStatusInput = z.infer<typeof DoctorBookingStatusSchema>;

/** Query of `GET /bookings/me`. `upcoming` (default) = confirmed and not over; `past` = the rest. */
export const MyBookingsQuerySchema = z.object({
  status: z.enum(['upcoming', 'past'], { error: 'statusInvalid' }).optional(),
});
export type MyBookingsQuery = z.infer<typeof MyBookingsQuerySchema>;

/** Query of `GET /doctor/bookings`: one clinic-local day, today by default. */
export const DoctorBookingsQuerySchema = z.object({ date: LocalDateSchema.optional() });
export type DoctorBookingsQuery = z.infer<typeof DoctorBookingsQuerySchema>;

/** Query of `GET /admin/bookings`: one clinic-local day (today by default), optionally one doctor. */
export const AdminBookingsQuerySchema = z.object({
  date: LocalDateSchema.optional(),
  doctorId: DoctorIdSchema.optional(),
});
export type AdminBookingsQuery = z.infer<typeof AdminBookingsQuerySchema>;

/**
 * A booking as its patient sees it. `startsAt`/`endsAt` are written in the clinic's offset
 * (`…T16:00:00+02:00`) so every client shows the same wall-clock time.
 */
export const BookingSchema = z.object({
  id: z.string().min(1),
  /** Human-friendly reference, `MW-2001`. */
  code: z.string().min(1),
  status: BookingStatusSchema,
  source: BookingSourceSchema,
  startsAt: z.string(),
  endsAt: z.string(),
  timeZone: z.string(),
  doctor: z.object({
    id: z.string().min(1),
    nameEn: z.string(),
    nameAr: z.string(),
    specialty: SpecialtySchema,
    feeEgp: z.number().int(),
  }),
  cancelledAt: z.string().nullable(),
  /** The booking this one replaced, when it came from a reschedule. */
  rescheduledFromId: z.string().nullable(),
  /** The booking that replaced this one when it was moved (it is then CANCELLED, not withdrawn). */
  rescheduledTo: z.object({ id: z.string().min(1), startsAt: z.string() }).nullable(),
  /** Set when the doctor's time off now overlaps this visit (MAW-12). */
  needsReschedule: z.boolean(),
});
export type Booking = z.infer<typeof BookingSchema>;

/** What the clinic's staff see: the booking plus who the patient is. */
export const StaffBookingSchema = BookingSchema.extend({
  patient: z.object({ id: z.string().min(1), fullName: z.string(), phone: z.string().nullable() }),
});
export type StaffBooking = z.infer<typeof StaffBookingSchema>;

export const BookingResponseSchema = z.object({ booking: BookingSchema });
export type BookingResponse = z.infer<typeof BookingResponseSchema>;

export const StaffBookingResponseSchema = z.object({ booking: StaffBookingSchema });
export type StaffBookingResponse = z.infer<typeof StaffBookingResponseSchema>;

export const BookingListSchema = z.object({ bookings: z.array(BookingSchema) });
export type BookingList = z.infer<typeof BookingListSchema>;

export const StaffBookingListSchema = z.object({ bookings: z.array(StaffBookingSchema) });
export type StaffBookingList = z.infer<typeof StaffBookingListSchema>;
