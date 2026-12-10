import { Logger } from '@nestjs/common';

import { CronRunResponseSchema } from '@mawid/shared';

import { CronService } from './cron.service';

describe('CronService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports a successful run at the given time with the shared contract', () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const now = new Date('2026-12-10T03:00:00.000Z');

    const result = new CronService().runDaily(now);

    expect(result).toEqual({ status: 'ok', ranAt: '2026-12-10T03:00:00.000Z', tasks: [] });
    expect(CronRunResponseSchema.safeParse(result).success).toBe(true);
  });

  it('logs the run summary', () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    new CronService().runDaily();

    expect(log).toHaveBeenCalledWith({ tasks: [] }, 'Daily cron run finished');
  });

  it('defaults the run time to now', () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const before = Date.now();

    const { ranAt } = new CronService().runDaily();

    expect(Date.parse(ranAt)).toBeGreaterThanOrEqual(before);
  });
});
