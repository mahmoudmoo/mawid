import {
  ConflictException,
  GoneException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ErrorCode } from '@mawid/shared';

import { Clock } from '../common/time/clock';
import { AgentActionsService } from './agent-actions.service';

import type { BookingsService } from '../bookings/bookings.service';
import type { AgentRepository, PendingActionRecord } from './agent.repository';
import type { ToolContext } from './tools/agent-tool';

const NOW = new Date('2026-12-09T08:00:00Z');
const LATER = new Date('2026-12-09T08:10:00Z');
const SUN_16 = '2026-12-13T16:00:00+02:00';

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };
const ctx: ToolContext = {
  principal: patient,
  clinicId: 'c1',
  conversationId: 'cv1',
  locale: 'en',
  timeZone: 'Africa/Cairo',
};

const card = {
  doctor: {
    id: 'd1',
    nameEn: 'Dr. Sara',
    nameAr: 'د. سارة',
    specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
    feeEgp: 400,
  },
  startsAt: SUN_16,
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
  booking: null,
};

function action(overrides: Partial<PendingActionRecord> = {}): PendingActionRecord {
  return {
    id: 'act1',
    conversationId: 'cv1',
    patientId: 'p1',
    kind: 'BOOK',
    payload: { input: { doctorId: 'd1', startsAt: SUN_16 }, card },
    status: 'PENDING',
    expiresAt: LATER,
    ...overrides,
  };
}

const booking = { id: 'b1', code: 'MW-2001', source: 'AGENT' };

function setup(record: PendingActionRecord | null = action()) {
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const repo = {
    createPendingAction: jest.fn().mockResolvedValue(action()),
    findPendingAction: jest.fn().mockResolvedValue(record),
    transition: jest.fn().mockResolvedValue(true),
    expireStale: jest.fn().mockResolvedValue(2),
  };
  const bookings = {
    create: jest.fn().mockResolvedValue({ booking }),
    cancel: jest.fn().mockResolvedValue({ booking: { ...booking, status: 'CANCELLED' } }),
    reschedule: jest.fn().mockResolvedValue({ booking: { ...booking, id: 'b2' } }),
  };
  const service = new AgentActionsService(
    repo as unknown as AgentRepository,
    bookings as unknown as BookingsService,
    clock,
  );
  return { repo, bookings, service };
}

async function codeOf(promise: Promise<unknown>, type: new (...args: never[]) => Error) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(type);
  return (error as { getResponse(): { code?: string } }).getResponse().code;
}

