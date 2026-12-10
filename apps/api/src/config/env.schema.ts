import { z } from 'zod';

import { isValidCorsOrigin } from '../common/http/cors-origins';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** A commit SHA or release tag; the character set keeps arbitrary text out of /health. */
const BuildId = z
  .string()
  .trim()
  .regex(/^[\w.+-]{1,64}$/, 'must be 1-64 letters, digits or . _ + -');

/**
 * Every environment variable the API reads. Validated once at boot so a
 * misconfigured deploy crashes immediately instead of failing on first use.
 * Later issues add their own variables here (auth secrets, AI provider).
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
