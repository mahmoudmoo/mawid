/**
 * Where the E2E stack lives. Dedicated ports (not the dev defaults 4000/3000) so a running
 * `pnpm dev` never collides with, or gets reused by, a test run; a disposable database
 * (`pnpm db:test:up` → `db-test` on 5433) so a run never touches development data.
 */
const apiPort = Number(process.env.E2E_API_PORT ?? 4100);
const webPort = Number(process.env.E2E_WEB_PORT ?? 3100);

export const E2E = {
  apiPort,
  webPort,
  apiUrl: `http://localhost:${apiPort}`,
  webUrl: `http://localhost:${webPort}`,
  databaseUrl: process.env.E2E_DATABASE_URL ?? 'postgresql://mawid:mawid@localhost:5433/mawid_test',
  /** Throwaway password of the seeded demo logins; the database only lives on this machine/runner. */
  seedPassword: process.env.E2E_SEED_PASSWORD ?? 'e2e-demo-placeholder',
} as const;

export const LANGUAGES = ['en', 'ar'] as const;
export type Language = (typeof LANGUAGES)[number];
