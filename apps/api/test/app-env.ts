import { testDatabaseUrl } from './db';

/**
 * Environment for test/app.int-spec.ts. `ConfigModule.forRoot()` validates `process.env` as soon as
 * AppModule is imported, so these must be set by a module imported before it (not in beforeAll).
 * DATABASE_URL points at the throwaway database started by global-setup.ts, so `/health/ready`
 * exercises a real Postgres.
 */
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000, https://mawid-web-*-mahmoud-ashraf2.vercel.app';
process.env.APP_VERSION = 'int-test-sha';
process.env.DATABASE_URL = testDatabaseUrl();

export {};
