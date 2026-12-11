/**
 * A one-connection pool with a short wait, for pool-exhaustion.int-spec.ts. Must be imported after
 * `../app-env` and before AppModule (ConfigModule reads process.env when AppModule is loaded).
 */
process.env.DATABASE_POOL_MAX = '1';
process.env.DATABASE_POOL_TIMEOUT_MS = '200';

export {};
