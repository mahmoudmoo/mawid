import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { AdminStatsController, DoctorStatsController } from './stats.controller';
import { StatsRepository } from './stats.repository';
import { StatsService } from './stats.service';

/** Weekly statistics for the clinic dashboard and the doctor's app card. */
@Module({
  controllers: [AdminStatsController, DoctorStatsController],
  providers: [Clock, StatsRepository, StatsService],
})
export class StatsModule {}
