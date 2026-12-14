import { z } from 'zod';

/** Password length bounds. The upper bound caps hashing cost (argon2 work grows with input). */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const FULL_NAME_MIN_LENGTH = 2;
export const FULL_NAME_MAX_LENGTH = 80;
/** RFC 5321 caps a forward path at 256 octets including the brackets, so 254 for the address. */
export const EMAIL_MAX_LENGTH = 254;

export const RoleSchema = z.enum(['PATIENT', 'DOCTOR', 'CLINIC_ADMIN']);
export type Role = z.infer<typeof RoleSchema>;

export const LocaleSchema = z.enum(['ar', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

/**
 * Emails are trimmed and lower-cased before validation, so `Youssef@Mawid.example ` and
 * `youssef@mawid.example` are the same account (the database also enforces lower case).
 */
const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'emailInvalid' }).max(EMAIL_MAX_LENGTH, { error: 'emailInvalid' }));

export const FullNameSchema = z
  .string()
  .trim()
  .min(FULL_NAME_MIN_LENGTH, { error: 'fullNameTooShort' })
  .max(FULL_NAME_MAX_LENGTH, { error: 'fullNameTooLong' });

/** Signup password policy (Standards §10): at least 8 characters, hashed with argon2id. */
export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { error: 'passwordTooShort' })
  .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' });

/** Digits with an optional leading `+`, spaces and dashes allowed between them (7–20 chars). */
export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?\d[\d\s-]{5,18}\d$/, { error: 'phoneInvalid' });

/**
 * Body of `POST /auth/signup`. There is deliberately no `role`: Zod strips unknown keys, so a
 * client sending `role: "CLINIC_ADMIN"` still gets a `PATIENT` account (privilege escalation).
 * Error messages are i18n keys, translated by the clients.
 */
export const SignupSchema = z.object({
  fullName: FullNameSchema,
  email: EmailSchema,
  password: PasswordSchema,
  locale: LocaleSchema,
});
export type SignupInput = z.infer<typeof SignupSchema>;

/**
 * Body of `POST /auth/login`. Only presence is checked for the password: length rules belong to
 * signup, and answering "too short" at login would leak the policy for nothing.
 */
export const LoginSchema = z.object({
  email: EmailSchema,
  password: z
    .string()
    .min(1, { error: 'passwordRequired' })
    .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' }),
});
export type LoginInput = z.infer<typeof LoginSchema>;

/**
 * Google ID tokens are compact JWTs of roughly 1-1.5 kB; the cap keeps an attacker from making
 * the API parse megabytes before the signature check rejects them.
 */
export const GOOGLE_ID_TOKEN_MAX_LENGTH = 4096;

/**
 * Body of `POST /auth/google`. Only the Google ID token is trusted input, and only after the API
 * verified it: name and email come from the verified token, never from the client. `locale` is
 * the UI language at sign-in, used as the preference of a newly created account.
 */
export const GoogleSignInSchema = z.object({
  idToken: z.string().trim().min(1).max(GOOGLE_ID_TOKEN_MAX_LENGTH),
  locale: LocaleSchema.optional(),
});
export type GoogleSignInInput = z.infer<typeof GoogleSignInSchema>;

/** Opaque refresh tokens are 32 random bytes in base64url (43 chars); the bound is generous. */
const RefreshTokenValueSchema = z.string().min(1).max(512);

/**
 * Body of `POST /auth/refresh` and `POST /auth/logout`. Bearer (mobile) clients send the refresh
 * token here; browsers send no body at all (hence the default) and the API reads the `HttpOnly`
 * cookie instead.
 */
export const RefreshBodySchema = z
  .object({ refreshToken: RefreshTokenValueSchema.optional() })
  .default({});
export type RefreshBody = z.infer<typeof RefreshBodySchema>;

/** Body of `PATCH /me`. `phone: null` clears the number. At least one field is required. */
export const UpdateMeSchema = z
  .object({
    fullName: FullNameSchema.optional(),
    phone: PhoneSchema.nullable().optional(),
    locale: LocaleSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'nothingToUpdate',
  });
export type UpdateMeInput = z.infer<typeof UpdateMeSchema>;

/** `GET /me`: the signed-in user. Never contains the password hash. */
export const MeSchema = z.object({
  id: z.string().min(1),
  fullName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  role: RoleSchema,
  /** Set for clinic admins and doctors; `null` for patients. */
  clinicId: z.string().nullable(),
  /** Only present when the account is linked to a doctor profile. */
  doctorId: z.string().optional(),
  locale: LocaleSchema,
});
export type Me = z.infer<typeof MeSchema>;

/** Response of signup/login/refresh in web (cookie) mode: the tokens travel as cookies only. */
export const WebSessionSchema = z.object({ user: MeSchema });
export type WebSession = z.infer<typeof WebSessionSchema>;

/** Response of signup/login/refresh in mobile (bearer) mode. `expiresIn` is in seconds. */
export const MobileSessionSchema = WebSessionSchema.extend({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
});
export type MobileSession = z.infer<typeof MobileSessionSchema>;

/**
 * Header that selects the session mode. `X-Client: mobile` → bearer tokens in the JSON body and
 * never a cookie; anything else (browsers) → `HttpOnly` cookies plus the `Origin` check.
 */
export const CLIENT_HEADER = 'x-client';
export const MOBILE_CLIENT = 'mobile';

/** Cookie names shared by the API (sets them) and the web middleware (checks for them). */
export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
/**
 * Non-secret hint that a refresh cookie exists. The refresh cookie is scoped to the auth routes,
 * so the web middleware cannot see it on page requests; without this hint a user whose 15-minute
 * access cookie expired would be bounced to the login page although their session is still
 * valid. It grants nothing: every API call still needs a valid access token.
 */
export const SESSION_HINT_COOKIE = 'has_session';

/**
 * `POST /auth/demo` body: which seeded demo account to sign in to. The role picks the account;
 * no email or id is ever accepted, so the endpoint can only reach the three demo logins.
 */
export const DemoSignInSchema = z.object({ role: RoleSchema });
export type DemoSignInInput = z.infer<typeof DemoSignInSchema>;

/** `GET /auth/demo`: demo mode is on (the route is a 404 when it is off). */
export const DemoStatusSchema = z.object({ enabled: z.literal(true), roles: z.array(RoleSchema) });
export type DemoStatus = z.infer<typeof DemoStatusSchema>;

/** Assistant messages one demo user may send per rolling 24 hours. */
export const DEMO_AGENT_MESSAGES_PER_DAY = 30;
