import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { NotificationsController } from './notifications.controller';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';

/** In-app notifications for clinic-side booking changes (MAW-23). */
@Module({
  controllers: [NotificationsController],
  providers: [Clock, NotificationsRepository, NotificationsService],
})
export class NotificationsModule {}
