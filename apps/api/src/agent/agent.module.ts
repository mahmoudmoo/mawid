import { Module } from '@nestjs/common';

import { AvailabilityModule } from '../availability/availability.module';
import { BookingsModule } from '../bookings/bookings.module';
import { UserThrottlerGuard } from '../bookings/user-throttler.guard';
import { Clock } from '../common/time/clock';
import { DoctorsModule } from '../doctors/doctors.module';
import { AgentActionsController } from './agent-actions.controller';
import { AgentActionsService } from './agent-actions.service';
import { AgentRepository } from './agent.repository';
import { AgentToolRegistry } from './tools/agent-tool.registry';
import { GetAvailabilityTool } from './tools/get-availability.tool';
import { ListMyBookingsTool } from './tools/list-my-bookings.tool';
import { ProposeBookingTool } from './tools/propose-booking.tool';
import { ProposeCancelTool } from './tools/propose-cancel.tool';
import { ProposeRescheduleTool } from './tools/propose-reschedule.tool';
import { SearchDoctorsTool } from './tools/search-doctors.tool';

/**
 * The AI agent's tool layer (MAW-19): the tool registry, pending actions and the patient-only
 * confirm/dismiss routes. Exports the registry for the chat loop (MAW-20) and the actions service
 * for the daily cron.
 */
@Module({
  imports: [AvailabilityModule, BookingsModule, DoctorsModule],
  controllers: [AgentActionsController],
  providers: [
    Clock,
    AgentRepository,
    AgentActionsService,
    UserThrottlerGuard,
    SearchDoctorsTool,
    GetAvailabilityTool,
    ListMyBookingsTool,
    ProposeBookingTool,
    ProposeCancelTool,
    ProposeRescheduleTool,
    AgentToolRegistry,
  ],
  exports: [AgentToolRegistry, AgentActionsService],
})
export class AgentModule {}
