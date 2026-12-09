import { z } from 'zod';

/** Environment the demo seed (`pnpm db:seed`) needs. Validated before anything is written. */
export const SeedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Required and never defaulted in code: a demo account with a password that is written in the
  // repository would be an open door on any deployed database seeded with it.
  SEED_DEMO_PASSWORD: z.string().min(12, 'SEED_DEMO_PASSWORD must be at least 12 characters'),
});

export type SeedEnv = z.infer<typeof SeedEnvSchema>;
