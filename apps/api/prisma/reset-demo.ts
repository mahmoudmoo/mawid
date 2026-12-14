/**
 * `pnpm db:reset-demo` entry point (the nightly GitHub Actions workflow, MAW-25). Resets the Smile
 * Care demo clinic to a fresh week; see seed/reset-demo.ts for what is wiped and re-created.
 * Needs only DATABASE_URL (the workflow passes Neon's direct endpoint).
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';
import { z } from 'zod';

import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';
import { resetDemo } from './seed/reset-demo';

const ResetEnvSchema = z.object({ DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }) });

async function main(): Promise<void> {
  const logger = pino({ name: 'reset-demo' });
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = ResetEnvSchema.parse(process.env);

  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const result = await resetDemo({ prisma });
    if (!result.reset) {
      throw new Error('No demo clinic found; run `pnpm db:seed` first');
    }
    logger.info({ bookings: result.bookings }, 'Demo clinic reset');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  pino({ name: 'reset-demo' }).error(
    error instanceof Error ? error.message : error,
    'Reset failed',
  );
  process.exitCode = 1;
});
