import { Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { Clock } from '../../common/time/clock';
import { AgentActionsService } from '../agent-actions.service';
import { ToolError, type ToolContext } from './agent-tool';
import { AgentToolRegistry, ToolErrorCode } from './agent-tool.registry';
import { GetAvailabilityTool } from './get-availability.tool';
import { ListMyBookingsTool } from './list-my-bookings.tool';
import { ProposeBookingTool } from './propose-booking.tool';
import { ProposeCancelTool } from './propose-cancel.tool';
import { ProposeRescheduleTool } from './propose-reschedule.tool';
import { SearchDoctorsTool } from './search-doctors.tool';

import type { AvailabilityService } from '../../availability/availability.service';
import type { BookingsService } from '../../bookings/bookings.service';
import type { DoctorsRepository } from '../../doctors/doctors.repository';
import type { AgentRepository } from '../agent.repository';

const ctx: ToolContext = {
  principal: { userId: 'p1', role: 'PATIENT', clinicId: null },
  clinicId: 'c1',
  conversationId: 'cv1',
  locale: 'en',
  timeZone: 'Africa/Cairo',
};
const SUN_16 = '2026-12-13T16:00:00+02:00';
const doctor = {
  id: 'd1',
  nameEn: 'Dr. Sara',
  nameAr: 'د. سارة',
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  feeEgp: 400,
  visitMinutes: 30,
  ratingAvg: 5,
  ratingCount: 1,
};
const booking = {
  id: 'b1',
  code: 'MW-2001',
  status: 'CONFIRMED',
  startsAt: SUN_16,
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
  doctor,
  needsReschedule: false,
};
const preview = {
  doctorId: 'd1',
  startsAt: SUN_16,
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
};

/** The real tools and actions service over mocked data sources. */
function setup() {
  const repo = {
    recordToolCall: jest.fn().mockResolvedValue(undefined),
    createPendingAction: jest.fn().mockImplementation((data: { kind: string; payload: object }) =>
      Promise.resolve({
        id: 'act1',
        conversationId: 'cv1',
        patientId: 'p1',
        status: 'PENDING',
        expiresAt: new Date('2026-12-09T08:10:00Z'),
        ...data,
      }),
    ),
    transition: jest.fn(),
  };
  const bookings = {
    listMine: jest.fn().mockResolvedValue({ bookings: [booking] }),
    previewCreate: jest.fn().mockResolvedValue(preview),
    previewCancel: jest.fn().mockResolvedValue(booking),
    previewReschedule: jest.fn().mockResolvedValue({ booking, to: preview }),
    create: jest.fn(),
    cancel: jest.fn(),
    reschedule: jest.fn(),
  };
  const doctors = {
    listAccepting: jest.fn().mockResolvedValue([doctor]),
    findAcceptingById: jest.fn().mockResolvedValue(doctor),
  };
  const availability = {
    search: jest.fn().mockResolvedValue({ slots: [] }),
    forDoctor: jest.fn().mockResolvedValue({ days: [] }),
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-09T08:00:00Z'));
  const actions = new AgentActionsService(
    repo as unknown as AgentRepository,
    bookings as unknown as BookingsService,
    clock,
  );
  const confirm = jest.spyOn(actions, 'confirm');
  const dismiss = jest.spyOn(actions, 'dismiss');
  const b = bookings as unknown as BookingsService;
  const d = doctors as unknown as DoctorsRepository;
  const registry = new AgentToolRegistry(
    new SearchDoctorsTool(d),
    new GetAvailabilityTool(availability as unknown as AvailabilityService, d),
    new ListMyBookingsTool(b),
    new ProposeBookingTool(d, b, actions),
    new ProposeCancelTool(b, actions),
    new ProposeRescheduleTool(b, actions),
    repo as unknown as AgentRepository,
  );
  return { repo, bookings, doctors, availability, confirm, dismiss, registry };
}

describe('AgentToolRegistry', () => {
  let logError: jest.SpyInstance;
  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('declares exactly the six allow-listed tools (names and descriptions pinned)', () => {
    const definitions = setup().registry.definitions();
    expect(
      definitions.map(({ name, kind, description }) => ({ name, kind, description })),
    ).toMatchSnapshot();
    for (const definition of definitions) {
      expect(definition.parameters).toMatchObject({ type: 'object' });
    }
  });

  it('has no tool that confirms, dismisses or writes a booking (Standards §10)', () => {
    const definitions = setup().registry.definitions();
    for (const { name, kind } of definitions) {
      expect(name).not.toMatch(/confirm|dismiss|^book|^cancel|^reschedule|create|delete/);
      expect(['read', 'propose']).toContain(kind);
    }
  });

  it('runs every tool, including all propose tools, without changing a booking', async () => {
    const mocks = setup();
    const calls: [string, object][] = [
      ['search_doctors', { specialty: 'dent' }],
      ['get_availability', { specialty: 'dent' }],
      ['list_my_bookings', {}],
      ['propose_booking', { doctorId: 'd1', startsAt: SUN_16 }],
      ['propose_cancel', { bookingId: 'b1' }],
      ['propose_reschedule', { bookingId: 'b1', startsAt: SUN_16 }],
    ];
    for (const [name, args] of calls) {
      const outcome = await mocks.registry.execute(ctx, name, args);
      expect(outcome).toMatchObject({ ok: true });
    }
    expect(mocks.repo.createPendingAction).toHaveBeenCalledTimes(3);
    expect(mocks.bookings.create).not.toHaveBeenCalled();
    expect(mocks.bookings.cancel).not.toHaveBeenCalled();
    expect(mocks.bookings.reschedule).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.dismiss).not.toHaveBeenCalled();
    expect(mocks.repo.transition).not.toHaveBeenCalled();
  });

  it('audits a successful call with its validated arguments and latency', async () => {
    const { repo, registry } = setup();
    const outcome = await registry.execute(ctx, 'search_doctors', { name: '  Sara  ' });
    expect(outcome).toEqual({ ok: true, data: { doctors: [doctor] } });
    expect(repo.recordToolCall).toHaveBeenCalledWith({
      conversationId: 'cv1',
      messageId: null,
      name: 'search_doctors',
      args: { name: 'Sara' },
      ok: true,
      resultSummary: '1 doctor(s) found',
      latencyMs: expect.any(Number) as number,
    });
    const [[call]] = repo.recordToolCall.mock.calls as [[{ latencyMs: number }]];
    expect(Number.isInteger(call.latencyMs) && call.latencyMs >= 0).toBe(true);
  });

  it('run() also returns the validated args and summary, and links the audit to the message', async () => {
    const { repo, registry } = setup();
    const run = await registry.run({ ...ctx, messageId: 'm1' }, 'search_doctors', {
      name: '  Sara  ',
    });
    expect(run).toEqual({
      outcome: { ok: true, data: { doctors: [doctor] } },
      args: { name: 'Sara' },
      summary: '1 doctor(s) found',
    });
    expect(repo.recordToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: 'm1', name: 'search_doctors' }),
    );
  });

  it('an unknown tool is a structured error for the model, and is audited', async () => {
    const { repo, registry } = setup();
    const outcome = await registry.execute(ctx, 'confirm_action', { id: 'act1' });
    expect(outcome).toEqual({
      ok: false,
      error: {
        code: ToolErrorCode.UNKNOWN_TOOL,
        message: 'There is no tool named "confirm_action".',
      },
    });
    expect(repo.recordToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'confirm_action', args: {}, ok: false }),
    );
  });

  it('invalid arguments are rejected (not fixed) with per-field details; nothing runs', async () => {
    const { repo, doctors, registry } = setup();
    const outcome = await registry.execute(ctx, 'propose_booking', {
      doctorId: 'd1',
      startsAt: 'tomorrow',
    });
    expect(outcome).toMatchObject({
      ok: false,
      error: {
        code: ToolErrorCode.INVALID_ARGUMENTS,
        details: [{ path: 'startsAt' }],
      },
    });
    expect(doctors.findAcceptingById).not.toHaveBeenCalled();
    expect(repo.recordToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ args: {}, ok: false, resultSummary: 'invalid arguments' }),
    );
  });

  it('passes a ToolError and a 4xx domain error to the model as their codes', async () => {
    const { doctors, bookings, registry } = setup();
    doctors.findAcceptingById.mockResolvedValueOnce(null);
    await expect(
      registry.execute(ctx, 'propose_booking', { doctorId: 'd9', startsAt: SUN_16 }),
    ).resolves.toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'No bookable doctor with this id.' },
    });

    bookings.previewCancel.mockRejectedValueOnce(
      new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Booking not found' }),
    );
    await expect(registry.execute(ctx, 'propose_cancel', { bookingId: 'b9' })).resolves.toEqual({
      ok: false,
      error: { code: ErrorCode.NOT_FOUND, message: 'Booking not found' },
    });

    bookings.previewCancel.mockRejectedValueOnce(new NotFoundException());
    await expect(registry.execute(ctx, 'propose_cancel', { bookingId: 'b9' })).resolves.toEqual({
      ok: false,
      error: { code: ErrorCode.BAD_REQUEST, message: 'Not Found' },
    });
  });

  it('hides unexpected failures behind a generic error and logs them', async () => {
    const { bookings, registry } = setup();
    bookings.listMine.mockRejectedValueOnce(new Error('connection reset: SELECT * FROM "User"'));
    const outcome = await registry.execute(ctx, 'list_my_bookings', {});
    expect(outcome).toEqual({
      ok: false,
      error: { code: ErrorCode.INTERNAL_ERROR, message: 'The tool failed. Try again later.' },
    });
    expect(logError).toHaveBeenCalled();

    bookings.listMine.mockRejectedValueOnce(new ServiceUnavailableException());
    await expect(registry.execute(ctx, 'list_my_bookings', {})).resolves.toMatchObject({
      error: { code: ErrorCode.INTERNAL_ERROR },
    });
  });

  it('still answers the model when the audit row cannot be written', async () => {
    const { repo, registry } = setup();
    repo.recordToolCall.mockRejectedValueOnce(new Error('db down'));
    await expect(registry.execute(ctx, 'list_my_bookings', {})).resolves.toMatchObject({
      ok: true,
    });
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ tool: 'list_my_bookings' }),
      'Could not record agent tool call',
    );
  });

  it('is a ToolError by name', () => {
    expect(new ToolError('X', 'y').name).toBe('ToolError');
  });
});
