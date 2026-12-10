import { randomBytes } from 'node:crypto';

import { testDatabaseUrl } from './db';

/**
 * Environment for the full-app integration tests (test/app.int-spec.ts, test/cron). `ConfigModule.forRoot()` validates `process.env` as soon as
 * AppModule is imported, so these must be set by a module imported before it (not in beforeAll).
 * DATABASE_URL points at the throwaway database started by global-setup.ts, so `/health/ready`
 * exercises a real Postgres.
 */
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000, https://mawid-web-*-mahmoud-ashraf2.vercel.app';
process.env.APP_VERSION = 'int-test-sha';
// Random per run: no secret is committed. test/cron reads it back from process.env.
process.env.CRON_SECRET = randomBytes(24).toString('hex');
process.env.DATABASE_URL = testDatabaseUrl();

export {};
