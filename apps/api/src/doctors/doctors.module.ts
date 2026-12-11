import { Module } from '@nestjs/common';

import { AvailabilityModule } from '../availability/availability.module';
import {
  AdminDoctorsController,
  DoctorsController,
  SpecialtiesController,
} from './doctors.controller';
import { DoctorsRepository } from './doctors.repository';
import { DoctorsService } from './doctors.service';

@Module({
  imports: [AvailabilityModule],
  controllers: [SpecialtiesController, DoctorsController, AdminDoctorsController],
  providers: [DoctorsRepository, DoctorsService],
  exports: [DoctorsRepository],
})
export class DoctorsModule {}
