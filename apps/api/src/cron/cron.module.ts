import { Module } from '@nestjs/common';

import { CronController } from './cron.controller';
import { CronService } from './cron.service';
import { CronSecretGuard } from './guards/cron-secret.guard';

@Module({
  controllers: [CronController],
  providers: [CronService, CronSecretGuard],
})
export class CronModule {}
