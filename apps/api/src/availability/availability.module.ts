import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { AvailabilityCache } from './availability.cache';
import {
  AvailabilitySearchController,
  DoctorAvailabilityController,
} from './availability.controller';
import { AvailabilityRepository } from './availability.repository';
import { AvailabilityService } from './availability.service';

/**
 * Computed availability. Exports the cache so modules that change a doctor's slots (hours, time
 * off, visit length, and bookings in MAW-14) can invalidate it.
 */
@Module({
  controllers: [DoctorAvailabilityController, AvailabilitySearchController],
  providers: [Clock, AvailabilityCache, AvailabilityRepository, AvailabilityService],
  exports: [AvailabilityCache],
})
export class AvailabilityModule {}
