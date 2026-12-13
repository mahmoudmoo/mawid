import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { RescheduleBookingSchema } from '@mawid/shared';

import { BookingsService } from '../../bookings/bookings.service';
import { AgentActionsService } from '../agent-actions.service';
import { proposalData } from './confirm-note';

import type { AgentTool, ToolContext, ToolSuccess } from './agent-tool';

const ArgsSchema = z
  .object({
    bookingId: z.string().min(1).max(64).describe('A booking id from list_my_bookings.'),
    startsAt: RescheduleBookingSchema.shape.startsAt.describe(
      'New slot start of the same doctor, as get_availability returned it.',
    ),
  })
  .strict();

/**
 * `propose_reschedule` (propose): checks the patient's booking may move to the new slot and
 * stores a PENDING RESCHEDULE action. It never moves anything.
 */
@Injectable()
export class ProposeRescheduleTool implements AgentTool<typeof ArgsSchema> {
  readonly name = 'propose_reschedule';
  readonly description =
    "Propose moving one of the patient's bookings to a new free slot of the same doctor. " +
    'Does NOT move it: the patient must confirm.';
  readonly kind = 'propose' as const;
  readonly argsSchema = ArgsSchema;

  constructor(
    private readonly bookings: BookingsService,
    private readonly actions: AgentActionsService,
  ) {}

  async run(ctx: ToolContext, args: z.output<typeof ArgsSchema>): Promise<ToolSuccess> {
    const { booking, to } = await this.bookings.previewReschedule(ctx.principal, args.bookingId, {
      startsAt: args.startsAt,
    });
    const action = await this.actions.propose(ctx, {
      kind: 'RESCHEDULE',
      payload: {
        input: { bookingId: booking.id, startsAt: to.startsAt },
        card: {
          doctor: booking.doctor,
          startsAt: to.startsAt,
          endsAt: to.endsAt,
          timeZone: to.timeZone,
          booking: { id: booking.id, code: booking.code, startsAt: booking.startsAt },
        },
      },
    });
    return { data: proposalData(action, ctx.locale), summary: `pending RESCHEDULE ${action.id}` };
  }
}
