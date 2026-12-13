import { randomBytes } from 'node:crypto';

import { testDatabaseUrl } from './db';

/**
 * Environment for the full-app integration tests (test/app.int-spec.ts, test/cron, test/auth). `ConfigModule.forRoot()` validates `process.env` as soon as
 * AppModule is imported, so these must be set by a module imported before it (not in beforeAll).
 * DATABASE_URL points at the throwaway database started by global-setup.ts, so `/health/ready`
 * exercises a real Postgres.
 */
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000, https://mawid-web-*-mahmoud-ashraf2.vercel.app';
process.env.APP_VERSION = 'int-test-sha';
// Random per run: no secret is committed. test/cron reads it back from process.env.
process.env.CRON_SECRET = randomBytes(24).toString('hex');
// Random per run as well: tests never need a fixed signing secret, and none is committed.
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
// The production limit (Standards §10). Every test starts with an empty RateLimitBucket table.
process.env.AUTH_RATE_LIMIT = '5';
process.env.AUTH_COOKIE_PATH_PREFIX = '/api';
process.env.DATABASE_URL = testDatabaseUrl();
// The scripted model (Standards §7: tests never call a real AI API).
process.env.AI_PROVIDER = 'fake';

export {};
