import { Injectable, Logger } from '@nestjs/common';

import { type CronRunResponse, CronRunResponseSchema } from '@mawid/shared';

/**
 * Daily housekeeping, run by Vercel Cron (Hobby plan: one run per day, docs/deploy.md).
 *
 * A stub for now: the tasks it will run (expire stale pending agent actions, mark past bookings
 * `COMPLETED`) arrive with the features that own that data, each reporting how many rows it
 * touched. Keeping the route live from day one proves the cron wiring and its auth in production.
 */
@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  /** Runs every daily task once and reports what each one did. */
  runDaily(now: Date = new Date()): CronRunResponse {
    const tasks: CronRunResponse['tasks'] = [];
    this.logger.log({ tasks }, 'Daily cron run finished');
    return CronRunResponseSchema.parse({ status: 'ok', ranAt: now.toISOString(), tasks });
  }
}
