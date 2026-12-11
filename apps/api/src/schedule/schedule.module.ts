import { Module } from '@nestjs/common';

import { AvailabilityModule } from '../availability/availability.module';
import { AdminScheduleController, DoctorTimeOffController } from './schedule.controller';
import { ScheduleRepository } from './schedule.repository';
import { ScheduleService } from './schedule.service';

@Module({
  imports: [AvailabilityModule],
  controllers: [AdminScheduleController, DoctorTimeOffController],
  providers: [ScheduleRepository, ScheduleService],
})
export class ScheduleModule {}
