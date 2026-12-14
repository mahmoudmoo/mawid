import { z } from 'zod';

import { isValidCorsOrigin } from '../common/http/cors-origins';

/** Model providers of the AI agent. `fake` is the scripted test double (Standards §7). */
export const AI_PROVIDERS = ['gemini', 'fake'] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** A commit SHA or release tag; the character set keeps arbitrary text out of /health. */
const BuildId = z
  .string()
  .trim()
  .regex(/^[\w.+-]{1,64}$/, 'must be 1-64 letters, digits or . _ + -');

/**
 * The placeholder committed in `.env.example` for local development. Production refuses it, so
 * a deploy that forgot to set a real secret crashes instead of signing tokens with a public value.
 */
export const EXAMPLE_JWT_SECRET = 'local-dev-only-not-a-secret-change-me-in-prod';

/** HS256 keys shorter than the 256-bit digest weaken the signature (RFC 7518 §3.2). */
const JwtSecret = z.string().min(32, { error: 'must be at least 32 characters' });

/** `''` or absolute path segments without a trailing slash, e.g. `/api`. */
function isPathPrefix(value: string): boolean {
  if (value === '') {
    return true;
  }
  const [head, ...segments] = value.split('/');
  return head === '' && segments.every((segment) => /^[a-z0-9-]+$/.test(segment));
}

/**
 * Every environment variable the API reads. Validated once at boot so a
 * misconfigured deploy crashes immediately instead of failing on first use.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      )
      .pipe(
        z
          .array(
            z.string().refine(isValidCorsOrigin, {
              error:
                'must be an http(s) origin; one "*" is allowed inside the first host label only',
            }),
          )
          .min(1),
      ),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // Connection pool of each API instance. When every connection is busy a request waits at most
    // DATABASE_POOL_TIMEOUT_MS, then gets a retryable 503 SERVICE_BUSY instead of hanging until
    // the platform kills the function (pg's own default is to wait forever).
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_POOL_TIMEOUT_MS: z.coerce.number().int().min(1).max(60_000).default(10_000),
    // Build identifier reported by GET /health. The deploy workflow sets it to the deployed
    // commit SHA; Vercel's own Git deployments (PR previews) expose VERCEL_GIT_COMMIT_SHA.
    APP_VERSION: BuildId.optional(),
    VERCEL_GIT_COMMIT_SHA: BuildId.optional(),
    // Set to "1" by the Vercel runtime. Vercel's edge overwrites X-Forwarded-For with the real
    // client IP, so only there is it safe to trust that header for per-IP rate limits.
    VERCEL: z.string().optional(),
    // Shared secret Vercel Cron sends as "Authorization: Bearer <CRON_SECRET>" to
    // /internal/cron/daily. Optional so a missing value never takes the whole API down; the cron
    // route then refuses every caller (fail closed, see CronSecretGuard).
    CRON_SECRET: z.string().min(16, { error: 'must be at least 16 characters' }).optional(),
    // Public demo mode (MAW-25): "true" turns on POST /auth/demo (one-tap demo logins). Anything
    // else, or unset, keeps it off and the route answers 404. Strict on purpose: a typo must not
    // switch passwordless sign-in on, so only the literal strings "true"/"false" are accepted.
    DEMO_MODE: z
      .enum(['true', 'false'], { error: 'must be "true" or "false"' })
      .default('false')
      .transform((value) => value === 'true'),
    // Signs access tokens (JWT HS256). Rotation: move the old value to JWT_ACCESS_SECRET_PREVIOUS
    // for 15 min (one access-token lifetime) so sessions survive the switch (docs/deploy.md).
    JWT_ACCESS_SECRET: JwtSecret,
    JWT_ACCESS_SECRET_PREVIOUS: JwtSecret.optional(),
    // Requests per minute per IP on signup and login. 5 in production (Standards §10); raised
    // only by test harnesses whose clients all share one IP.
    AUTH_RATE_LIMIT: z.coerce.number().int().min(1).max(10_000).default(5),
    // Path prefix under which browsers reach the API. The web app proxies /api/* to it, so the
    // refresh cookie must be scoped to /api/auth to be sent back (see auth-cookies.ts).
    AUTH_COOKIE_PATH_PREFIX: z
      .string()
      .refine(isPathPrefix, { error: 'must be empty or like /api' })
      .default('/api'),
    // OAuth client ids (web + Android) whose Google ID tokens the API accepts as `aud`. Optional
    // so a deploy without them still boots: Google sign-in then answers 503
    // GOOGLE_SIGN_IN_DISABLED while email sign-in keeps working.
    GOOGLE_CLIENT_IDS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((id) => id.trim())
          .filter((id) => id.length > 0),
      )
      .pipe(
        z.array(
          z.string().regex(/^[\w.-]+\.apps\.googleusercontent\.com$/, {
            error: 'must be OAuth client ids ending in .apps.googleusercontent.com',
          }),
        ),
      ),
    // `fake` swaps Google's verifier for a deterministic test double (E2E, local integration).
    // Refused outside NODE_ENV=test below: in production it would accept forged tokens.
    GOOGLE_TOKEN_VERIFIER: z.enum(['google', 'fake']).default('google'),
    // Model behind the AI agent (MAW-20). `fake` is the deterministic scripted provider for tests,
    // CI and local demos; production refuses it below.
    AI_PROVIDER: z.enum(AI_PROVIDERS).default('gemini'),
    // Gemini API key (runtime secret; never logged or echoed). Optional on purpose: without it the
    // API still boots and only POST /agent/messages answers 503 AI_UNAVAILABLE.
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
    GEMINI_CHAT_MODEL: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/, 'must be a model id like gemini-3.5-flash-lite')
      .default('gemini-3.5-flash-lite'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET === EXAMPLE_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'is the public .env.example placeholder; generate a real secret (docs/deploy.md)',
      });
    }
    // Security: a raised limit is only for test harnesses; production keeps 5/min/IP (§10).
    if (env.NODE_ENV === 'production' && env.AUTH_RATE_LIMIT > 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_RATE_LIMIT'],
        message: 'must be at most 5 when NODE_ENV=production',
      });
    }
    // The fake provider answers from a script: a production patient would get canned replies.
    if (env.AI_PROVIDER === 'fake' && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'cannot be "fake" when NODE_ENV=production',
      });
    }
    // Security: the fake verifier trusts any well-formed token, i.e. anyone could sign in as
    // anyone. Only the test harnesses may turn it on; dev and production always verify for real.
    if (env.GOOGLE_TOKEN_VERIFIER === 'fake' && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_TOKEN_VERIFIER'],
        message: 'can only be "fake" when NODE_ENV=test',
      });
    }
  })
  .transform(({ APP_VERSION, VERCEL_GIT_COMMIT_SHA, VERCEL, ...env }) => ({
    ...env,
    TRUST_PROXY: VERCEL === '1',
    // Undefined locally: /health then falls back to the package version.
    APP_VERSION: APP_VERSION ?? VERCEL_GIT_COMMIT_SHA,
  }));

export type Env = z.infer<typeof EnvSchema>;

/**
 * `ConfigModule` validate hook.
 *
 * @throws Error listing every invalid/missing variable by name. Values are never
 * echoed back because they may be secrets that would end up in deploy logs.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}
