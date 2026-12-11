import { z } from 'zod';

import { EMAIL_MAX_LENGTH } from './auth';
import { WorkingHoursSchema } from './schedule';

/** Visit length bounds in minutes; the dashboard offers 5-minute steps. */
export const VISIT_MINUTES_MIN = 15;
export const VISIT_MINUTES_MAX = 90;
export const VISIT_MINUTES_STEP = 5;
export const FEE_EGP_MAX = 100_000;
export const DOCTOR_NAME_MAX_LENGTH = 80;
export const DOCTOR_BIO_MAX_LENGTH = 1000;

/** `GET /specialties`: stable slug plus both display names. */
export const SpecialtySchema = z.object({
  key: z.string().min(1),
  nameEn: z.string(),
  nameAr: z.string(),
});
export type Specialty = z.infer<typeof SpecialtySchema>;

/** Slug as stored in `Specialty.key` (dent, derm, peds, …). */
const SpecialtyKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9-]{0,31}$/, { error: 'specialtyInvalid' });

const NameSchema = (tooShort: string) =>
  z.string().trim().min(2, { error: tooShort }).max(DOCTOR_NAME_MAX_LENGTH, { error: tooShort });

const BioSchema = z.string().trim().max(DOCTOR_BIO_MAX_LENGTH, { error: 'bioTooLong' });

const FeeSchema = z
  .number({ error: 'feeInvalid' })
  .int({ error: 'feeInvalid' })
  .min(1, { error: 'feeInvalid' })
  .max(FEE_EGP_MAX, { error: 'feeInvalid' });

const VisitMinutesSchema = z
  .number({ error: 'visitMinutesInvalid' })
  .int({ error: 'visitMinutesInvalid' })
  .min(VISIT_MINUTES_MIN, { error: 'visitMinutesInvalid' })
  .max(VISIT_MINUTES_MAX, { error: 'visitMinutesInvalid' })
  .refine((value) => value % VISIT_MINUTES_STEP === 0, { error: 'visitMinutesInvalid' });

/**
 * Body of `POST /admin/doctors`. There is no `clinicId`, `userId` or `acceptingBookings`: the
 * clinic comes from the admin's token, the login is attached only by `link-user`, and a new
 * profile always starts accepting bookings. Error messages are i18n keys for the clients.
 */
export const CreateDoctorSchema = z.object({
  nameEn: NameSchema('nameInvalid'),
  nameAr: NameSchema('nameInvalid'),
  specialtyKey: SpecialtyKeySchema,
  feeEgp: FeeSchema,
  visitMinutes: VisitMinutesSchema,
  bioEn: BioSchema.optional(),
  bioAr: BioSchema.optional(),
});
export type CreateDoctorInput = z.infer<typeof CreateDoctorSchema>;

/** Body of `PATCH /admin/doctors/:id`: any subset of the create fields plus the booking toggle. */
export const UpdateDoctorSchema = z
  .object({
    nameEn: NameSchema('nameInvalid'),
    nameAr: NameSchema('nameInvalid'),
    specialtyKey: SpecialtyKeySchema,
    feeEgp: FeeSchema,
    visitMinutes: VisitMinutesSchema,
    bioEn: BioSchema,
    bioAr: BioSchema,
    acceptingBookings: z.boolean(),
  })
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'nothingToUpdate',
  });
export type UpdateDoctorInput = z.infer<typeof UpdateDoctorSchema>;

/** Body of `POST /admin/doctors/:id/link-user`. */
export const LinkUserSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'emailInvalid' }).max(EMAIL_MAX_LENGTH, { error: 'emailInvalid' })),
});
export type LinkUserInput = z.infer<typeof LinkUserSchema>;

/** Query of `GET /doctors`. An unknown key simply matches no doctor. */
export const DoctorListQuerySchema = z.object({ specialty: SpecialtyKeySchema.optional() });
export type DoctorListQuery = z.infer<typeof DoctorListQuerySchema>;

/** What patients may see about a doctor: no login, no clinic internals. */
export const DoctorSchema = z.object({
  id: z.string().min(1),
  nameEn: z.string(),
  nameAr: z.string(),
  specialty: SpecialtySchema,
  bioEn: z.string(),
  bioAr: z.string(),
  feeEgp: z.number().int(),
  visitMinutes: z.number().int(),
  ratingAvg: z.number(),
  ratingCount: z.number().int(),
});
export type Doctor = z.infer<typeof DoctorSchema>;

/** What the clinic's admin sees: the public view plus booking state and the linked login. */
export const AdminDoctorSchema = DoctorSchema.extend({
  acceptingBookings: z.boolean(),
  /** The login account of this profile, `null` until an admin links one. */
  linkedUser: z.object({ email: z.string(), fullName: z.string() }).nullable(),
  /** The weekly schedule (clinic-local), sorted by weekday then start; empty until set. */
  workingHours: WorkingHoursSchema,
});
export type AdminDoctor = z.infer<typeof AdminDoctorSchema>;

export const AdminDoctorListSchema = z.array(AdminDoctorSchema);
export const SpecialtyListSchema = z.array(SpecialtySchema);
