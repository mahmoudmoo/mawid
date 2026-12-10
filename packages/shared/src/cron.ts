import { z } from 'zod';

/**
 * Body of `GET /internal/cron/daily` (called once a day by Vercel Cron). Each housekeeping task
 * reports how many rows it touched, so the run is auditable from the cron logs alone.
 */
export const CronRunResponseSchema = z.object({
  status: z.literal('ok'),
  /** When the run started, ISO-8601 in UTC. */
  ranAt: z.iso.datetime(),
  tasks: z.array(
    z.object({
      name: z.string().min(1),
      affected: z.number().int().nonnegative(),
    }),
  ),
});

export type CronRunResponse = z.infer<typeof CronRunResponseSchema>;
