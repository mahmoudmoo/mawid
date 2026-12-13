import { LIST_MY_BOOKINGS_LIMIT, ListMyBookingsTool } from './list-my-bookings.tool';

import type { BookingsService } from '../../bookings/bookings.service';
import type { ToolContext } from './agent-tool';

const ctx: ToolContext = {
  principal: { userId: 'p1', role: 'PATIENT', clinicId: null },
  clinicId: 'c1',
  conversationId: 'cv1',
  locale: 'en',
  timeZone: 'Africa/Cairo',
};

const booking = (id: string) => ({
  id,
  code: 'MW-2001',
  status: 'CONFIRMED',
  source: 'APP',
  startsAt: '2026-12-13T16:00:00+02:00',
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
  doctor: {
    id: 'd1',
    nameEn: 'Dr. Sara',
    nameAr: 'د. سارة',
    specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
    feeEgp: 400,
  },
  cancelledAt: null,
  rescheduledFromId: null,
  rescheduledTo: null,
  needsReschedule: false,
});

function setup(list = [booking('b1')]) {
  const bookings = {
    listMine: jest.fn().mockResolvedValue({ bookings: list }),
    create: jest.fn(),
    cancel: jest.fn(),
    reschedule: jest.fn(),
  };
  return { bookings, tool: new ListMyBookingsTool(bookings as unknown as BookingsService) };
}

describe('ListMyBookingsTool', () => {
  it('accepts upcoming/past only and no patient id', () => {
    const { tool } = setup();
    expect(tool.argsSchema.safeParse({}).success).toBe(true);
    expect(tool.argsSchema.safeParse({ status: 'past' }).success).toBe(true);
    expect(tool.argsSchema.safeParse({ status: 'all' }).success).toBe(false);
    expect(tool.argsSchema.safeParse({ patientId: 'p2' }).success).toBe(false);
  });

  it("lists the context patient's own upcoming bookings by default, read-only", async () => {
    const { bookings, tool } = setup();
    const result = await tool.run(ctx, {});
    expect(bookings.listMine).toHaveBeenCalledWith(ctx.principal, { status: 'upcoming' });
    expect(result.data).toEqual({
      bookings: [
        {
          id: 'b1',
          code: 'MW-2001',
          status: 'CONFIRMED',
          startsAt: '2026-12-13T16:00:00+02:00',
          endsAt: '2026-12-13T16:30:00+02:00',
          when: {
            date: '2026-12-13',
            weekday: 'Sunday',
            day: 'December 13, 2026',
            time: '4:00 PM',
            label: 'Sunday, December 13, 2026, 4:00 PM',
          },
          doctor: { id: 'd1', nameEn: 'Dr. Sara', nameAr: 'د. سارة', specialty: 'dent' },
          needsReschedule: false,
        },
      ],
    });
    expect(result.summary).toBe('1 upcoming booking(s)');
    expect(bookings.create).not.toHaveBeenCalled();
    expect(bookings.cancel).not.toHaveBeenCalled();
    expect(bookings.reschedule).not.toHaveBeenCalled();
  });

  it('labels the reported bug in Arabic: 17 Dec 2026, 5:00 PM Cairo is a Thursday', async () => {
    const thursday = {
      ...booking('b1'),
      startsAt: '2026-12-17T17:00:00+02:00',
      endsAt: '2026-12-17T17:30:00+02:00',
    };
    const { tool } = setup([thursday]);
    const result = await tool.run({ ...ctx, locale: 'ar' }, {});
    const [first] = (result.data as { bookings: { when: unknown }[] }).bookings;
    expect(first?.when).toEqual({
      date: '2026-12-17',
      weekday: 'الخميس',
      day: '17 ديسمبر 2026',
      time: '5:00 م',
      label: 'الخميس 17 ديسمبر 2026، الساعة 5:00 م',
    });
  });

  it(`passes "past" through and caps the list at ${LIST_MY_BOOKINGS_LIMIT}`, async () => {
    const many = Array.from({ length: LIST_MY_BOOKINGS_LIMIT + 2 }, (_, i) => booking(`b${i}`));
    const { bookings, tool } = setup(many);
    const result = await tool.run(ctx, { status: 'past' });
    expect(bookings.listMine).toHaveBeenCalledWith(ctx.principal, { status: 'past' });
    expect((result.data as { bookings: unknown[] }).bookings).toHaveLength(LIST_MY_BOOKINGS_LIMIT);
  });
});
