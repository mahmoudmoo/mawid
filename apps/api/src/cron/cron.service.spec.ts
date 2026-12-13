import { Logger } from '@nestjs/common';

import { CronRunResponseSchema } from '@mawid/shared';

import { CronService } from './cron.service';

import type { AgentActionsService } from '../agent/agent-actions.service';

function setup(expired = 3) {
  const agentActions = { expireStale: jest.fn().mockResolvedValue(expired) };
  const service = new CronService(agentActions as unknown as AgentActionsService);
  return { agentActions, service };
}

describe('CronService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('expires stale agent actions and reports it with the shared contract', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { agentActions, service } = setup();
    const now = new Date('2026-12-10T03:00:00.000Z');

    const result = await service.runDaily(now);

    expect(agentActions.expireStale).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: 'ok',
      ranAt: '2026-12-10T03:00:00.000Z',
      tasks: [{ name: 'expire-pending-agent-actions', affected: 3 }],
    });
    expect(CronRunResponseSchema.safeParse(result).success).toBe(true);
  });

  it('logs the run summary', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    await setup(0).service.runDaily();

    expect(log).toHaveBeenCalledWith(
      { tasks: [{ name: 'expire-pending-agent-actions', affected: 0 }] },
      'Daily cron run finished',
    );
  });

  it('defaults the run time to now', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const before = Date.now();

    const { ranAt } = await setup().service.runDaily();

    expect(Date.parse(ranAt)).toBeGreaterThanOrEqual(before);
  });
});
