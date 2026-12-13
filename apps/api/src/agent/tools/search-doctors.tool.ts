import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { DoctorsRepository } from '../../doctors/doctors.repository';

import type { AgentTool, ToolContext, ToolSuccess } from './agent-tool';

/** Enough to choose from; more would only cost tokens. */
export const SEARCH_DOCTORS_LIMIT = 10;

const ArgsSchema = z
  .object({
    specialty: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,31}$/)
      .optional()
      .describe('Specialty key, e.g. "dent", "derm", "peds".'),
    name: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .optional()
      .describe('Part of the doctor name, in English or Arabic.'),
  })
  .strict();

/**
 * `search_doctors` (read): bookable doctors of the conversation's clinic. Returns public fields
 * only. Bios are left out on purpose: they are free text written by clinic staff, the most
 * likely carrier of injected instructions, and the agent does not need them to book.
 */
@Injectable()
export class SearchDoctorsTool implements AgentTool<typeof ArgsSchema> {
  readonly name = 'search_doctors';
  readonly description =
    'Find bookable doctors by specialty key and/or part of their name (English or Arabic).';
  readonly kind = 'read' as const;
  readonly argsSchema = ArgsSchema;

  constructor(private readonly doctors: DoctorsRepository) {}

  async run(ctx: ToolContext, args: z.output<typeof ArgsSchema>): Promise<ToolSuccess> {
    const records = await this.doctors.listAccepting({
      clinicId: ctx.clinicId,
      specialtyKey: args.specialty,
      name: args.name,
    });
    const doctors = records.slice(0, SEARCH_DOCTORS_LIMIT).map((doctor) => ({
      id: doctor.id,
      nameEn: doctor.nameEn,
      nameAr: doctor.nameAr,
      specialty: doctor.specialty,
      feeEgp: doctor.feeEgp,
      visitMinutes: doctor.visitMinutes,
      ratingAvg: doctor.ratingAvg,
      ratingCount: doctor.ratingCount,
    }));
    return { data: { doctors }, summary: `${doctors.length} doctor(s) found` };
  }
}
