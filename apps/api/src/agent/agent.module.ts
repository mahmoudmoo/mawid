import { Module } from '@nestjs/common';

import { AvailabilityModule } from '../availability/availability.module';
import { BookingsModule } from '../bookings/bookings.module';
import { UserThrottlerGuard } from '../bookings/user-throttler.guard';
import { Clock } from '../common/time/clock';
import { DoctorsModule } from '../doctors/doctors.module';
import { AgentActionsController } from './agent-actions.controller';
import { AgentActionsService } from './agent-actions.service';
import { AgentRepository } from './agent.repository';
import { AgentAuditController } from './audit/audit.controller';
import { AgentAuditRepository } from './audit/audit.repository';
import { AgentAuditService } from './audit/audit.service';
import { AgentChatController } from './chat/agent-chat.controller';
import { AgentChatRepository } from './chat/agent-chat.repository';
import { AgentChatService } from './chat/agent-chat.service';
import { AgentLoop } from './chat/agent-loop';
import { AgentToolRegistry } from './tools/agent-tool.registry';
import { GetAvailabilityTool } from './tools/get-availability.tool';
import { ListMyBookingsTool } from './tools/list-my-bookings.tool';
import { ProposeBookingTool } from './tools/propose-booking.tool';
import { ProposeCancelTool } from './tools/propose-cancel.tool';
import { ProposeRescheduleTool } from './tools/propose-reschedule.tool';
import { SearchDoctorsTool } from './tools/search-doctors.tool';

/**
 * The AI agent: the tool layer (MAW-19: registry, pending actions, patient-only confirm/dismiss)
 * and the chat (MAW-20: function-calling loop streamed over SSE). Exports the registry for the chat loop (MAW-20) and the actions service
 * for the daily cron.
 */
@Module({
  imports: [AvailabilityModule, BookingsModule, DoctorsModule],
  controllers: [AgentActionsController, AgentChatController, AgentAuditController],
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
    AgentChatRepository,
    AgentLoop,
    AgentChatService,
    AgentAuditRepository,
    AgentAuditService,
  ],
  exports: [AgentToolRegistry, AgentActionsService],
})
export class AgentModule {}
