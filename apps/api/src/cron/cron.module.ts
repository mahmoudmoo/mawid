import { Module } from '@nestjs/common';

import { AgentModule } from '../agent/agent.module';
import { CronController } from './cron.controller';
import { CronService } from './cron.service';
import { CronSecretGuard } from './guards/cron-secret.guard';

@Module({
  imports: [AgentModule],
  controllers: [CronController],
  providers: [CronService, CronSecretGuard],
})
export class CronModule {}
