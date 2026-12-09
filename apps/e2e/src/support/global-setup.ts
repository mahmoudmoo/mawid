import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { E2E } from '../env';

const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));

/**
 * Brings the disposable test database to the committed schema and the Smile Care demo, using the
 * same `migrate deploy` and idempotent seed production-like environments use (apps/api).
 * Both are safe to repeat, so local reruns need no teardown.
 */
export default function globalSetup(): void {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: E2E.databaseUrl,
    SEED_DEMO_PASSWORD: E2E.seedPassword,
  };
  delete env.DIRECT_URL;

  for (const script of ['db:migrate', 'db:seed']) {
    try {
      execFileSync('pnpm', ['--filter', '@mawid/api', script], {
        cwd: repoRoot,
        env,
        stdio: 'pipe',
        shell: process.platform === 'win32',
      });
    } catch (error) {
      const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? '';
      throw new Error(
        `E2E database setup failed at "${script}". Is Postgres up? Run \`pnpm db:test:up\` ` +
          `(or set E2E_DATABASE_URL).\n${stderr}`,
        { cause: error },
      );
    }
  }
}
