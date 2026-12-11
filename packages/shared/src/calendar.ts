import { z } from 'zod';

import { LocalDateSchema } from './availability';
import { StaffBookingSchema } from './bookings';
import { SpecialtySchema } from './doctors';

/** Query of `GET /admin/calendar`: one clinic-local day, today by default. */
export const CalendarQuerySchema = z.object({ date: LocalDateSchema.optional() });
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;

/** What one cell of the grid shows: a free slot, a booking, or the doctor's time off. */
export const CalendarSlotStateSchema = z.enum(['FREE', 'BOOKED', 'TIME_OFF']);
export type CalendarSlotState = z.infer<typeof CalendarSlotStateSchema>;

export const CalendarSlotSchema = z.object({
  /** ISO 8601 in the clinic's offset (`…T16:00:00+02:00`). */
  startsAt: z.string(),
  endsAt: z.string(),
  state: CalendarSlotStateSchema,
  /** The slot has already started; it can still be opened if booked but never booked into. */
  past: z.boolean(),
  /** Set when `state` is `BOOKED`. */
  booking: StaffBookingSchema.nullable(),
  /** Set when `state` is `TIME_OFF` and the admin gave a reason. */
  timeOffReason: z.string().nullable(),
});
export type CalendarSlot = z.infer<typeof CalendarSlotSchema>;

export const CalendarDoctorSchema = z.object({
  id: z.string().min(1),
  nameEn: z.string(),
  nameAr: z.string(),
  specialty: SpecialtySchema,
  visitMinutes: z.number().int(),
  slots: z.array(CalendarSlotSchema),
});
export type CalendarDoctor = z.infer<typeof CalendarDoctorSchema>;

/** Answer of `GET /admin/calendar`: one column per doctor accepting bookings. */
export const CalendarDaySchema = z.object({
  date: z.string(),
  timeZone: z.string(),
  doctors: z.array(CalendarDoctorSchema),
});
export type CalendarDay = z.infer<typeof CalendarDaySchema>;
