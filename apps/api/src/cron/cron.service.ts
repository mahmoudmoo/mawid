import { Injectable, Logger } from '@nestjs/common';

import { type CronRunResponse, CronRunResponseSchema } from '@mawid/shared';

import { AgentActionsService } from '../agent/agent-actions.service';

/**
 * Daily housekeeping, run by Vercel Cron (Hobby plan: one run per day, docs/deploy.md). Each task
 * reports how many rows it touched, so a run is auditable from the cron logs alone.
 *
 * Tasks:
 * - `expire-pending-agent-actions`: agent proposals left unanswered past their 10 minutes become
 *   EXPIRED (confirm already refuses them; this keeps the table's state honest for the audit view).
 */
@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  constructor(private readonly agentActions: AgentActionsService) {}

  /** Runs every daily task once and reports what each one did. */
  async runDaily(now: Date = new Date()): Promise<CronRunResponse> {
    const tasks: CronRunResponse['tasks'] = [
      { name: 'expire-pending-agent-actions', affected: await this.agentActions.expireStale() },
    ];
    this.logger.log({ tasks }, 'Daily cron run finished');
    return CronRunResponseSchema.parse({ status: 'ok', ranAt: now.toISOString(), tasks });
  }
}
