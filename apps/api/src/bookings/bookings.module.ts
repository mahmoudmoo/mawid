import { Module } from '@nestjs/common';

import { AvailabilityModule } from '../availability/availability.module';
import { Clock } from '../common/time/clock';
import {
  AdminBookingsController,
  BookingsController,
  DoctorBookingsController,
} from './bookings.controller';
import { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { UserThrottlerGuard } from './user-throttler.guard';

/**
 * Bookings: create (idempotent, race-safe), cancel, reschedule, attendance, phone bookings.
 * Exports the service for the agent's confirm step (MAW-19).
 */
@Module({
  imports: [AvailabilityModule],
  controllers: [BookingsController, DoctorBookingsController, AdminBookingsController],
  providers: [Clock, BookingsRepository, BookingsService, UserThrottlerGuard],
  exports: [BookingsService],
})
export class BookingsModule {}
