import { Module } from '@nestjs/common';

import { BookingsModule } from '../bookings/bookings.module';
import { Clock } from '../common/time/clock';
import { CalendarController } from './calendar.controller';
import { CalendarRepository } from './calendar.repository';
import { CalendarService } from './calendar.service';

/** The reception's day view (one request for the whole grid). */
@Module({
  imports: [BookingsModule],
  controllers: [CalendarController],
  providers: [Clock, CalendarRepository, CalendarService],
})
export class CalendarModule {}
