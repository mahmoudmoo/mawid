import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { CreateBookingSchema } from '@mawid/shared';

import { BookingsService } from '../../bookings/bookings.service';
import { DoctorsRepository } from '../../doctors/doctors.repository';
import { AgentActionsService } from '../agent-actions.service';
import { ToolError, type AgentTool, type ToolContext, type ToolSuccess } from './agent-tool';
import { proposalData } from './confirm-note';

const ArgsSchema = z
  .object({
    doctorId: z.string().min(1).max(64).describe('A doctor id from search_doctors.'),
    startsAt: CreateBookingSchema.shape.startsAt.describe(
      'Slot start exactly as get_availability returned it (ISO-8601 with offset).',
    ),
  })
  .strict();

/**
 * `propose_booking` (propose): checks the slot is bookable right now and stores a PENDING BOOK
 * action for the patient to confirm. It never books — see {@link AgentActionsService.confirm}.
 */
@Injectable()
export class ProposeBookingTool implements AgentTool<typeof ArgsSchema> {
  readonly name = 'propose_booking';
  readonly description =
    'Propose booking a free slot. Does NOT book: the patient must tap Confirm on the card.';
  readonly kind = 'propose' as const;
  readonly argsSchema = ArgsSchema;

  constructor(
    private readonly doctors: DoctorsRepository,
    private readonly bookings: BookingsService,
    private readonly actions: AgentActionsService,
  ) {}

  async run(ctx: ToolContext, args: z.output<typeof ArgsSchema>): Promise<ToolSuccess> {
    // The conversation's clinic bounds which doctors the agent may propose.
    const doctor = await this.doctors.findAcceptingById(args.doctorId, ctx.clinicId);
    if (!doctor) throw new ToolError('NOT_FOUND', 'No bookable doctor with this id.');
    const slot = await this.bookings.previewCreate(args);
    const action = await this.actions.propose(ctx, {
      kind: 'BOOK',
      payload: {
        input: { doctorId: doctor.id, startsAt: slot.startsAt },
        card: {
          doctor: {
            id: doctor.id,
            nameEn: doctor.nameEn,
            nameAr: doctor.nameAr,
            specialty: doctor.specialty,
            feeEgp: doctor.feeEgp,
          },
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          timeZone: slot.timeZone,
          booking: null,
        },
      },
    });
    return { data: proposalData(action, ctx.locale), summary: `pending BOOK ${action.id}` };
  }
}