describe('AgentActionsService', () => {
  describe('propose', () => {
    it('stores a PENDING action for the context patient that expires in 10 minutes', async () => {
      const { repo, bookings, service } = setup();
      const payload = { input: { doctorId: 'd1', startsAt: SUN_16 }, card };
      const result = await service.propose(ctx, { kind: 'BOOK', payload });
      expect(repo.createPendingAction).toHaveBeenCalledWith({
        conversationId: 'cv1',
        patientId: 'p1',
        kind: 'BOOK',
        payload,
        expiresAt: LATER,
      });
      expect(result).toEqual({
        id: 'act1',
        kind: 'BOOK',
        status: 'PENDING',
        expiresAt: LATER.toISOString(),
        ...card,
      });
      // Proposing never touches a booking.
      expect(bookings.create).not.toHaveBeenCalled();
    });
  });

  describe('confirm', () => {
    it('claims the action, then books as AGENT with the action id as idempotency key', async () => {
      const { repo, bookings, service } = setup();
      const result = await service.confirm(patient, 'act1');
      expect(repo.findPendingAction).toHaveBeenCalledWith('act1', 'p1');
      expect(repo.transition).toHaveBeenCalledWith('act1', 'PENDING', 'CONFIRMED', NOW);
      expect(bookings.create).toHaveBeenCalledWith(
        patient,
        'act1',
        { doctorId: 'd1', startsAt: SUN_16 },
        'AGENT',
      );
      expect(result.action.status).toBe('CONFIRMED');
      expect(result.booking).toBe(booking);
      expect(repo.transition).toHaveBeenCalledTimes(1);
    });

    it("cancels the patient's booking for a CANCEL action", async () => {
      const { bookings, service } = setup(
        action({ kind: 'CANCEL', payload: { input: { bookingId: 'b1' }, card } }),
      );
      const result = await service.confirm(patient, 'act1');
      expect(bookings.cancel).toHaveBeenCalledWith(patient, 'b1');
      expect(result.booking.status).toBe('CANCELLED');
    });

    it('moves the booking as AGENT for a RESCHEDULE action', async () => {
      const { bookings, service } = setup(
        action({
          kind: 'RESCHEDULE',
          payload: { input: { bookingId: 'b1', startsAt: SUN_16 }, card },
        }),
      );
      const result = await service.confirm(patient, 'act1');
      expect(bookings.reschedule).toHaveBeenCalledWith(
        patient,
        'b1',
        { startsAt: SUN_16 },
        'AGENT',
      );
      expect(result.booking.id).toBe('b2');
    });

    it("404 for another patient's (or an unknown) action", async () => {
      const { bookings, service } = setup(null);
      await expect(service.confirm(patient, 'act1')).rejects.toBeInstanceOf(NotFoundException);
      expect(bookings.create).not.toHaveBeenCalled();
    });

    it('410 ACTION_EXPIRED past the expiry, recording it as EXPIRED', async () => {
      const { repo, bookings, service } = setup(action({ expiresAt: NOW }));
      expect(await codeOf(service.confirm(patient, 'act1'), GoneException)).toBe(
        ErrorCode.ACTION_EXPIRED,
      );
      expect(repo.transition).toHaveBeenCalledWith('act1', 'PENDING', 'EXPIRED');
      expect(bookings.create).not.toHaveBeenCalled();
    });

    it('410 for an action the cron already expired', async () => {
      const { service } = setup(action({ status: 'EXPIRED' }));
      expect(await codeOf(service.confirm(patient, 'act1'), GoneException)).toBe(
        ErrorCode.ACTION_EXPIRED,
      );
    });

    it.each(['CONFIRMED', 'DISMISSED', 'FAILED'] as const)(
      '409 ACTION_ALREADY_RESOLVED for a %s action',
      async (status) => {
        const { bookings, service } = setup(action({ status }));
        expect(await codeOf(service.confirm(patient, 'act1'), ConflictException)).toBe(
          ErrorCode.ACTION_ALREADY_RESOLVED,
        );
        expect(bookings.create).not.toHaveBeenCalled();
      },
    );

    it('409 when a concurrent confirm claimed it first; the loser executes nothing', async () => {
      const { repo, bookings, service } = setup();
      repo.transition.mockResolvedValueOnce(false);
      repo.findPendingAction
        .mockResolvedValueOnce(action())
        .mockResolvedValueOnce(action({ status: 'CONFIRMED' }));
      expect(await codeOf(service.confirm(patient, 'act1'), ConflictException)).toBe(
        ErrorCode.ACTION_ALREADY_RESOLVED,
      );
      expect(bookings.create).not.toHaveBeenCalled();
    });

    it('409 even if the re-read still looks open after a lost claim', async () => {
      const { repo, service } = setup();
      repo.transition.mockResolvedValueOnce(false);
      expect(await codeOf(service.confirm(patient, 'act1'), ConflictException)).toBe(
        ErrorCode.ACTION_ALREADY_RESOLVED,
      );
    });

    it('a 4xx from the booking (SLOT_TAKEN) is final: the action becomes FAILED', async () => {
      const { repo, bookings, service } = setup();
      const taken = new ConflictException({ code: ErrorCode.SLOT_TAKEN, message: 'taken' });
      bookings.create.mockRejectedValueOnce(taken);
      await expect(service.confirm(patient, 'act1')).rejects.toBe(taken);
      expect(repo.transition).toHaveBeenLastCalledWith('act1', 'CONFIRMED', 'FAILED');
    });

    it('a transient error (SERVICE_BUSY) puts the action back to PENDING for a retry', async () => {
      const { repo, bookings, service } = setup();
      const busy = new ServiceUnavailableException({ code: ErrorCode.SERVICE_BUSY });
      bookings.create.mockRejectedValueOnce(busy);
      await expect(service.confirm(patient, 'act1')).rejects.toBe(busy);
      expect(repo.transition).toHaveBeenLastCalledWith('act1', 'CONFIRMED', 'PENDING');
    });

    it('refuses to act on a malformed stored payload', async () => {
      const { bookings, service } = setup(action({ payload: { input: { doctorId: 'd1' } } }));
      await expect(service.confirm(patient, 'act1')).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      expect(bookings.create).not.toHaveBeenCalled();
    });
  });

  describe('dismiss', () => {
    it('marks the action DISMISSED', async () => {
      const { repo, service } = setup();
      const result = await service.dismiss(patient, 'act1');
      expect(repo.transition).toHaveBeenCalledWith('act1', 'PENDING', 'DISMISSED', NOW);
      expect(result.action.status).toBe('DISMISSED');
    });

    it('404 / 410 / 409 like confirm', async () => {
      await expect(setup(null).service.dismiss(patient, 'x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        setup(action({ expiresAt: NOW })).service.dismiss(patient, 'act1'),
      ).rejects.toBeInstanceOf(GoneException);
      await expect(
        setup(action({ status: 'CONFIRMED' })).service.dismiss(patient, 'act1'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('409 when it lost a race', async () => {
      const { repo, service } = setup();
      repo.transition.mockResolvedValueOnce(false);
      await expect(service.dismiss(patient, 'act1')).rejects.toBeInstanceOf(ConflictException);
    });
  });

  it('expireStale expires as of now and returns the count', async () => {
    const { repo, service } = setup();
    await expect(service.expireStale()).resolves.toBe(2);
    expect(repo.expireStale).toHaveBeenCalledWith(NOW);
  });
});
