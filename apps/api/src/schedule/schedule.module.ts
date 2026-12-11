import { Module } from '@nestjs/common';

import { AdminScheduleController, DoctorTimeOffController } from './schedule.controller';
import { ScheduleRepository } from './schedule.repository';
import { ScheduleService } from './schedule.service';

@Module({
  controllers: [AdminScheduleController, DoctorTimeOffController],
  providers: [ScheduleRepository, ScheduleService],
})
export class ScheduleModule {}
