import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient, type Prisma } from '../generated/prisma/client';

/** Size of the `pg` pool and how long a query may wait for a free connection. */
export interface PoolOptions {
  max: number;
  connectionTimeoutMillis: number;
}

/**
 * Defaults mirror the API's env defaults: pg's pool size, and Prisma 6's 10 s pool timeout.
 * `pg` itself waits forever for a connection, which turns pool exhaustion into hung requests.
 */
export const DEFAULT_POOL: PoolOptions = { max: 10, connectionTimeoutMillis: 10_000 };

/** Prisma client options on the `pg` driver adapter (Prisma 7 requires a driver adapter). */
export function prismaClientOptions(
  connectionString: string,
  pool: PoolOptions = DEFAULT_POOL,
): Prisma.PrismaClientOptions {
  return { adapter: new PrismaPg({ connectionString, ...pool }) };
}

/**
 * Builds a Prisma client for code that runs outside Nest (seed script, test helpers), so
 * every entry point talks to Postgres exactly like {@link PrismaService}.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient(prismaClientOptions(connectionString));
}
