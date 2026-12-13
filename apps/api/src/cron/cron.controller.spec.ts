import { Test } from '@nestjs/testing';

import { AppConfigService } from '../config/app-config.service';
import { CronController } from './cron.controller';
import { CronService } from './cron.service';

describe('CronController', () => {
  it('returns what CronService.runDaily reports', async () => {
    const runDaily = jest.fn();
    const moduleRef = await Test.createTestingModule({
      controllers: [CronController],
      providers: [
        { provide: CronService, useValue: { runDaily } },
        // The guard's dependency; the guard itself is covered by its own spec and the
        // integration test.
        { provide: AppConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();
    const report = { status: 'ok' as const, ranAt: '2026-12-10T03:00:00.000Z', tasks: [] };
    runDaily.mockResolvedValue(report);

    await expect(moduleRef.get(CronController).daily()).resolves.toBe(report);
    expect(runDaily).toHaveBeenCalledTimes(1);
  });
});
