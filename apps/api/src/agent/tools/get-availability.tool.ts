import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { hmToMinutes, isLocalDate } from '@mawid/shared';

import { AvailabilityService } from '../../availability/availability.service';
import { timeLabel } from '../../common/time/time-label';
import { DoctorsRepository } from '../../doctors/doctors.repository';
import { ToolError, type AgentTool, type ToolContext, type ToolSuccess } from './agent-tool';
import { clinicScoped } from './tool-scope';

/** Free slots returned per call (issue MAW-19): enough to offer a choice in one chat bubble. */
export const AVAILABILITY_TOOL_LIMIT = 6;

/** Summary of a search that found nothing; the audit log reads it to mark a chat `no_slot`. */
export const NO_SLOTS_SUMMARY = '0 free slot(s)';

const Hm = z.string().refine((value) => hmToMinutes(value) !== null, { error: 'Use HH:MM' });

const ArgsSchema = z
  .object({
    doctorId: z.string().min(1).max(64).optional().describe('A doctor id from search_doctors.'),
    specialty: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,31}$/)
      .optional()
      .describe('Specialty key, used when no doctorId is given.'),
    date: z
      .string()
      .refine(isLocalDate, { error: 'Use YYYY-MM-DD' })
      .optional()
      .describe('Clinic-local date, YYYY-MM-DD. Defaults to today.'),
    after: Hm.optional().describe('Earliest start, clinic-local HH:MM (inclusive).'),
    before: Hm.optional().describe('Latest start, clinic-local HH:MM (exclusive).'),
  })
  .strict()
  .refine((args) => args.doctorId !== undefined || args.specialty !== undefined, {
    error: 'Give a doctorId or a specialty',
  })
  .refine(
    (args) =>
      args.after === undefined ||
      args.before === undefined ||
      (hmToMinutes(args.before) ?? 0) > (hmToMinutes(args.after) ?? 0),
    { error: '"before" must be later than "after"', path: ['before'] },
  );
type Args = z.output<typeof ArgsSchema>;

/** `…T16:00:00+02:00` → `16:00`: the string is already written in the clinic's offset. */
const localHm = (iso: string) => iso.slice(11, 16);

/**
 * `get_availability` (read): up to 6 free slots on one day, of one doctor or of every doctor of a
 * specialty, from the same availability engine as the app (MAW-13). Reads only.
 */
@Injectable()
export class GetAvailabilityTool implements AgentTool<typeof ArgsSchema> {
  readonly name = 'get_availability';
  readonly description =
    'Free appointment slots on one day (default today) for a doctorId or a specialty, ' +
    'optionally between "after" and "before" (HH:MM). Returns at most 6, earliest first.';
  readonly kind = 'read' as const;
  readonly argsSchema = ArgsSchema;

  constructor(
    private readonly availability: AvailabilityService,
    private readonly doctors: DoctorsRepository,
  ) {}

  async run(ctx: ToolContext, args: Args): Promise<ToolSuccess> {
    const slots =
      args.doctorId === undefined
        ? await this.bySpecialty(ctx, args)
        : await this.byDoctor(ctx, args.doctorId, args);
    return {
      data: { slots },
      summary: slots.length === 0 ? NO_SLOTS_SUMMARY : `${slots.length} free slot(s)`,
    };
  }

  private async bySpecialty(ctx: ToolContext, args: Args) {
    const { slots } = await this.availability.search(clinicScoped(ctx), {
      specialty: args.specialty,
      date: args.date,
      after: args.after,
      before: args.before,
      limit: AVAILABILITY_TOOL_LIMIT,
    });
    return slots.map((slot) => ({
      doctorId: slot.doctor.id,
      doctorNameEn: slot.doctor.nameEn,
      doctorNameAr: slot.doctor.nameAr,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      when: timeLabel(slot.startsAt, ctx.locale, ctx.timeZone),
    }));
  }

  private async byDoctor(ctx: ToolContext, doctorId: string, args: Args) {
    const doctor = await this.doctors.findAcceptingById(doctorId, ctx.clinicId);
    if (!doctor) throw new ToolError('NOT_FOUND', 'No bookable doctor with this id.');
    const { days } = await this.availability.forDoctor(clinicScoped(ctx), doctor.id, {
      from: args.date,
      days: 1,
    });
    return days
      .flatMap((day) => day.slots)
      .filter(
        (slot) =>
          slot.available &&
          (args.after === undefined || localHm(slot.startsAt) >= args.after) &&
          (args.before === undefined || localHm(slot.startsAt) < args.before),
      )
      .slice(0, AVAILABILITY_TOOL_LIMIT)
      .map((slot) => ({
        doctorId: doctor.id,
        doctorNameEn: doctor.nameEn,
        doctorNameAr: doctor.nameAr,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        when: timeLabel(slot.startsAt, ctx.locale, ctx.timeZone),
      }));
  }
}
