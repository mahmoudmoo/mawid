import { ConflictException, NotFoundException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { ToolError, type ToolContext } from './agent-tool';
import { CONFIRM_NOTE } from './confirm-note';
import { ProposeBookingTool } from './propose-booking.tool';
import { ProposeCancelTool } from './propose-cancel.tool';
import { ProposeRescheduleTool } from './propose-reschedule.tool';

import type { BookingsService } from '../../bookings/bookings.service';
import type { DoctorsRepository } from '../../doctors/doctors.repository';
import type { AgentActionsService } from '../agent-actions.service';

const ctx: ToolContext = {
  principal: { userId: 'p1', role: 'PATIENT', clinicId: null },
  clinicId: 'c1',
  conversationId: 'cv1',
  locale: 'en',
  timeZone: 'Africa/Cairo',
};
const SUN_16 = '2026-12-13T16:00:00+02:00';
const SUN_17 = '2026-12-13T17:00:00+02:00';
const specialty = { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' };
const cardDoctor = { id: 'd1', nameEn: 'Dr. Sara', nameAr: 'د. سارة', specialty, feeEgp: 400 };
const booking = {
  id: 'b1',
  code: 'MW-2001',
  status: 'CONFIRMED',
  startsAt: SUN_16,
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
  doctor: cardDoctor,
};

function setup() {
  const bookings = {
    previewCreate: jest.fn().mockResolvedValue({
      doctorId: 'd1',
      startsAt: SUN_16,
      endsAt: '2026-12-13T16:30:00+02:00',
      timeZone: 'Africa/Cairo',
    }),
    previewCancel: jest.fn().mockResolvedValue(booking),
    previewReschedule: jest.fn().mockResolvedValue({
      booking,
      to: {
        doctorId: 'd1',
        startsAt: SUN_17,
        endsAt: '2026-12-13T17:30:00+02:00',
        timeZone: 'Africa/Cairo',
      },
    }),
    // The real writers: a propose tool must never reach them.
    create: jest.fn(),
    cancel: jest.fn(),
    reschedule: jest.fn(),
  };
  const doctors = {
    findAcceptingById: jest.fn().mockResolvedValue({ ...cardDoctor, bioEn: 'bio', bioAr: 'bio' }),
  };
  const actions = {
    // The stored action echoes its card, as AgentActionsService.propose does.
    propose: jest.fn((_ctx: ToolContext, { payload }: { payload: { card: object } }) =>
      Promise.resolve({ id: 'act1', status: 'PENDING', ...payload.card }),
    ),
    confirm: jest.fn(),
  };
  const deps = {
    bookings: bookings as unknown as BookingsService,
    actions: actions as unknown as AgentActionsService,
  };
  return {
    bookings,
    doctors,
    actions,
    book: new ProposeBookingTool(
      doctors as unknown as DoctorsRepository,
      deps.bookings,
      deps.actions,
    ),
    cancel: new ProposeCancelTool(deps.bookings, deps.actions),
    reschedule: new ProposeRescheduleTool(deps.bookings, deps.actions),
  };
}

function expectNoBookingChange(mocks: ReturnType<typeof setup>) {
  expect(mocks.bookings.create).not.toHaveBeenCalled();
  expect(mocks.bookings.cancel).not.toHaveBeenCalled();
  expect(mocks.bookings.reschedule).not.toHaveBeenCalled();
  expect(mocks.actions.confirm).not.toHaveBeenCalled();
}

describe('propose tools', () => {
  describe('propose_booking', () => {
    it('validates arguments', () => {
      const { book } = setup();
      expect(book.argsSchema.safeParse({ doctorId: 'd1', startsAt: SUN_16 }).success).toBe(true);
      expect(book.argsSchema.safeParse({ doctorId: 'd1', startsAt: 'tomorrow 4pm' }).success).toBe(
        false,
      );
      expect(book.argsSchema.safeParse({ startsAt: SUN_16 }).success).toBe(false);
      expect(
        book.argsSchema.safeParse({ doctorId: 'd1', startsAt: SUN_16, confirm: true }).success,
      ).toBe(false);
    });

    it('re-checks the slot and creates a pending BOOK action only', async () => {
      const mocks = setup();
      const result = await mocks.book.run(ctx, { doctorId: 'd1', startsAt: SUN_16 });
      expect(mocks.doctors.findAcceptingById).toHaveBeenCalledWith('d1', 'c1');
      expect(mocks.bookings.previewCreate).toHaveBeenCalledWith({
        doctorId: 'd1',
        startsAt: SUN_16,
      });
      expect(mocks.actions.propose).toHaveBeenCalledWith(ctx, {
        kind: 'BOOK',
        payload: {
          input: { doctorId: 'd1', startsAt: SUN_16 },
          card: {
            doctor: cardDoctor,
            startsAt: SUN_16,
            endsAt: '2026-12-13T16:30:00+02:00',
            timeZone: 'Africa/Cairo',
            booking: null,
          },
        },
      });
      expect(result).toMatchObject({
        data: {
          action: { id: 'act1', status: 'PENDING', startsAt: SUN_16 },
          when: {
            date: '2026-12-13',
            weekday: 'Sunday',
            day: 'December 13, 2026',
            time: '4:00 PM',
            label: 'Sunday, December 13, 2026, 4:00 PM',
          },
          note: CONFIRM_NOTE,
        },
        summary: 'pending BOOK act1',
      });
      expectNoBookingChange(mocks);
    });

    it("a doctor outside the conversation's clinic is NOT_FOUND, nothing proposed", async () => {
      const mocks = setup();
      mocks.doctors.findAcceptingById.mockResolvedValueOnce(null);
      await expect(mocks.book.run(ctx, { doctorId: 'd9', startsAt: SUN_16 })).rejects.toEqual(
        new ToolError('NOT_FOUND', 'No bookable doctor with this id.'),
      );
      expect(mocks.actions.propose).not.toHaveBeenCalled();
    });

    it('a slot that is no longer free is reported, nothing proposed', async () => {
      const mocks = setup();
      mocks.bookings.previewCreate.mockRejectedValueOnce(
        new ConflictException({ code: ErrorCode.SLOT_TAKEN }),
      );
      await expect(
        mocks.book.run(ctx, { doctorId: 'd1', startsAt: SUN_16 }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(mocks.actions.propose).not.toHaveBeenCalled();
    });
  });

  describe('propose_cancel', () => {
    it('validates arguments', () => {
      const { cancel } = setup();
      expect(cancel.argsSchema.safeParse({ bookingId: 'b1' }).success).toBe(true);
      expect(cancel.argsSchema.safeParse({ bookingId: '' }).success).toBe(false);
      expect(cancel.argsSchema.safeParse({ bookingId: 'b1', patientId: 'p2' }).success).toBe(false);
    });

    it("creates a pending CANCEL for the patient's own booking only", async () => {
      const mocks = setup();
      const result = await mocks.cancel.run(ctx, { bookingId: 'b1' });
      expect(mocks.bookings.previewCancel).toHaveBeenCalledWith(ctx.principal, 'b1');
      expect(mocks.actions.propose).toHaveBeenCalledWith(ctx, {
        kind: 'CANCEL',
        payload: {
          input: { bookingId: 'b1' },
          card: {
            doctor: cardDoctor,
            startsAt: SUN_16,
            endsAt: '2026-12-13T16:30:00+02:00',
            timeZone: 'Africa/Cairo',
            booking: { id: 'b1', code: 'MW-2001', startsAt: SUN_16 },
          },
        },
      });
      expect(result.summary).toBe('pending CANCEL act1');
      expect(result.data).toMatchObject({
        when: { label: 'Sunday, December 13, 2026, 4:00 PM' },
        bookingWhen: { label: 'Sunday, December 13, 2026, 4:00 PM' },
        note: CONFIRM_NOTE,
      });
      expectNoBookingChange(mocks);
    });

    it("someone else's booking fails as not found, nothing proposed", async () => {
      const mocks = setup();
      mocks.bookings.previewCancel.mockRejectedValueOnce(
        new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Booking not found' }),
      );
      await expect(mocks.cancel.run(ctx, { bookingId: 'b9' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mocks.actions.propose).not.toHaveBeenCalled();
    });
  });

  describe('propose_reschedule', () => {
    it('validates arguments', () => {
      const { reschedule } = setup();
      expect(reschedule.argsSchema.safeParse({ bookingId: 'b1', startsAt: SUN_17 }).success).toBe(
        true,
      );
      expect(reschedule.argsSchema.safeParse({ bookingId: 'b1' }).success).toBe(false);
    });

    it('creates a pending RESCHEDULE with the new slot on the card', async () => {
      const mocks = setup();
      const result = await mocks.reschedule.run(ctx, { bookingId: 'b1', startsAt: SUN_17 });
      expect(mocks.bookings.previewReschedule).toHaveBeenCalledWith(ctx.principal, 'b1', {
        startsAt: SUN_17,
      });
      expect(mocks.actions.propose).toHaveBeenCalledWith(ctx, {
        kind: 'RESCHEDULE',
        payload: {
          input: { bookingId: 'b1', startsAt: SUN_17 },
          card: {
            doctor: cardDoctor,
            startsAt: SUN_17,
            endsAt: '2026-12-13T17:30:00+02:00',
            timeZone: 'Africa/Cairo',
            booking: { id: 'b1', code: 'MW-2001', startsAt: SUN_16 },
          },
        },
      });
      expect(result.summary).toBe('pending RESCHEDULE act1');
      expect(result.data).toMatchObject({
        when: { weekday: 'Sunday', time: '5:00 PM' },
        bookingWhen: { weekday: 'Sunday', time: '4:00 PM' },
      });
      expectNoBookingChange(mocks);
    });
  });
});

describe('proposal time words in Arabic', () => {
  it("labels the proposed and the current time in the patient's language", async () => {
    const mocks = setup();
    const result = await mocks.reschedule.run(
      { ...ctx, locale: 'ar' },
      { bookingId: 'b1', startsAt: SUN_17 },
    );
    expect(result.data).toMatchObject({
      when: { weekday: 'الأحد', label: 'الأحد 13 ديسمبر 2026، الساعة 5:00 م' },
      bookingWhen: { time: '4:00 م' },
    });
  });
});
