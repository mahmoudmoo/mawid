import { Controller, Get, HttpCode, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

import type { CronRunResponse } from '@mawid/shared';

import { Public } from '../auth/decorators/public.decorator';
import { CronService } from './cron.service';
import { CronSecretGuard } from './guards/cron-secret.guard';

/**
 * Routes called by Vercel Cron only (`apps/api/vercel.json` → `crons`). Vercel Cron sends a GET
 * with `Authorization: Bearer $CRON_SECRET`; every other caller gets 401. Not part of the public
 * API, so it is left out of the OpenAPI document. `@Public()` only skips the user JWT check: the
 * cron secret guard below still refuses every other caller.
 */
@ApiExcludeController()
@Public()
@Controller('internal/cron')
@UseGuards(CronSecretGuard)
export class CronController {
  constructor(private readonly cron: CronService) {}

  /** Daily housekeeping run. */
  @Get('daily')
  @HttpCode(200)
  daily(): Promise<CronRunResponse> {
    return this.cron.runDaily();
  }
}
