import { ToolError, type ToolContext } from './agent-tool';
import { AVAILABILITY_TOOL_LIMIT, GetAvailabilityTool } from './get-availability.tool';

import type { AvailabilityService } from '../../availability/availability.service';
import type { DoctorsRepository } from '../../doctors/doctors.repository';

const ctx: ToolContext = {
  principal: { userId: 'p1', role: 'PATIENT', clinicId: null },
  clinicId: 'c1',
  conversationId: 'cv1',
  locale: 'en',
  timeZone: 'Africa/Cairo',
};
const scoped = { userId: 'p1', role: 'PATIENT', clinicId: 'c1' };

const slot = (hm: string, available = true) => ({
  startsAt: `2026-12-13T${hm}:00+02:00`,
  endsAt: `2026-12-13T${hm}:30+02:00`,
  available,
});

function setup() {
  const availability = {
    search: jest.fn().mockResolvedValue({
      slots: [
        {
          doctor: { id: 'd2', nameEn: 'Dr. Omar', nameAr: 'د. عمر' },
          startsAt: '2026-12-13T16:00:00+02:00',
          endsAt: '2026-12-13T16:30:00+02:00',
        },
      ],
    }),
    forDoctor: jest.fn().mockResolvedValue({
      days: [
        {
          date: '2026-12-13',
          closed: false,
          slots: [
            slot('15'),
            slot('16', false),
            slot('17'),
            slot('18'),
            slot('19'),
            slot('20'),
            slot('21'),
            slot('22'),
            slot('23'),
          ],
        },
      ],
    }),
  };
  const doctors = {
    findAcceptingById: jest.fn().mockResolvedValue({
      id: 'd1',
      nameEn: 'Dr. Sara',
      nameAr: 'د. سارة',
    }),
  };
  const tool = new GetAvailabilityTool(
    availability as unknown as AvailabilityService,
    doctors as unknown as DoctorsRepository,
  );
  return { availability, doctors, tool };
}

describe('GetAvailabilityTool', () => {
  it('needs a doctorId or a specialty and validates date and time bounds', () => {
    const { argsSchema } = setup().tool;
    expect(argsSchema.safeParse({ specialty: 'dent' }).success).toBe(true);
    expect(argsSchema.safeParse({ doctorId: 'd1', date: '2026-12-13' }).success).toBe(true);
    expect(argsSchema.safeParse({}).success).toBe(false);
    expect(argsSchema.safeParse({ specialty: 'dent', date: '2026-02-30' }).success).toBe(false);
    expect(argsSchema.safeParse({ specialty: 'dent', after: '25:00' }).success).toBe(false);
    expect(
      argsSchema.safeParse({ specialty: 'dent', after: '18:00', before: '17:00' }).success,
    ).toBe(false);
    expect(argsSchema.safeParse({ specialty: 'dent', limit: 50 }).success).toBe(false);
  });

  it("searches a specialty inside the conversation's clinic, 6 slots at most", async () => {
    const { availability, tool } = setup();
    const result = await tool.run(ctx, {
      specialty: 'dent',
      date: '2026-12-13',
      after: '16:00',
      before: '18:00',
    });
    expect(availability.search).toHaveBeenCalledWith(scoped, {
      specialty: 'dent',
      date: '2026-12-13',
      after: '16:00',
      before: '18:00',
      limit: AVAILABILITY_TOOL_LIMIT,
    });
    expect(result).toEqual({
      data: {
        slots: [
          {
            doctorId: 'd2',
            doctorNameEn: 'Dr. Omar',
            doctorNameAr: 'د. عمر',
            startsAt: '2026-12-13T16:00:00+02:00',
            endsAt: '2026-12-13T16:30:00+02:00',
            when: {
              date: '2026-12-13',
              weekday: 'Sunday',
              day: 'December 13, 2026',
              time: '4:00 PM',
              label: 'Sunday, December 13, 2026, 4:00 PM',
            },
          },
        ],
      },
      summary: '1 free slot(s)',
    });
  });

  it("lists one doctor's free slots of the day, first 6, skipping taken ones", async () => {
    const { availability, doctors, tool } = setup();
    const { data } = await tool.run(ctx, { doctorId: 'd1' });
    expect(doctors.findAcceptingById).toHaveBeenCalledWith('d1', 'c1');
    expect(availability.forDoctor).toHaveBeenCalledWith(scoped, 'd1', {
      from: undefined,
      days: 1,
    });
    const slots = (data as { slots: { startsAt: string }[] }).slots;
    expect(slots.map((s) => s.startsAt.slice(11, 16))).toEqual([
      '15:00',
      '17:00',
      '18:00',
      '19:00',
      '20:00',
      '21:00',
    ]);
  });

  it("labels each slot in the patient's language so the model never computes a weekday", async () => {
    const { tool } = setup();
    const { data } = await tool.run({ ...ctx, locale: 'ar' }, { doctorId: 'd1' });
    const [first] = (data as { slots: { when: unknown }[] }).slots;
    expect(first?.when).toEqual({
      date: '2026-12-13',
      weekday: 'الأحد',
      day: '13 ديسمبر 2026',
      time: '3:00 م',
      label: 'الأحد 13 ديسمبر 2026، الساعة 3:00 م',
    });
  });

  it('applies after (inclusive) and before (exclusive) on clinic-local time', async () => {
    const { tool } = setup();
    const { data } = await tool.run(ctx, { doctorId: 'd1', after: '17:00', before: '19:00' });
    const slots = (data as { slots: { startsAt: string }[] }).slots;
    expect(slots.map((s) => s.startsAt.slice(11, 16))).toEqual(['17:00', '18:00']);
  });

  it('reports an unknown or other-clinic doctor as NOT_FOUND to the model', async () => {
    const { doctors, availability, tool } = setup();
    doctors.findAcceptingById.mockResolvedValueOnce(null);
    const error = await tool.run(ctx, { doctorId: 'd9' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).code).toBe('NOT_FOUND');
    expect(availability.forDoctor).not.toHaveBeenCalled();
  });
});
