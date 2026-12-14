import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { BookingsService } from '../../bookings/bookings.service';
import { timeLabel } from '../../common/time/time-label';

import type { AgentTool, ToolContext, ToolSuccess } from './agent-tool';

export const LIST_MY_BOOKINGS_LIMIT = 10;

const ArgsSchema = z
  .object({
    status: z
      .enum(['upcoming', 'past'])
      .optional()
      .describe('"upcoming" (default) or "past" visits.'),
  })
  .strict();

/**
 * `list_my_bookings` (read): the signed-in patient's own bookings. Scoping is the booking
 * service's: the patient id comes from the context, so another patient's bookings are unreachable
 * whatever the model asks for.
 */
@Injectable()
export class ListMyBookingsTool implements AgentTool<typeof ArgsSchema> {
  readonly name = 'list_my_bookings';
  readonly description = "List the patient's own upcoming (default) or past bookings.";
  readonly kind = 'read' as const;
  readonly argsSchema = ArgsSchema;

  constructor(private readonly bookings: BookingsService) {}

  async run(ctx: ToolContext, args: z.output<typeof ArgsSchema>): Promise<ToolSuccess> {
    const status = args.status ?? 'upcoming';
    const { bookings } = await this.bookings.listMine(ctx.principal, { status });
    const list = bookings.slice(0, LIST_MY_BOOKINGS_LIMIT).map((booking) => ({
      id: booking.id,
      code: booking.code,
      status: booking.status,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      when: timeLabel(booking.startsAt, ctx.locale, ctx.timeZone),
      doctor: {
        id: booking.doctor.id,
        nameEn: booking.doctor.nameEn,
        nameAr: booking.doctor.nameAr,
        specialty: booking.doctor.specialty.key,
      },
      needsReschedule: booking.needsReschedule,
    }));
    return { data: { bookings: list }, summary: `${list.length} ${status} booking(s)` };
  }
}
