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
 * off, visit length, bookings) can invalidate it, and the service so bookings can re-check a slot.
 */
@Module({
  controllers: [DoctorAvailabilityController, AvailabilitySearchController],
  providers: [Clock, AvailabilityCache, AvailabilityRepository, AvailabilityService],
  exports: [AvailabilityCache, AvailabilityService],
})
export class AvailabilityModule {}
