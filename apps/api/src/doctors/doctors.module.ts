import { Module } from '@nestjs/common';

import {
  AdminDoctorsController,
  DoctorsController,
  SpecialtiesController,
} from './doctors.controller';
import { DoctorsRepository } from './doctors.repository';
import { DoctorsService } from './doctors.service';

@Module({
  controllers: [SpecialtiesController, DoctorsController, AdminDoctorsController],
  providers: [DoctorsRepository, DoctorsService],
  exports: [DoctorsRepository],
})
export class DoctorsModule {}
