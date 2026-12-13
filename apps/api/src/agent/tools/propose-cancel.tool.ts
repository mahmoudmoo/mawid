import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { BookingsService } from '../../bookings/bookings.service';
import { AgentActionsService } from '../agent-actions.service';
import { proposalData } from './confirm-note';

import type { AgentTool, ToolContext, ToolSuccess } from './agent-tool';

const ArgsSchema = z
  .object({
    bookingId: z.string().min(1).max(64).describe('A booking id from list_my_bookings.'),
  })
  .strict();

/**
 * `propose_cancel` (propose): stores a PENDING CANCEL action for one of the patient's own
 * bookings. Another patient's booking is "not found" (the booking service scopes by the patient
 * in the context), so the model learns nothing about it. It never cancels.
 */
@Injectable()
export class ProposeCancelTool implements AgentTool<typeof ArgsSchema> {
  readonly name = 'propose_cancel';
  readonly description =
    "Propose cancelling one of the patient's bookings. Does NOT cancel: the patient must confirm.";
  readonly kind = 'propose' as const;
  readonly argsSchema = ArgsSchema;

  constructor(
    private readonly bookings: BookingsService,
    private readonly actions: AgentActionsService,
  ) {}

  async run(ctx: ToolContext, args: z.output<typeof ArgsSchema>): Promise<ToolSuccess> {
    const booking = await this.bookings.previewCancel(ctx.principal, args.bookingId);
    const action = await this.actions.propose(ctx, {
      kind: 'CANCEL',
      payload: {
        input: { bookingId: booking.id },
        card: {
          doctor: booking.doctor,
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
          timeZone: booking.timeZone,
          booking: { id: booking.id, code: booking.code, startsAt: booking.startsAt },
        },
      },
    });
    return { data: proposalData(action, ctx.locale), summary: `pending CANCEL ${action.id}` };
  }
}
