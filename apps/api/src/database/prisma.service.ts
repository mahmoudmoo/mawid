import { Injectable, type OnModuleDestroy } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { PrismaClient } from '../generated/prisma/client';
import { prismaClientOptions } from './prisma-client';

/**
 * The application's single Prisma client. Only repositories may inject it (module pattern).
 * Its pool size and pool wait come from `DATABASE_POOL_MAX` / `DATABASE_POOL_TIMEOUT_MS`.
 *
 * It connects lazily on the first query, so the API boots (and `/health` answers) even while
 * the database is still starting. On shutdown (`enableShutdownHooks` in main.ts) it closes the
 * pool so in-flight queries finish and Postgres does not keep orphaned connections.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: AppConfigService) {
    super(
      prismaClientOptions(config.get('DATABASE_URL'), {
        max: config.get('DATABASE_POOL_MAX'),
        connectionTimeoutMillis: config.get('DATABASE_POOL_TIMEOUT_MS'),
      }),
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
