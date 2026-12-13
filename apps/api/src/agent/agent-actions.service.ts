import {
  ConflictException,
  GoneException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import {
  type AgentAction,
  type AgentActionResponse,
  type Booking,
  type ConfirmAgentActionResponse,
  ErrorCode,
  PENDING_ACTION_TTL_MINUTES,
} from '@mawid/shared';

import { BookingsService } from '../bookings/bookings.service';
import { Clock } from '../common/time/clock';
import { AgentRepository, type PendingActionRecord } from './agent.repository';
import { PendingPayloadSchemas, type PendingProposal } from './pending-action.payload';

import type { AuthPrincipal } from '../auth/principal';
import type { ToolContext } from './tools/agent-tool';

const MINUTE_MS = 60_000;

const notFound = () =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Action not found' });
const expired = () =>
  new GoneException({
    code: ErrorCode.ACTION_EXPIRED,
    message: 'This suggestion expired. Ask the assistant again.',
  });
const alreadyResolved = () =>
  new ConflictException({
    code: ErrorCode.ACTION_ALREADY_RESOLVED,
    message: 'This suggestion was already handled.',
  });

/** The stored payload, re-validated against the schema of its kind. */
function proposalOf(record: PendingActionRecord): PendingProposal {
  const result = PendingPayloadSchemas[record.kind].safeParse(record.payload);
  if (!result.success) {
    // Only this service writes payloads, so this is a bug or tampering: refuse to act on it.
    throw new InternalServerErrorException({
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Unreadable action',
    });
  }
  return { kind: record.kind, payload: result.data } as PendingProposal;
}

/** The confirm card of a stored action (its payload re-validated). */
export function toAgentAction(record: PendingActionRecord): AgentAction {
  const { payload } = proposalOf(record);
  return {
    id: record.id,
    kind: record.kind,
    status: record.status,
    expiresAt: record.expiresAt.toISOString(),
    ...payload.card,
  };
}

/**
 * Agent proposals and the patient's answer to them — the human-in-the-loop gate of ADR 0007.
 *
 * Threat: a model can be talked into anything (prompt injection in a message or a doctor bio, or
 * plain hallucination). So the model may only {@link propose} a change; the change happens only
 * in {@link confirm}, which is reachable solely from `POST /agent/actions/:id/confirm` with the
 * patient's own session. No tool calls `confirm`, and the registry test pins that down.
 */
@Injectable()
export class AgentActionsService {
  constructor(
    private readonly repo: AgentRepository,
    private readonly bookings: BookingsService,
    private readonly clock: Clock,
  ) {}

  /**
   * Stores a proposal as a PENDING action that expires in 10 minutes and returns its confirm
   * card. Writes nothing else: no booking is created, cancelled or moved here.
   */
  async propose(ctx: ToolContext, proposal: PendingProposal): Promise<AgentAction> {
    const record = await this.repo.createPendingAction({
      conversationId: ctx.conversationId,
      patientId: ctx.principal.userId,
      kind: proposal.kind,
      payload: proposal.payload,
      expiresAt: new Date(this.clock.now().getTime() + PENDING_ACTION_TTL_MINUTES * MINUTE_MS),
    });
    return toAgentAction(record);
  }

  /**
   * Executes the patient's own pending action through the same booking service as the app, so
   * every integrity rule (slot re-check, exclusion constraint, cancel window) applies unchanged.
   *
   * The action is claimed first (PENDING → CONFIRMED in one conditional update), so two
   * concurrent confirms can never both execute. Then:
   * - a 4xx from the booking service (`SLOT_TAKEN`, `TOO_LATE_TO_CANCEL`, …) is final → FAILED;
   * - anything else (`SERVICE_BUSY`, a lost connection) is transient → back to PENDING, so the
   *   patient can tap again. A BOOK uses the action id as its idempotency key, so a retry after a
   *   booking that did commit returns that booking instead of creating a second one.
   *
   * @throws NotFoundException not the patient's action (another patient's is 404, not 403).
   * @throws GoneException `ACTION_EXPIRED` after 10 minutes.
   * @throws ConflictException `ACTION_ALREADY_RESOLVED`, or the booking service's own 409s.
   */
  async confirm(principal: AuthPrincipal, id: string): Promise<ConfirmAgentActionResponse> {
    const record = await this.load(principal, id);
    const now = this.clock.now();
    await this.assertOpen(record, now);
    if (!(await this.repo.transition(record.id, 'PENDING', 'CONFIRMED', now))) {
      // Lost a race with another confirm/dismiss, or it expired in between: report which.
      await this.assertOpen(await this.load(principal, id), now);
      throw alreadyResolved();
    }

    let booking: Booking;
    try {
      booking = await this.execute(principal, record);
    } catch (error) {
      const final = error instanceof HttpException && error.getStatus() < 500;
      await this.repo.transition(record.id, 'CONFIRMED', final ? 'FAILED' : 'PENDING');
      throw error;
    }
    return { action: toAgentAction({ ...record, status: 'CONFIRMED' }), booking };
  }

  /**
   * The patient said no: marks the action DISMISSED. Same ownership and state rules as confirm.
   *
   * @throws NotFoundException / GoneException / ConflictException as {@link confirm}.
   */
  async dismiss(principal: AuthPrincipal, id: string): Promise<AgentActionResponse> {
    const record = await this.load(principal, id);
    const now = this.clock.now();
    await this.assertOpen(record, now);
    if (!(await this.repo.transition(record.id, 'PENDING', 'DISMISSED', now))) {
      await this.assertOpen(await this.load(principal, id), now);
      throw alreadyResolved();
    }
    return { action: toAgentAction({ ...record, status: 'DISMISSED' }) };
  }

  /** Daily housekeeping: PENDING actions past their expiry become EXPIRED. Returns how many. */
  expireStale(): Promise<number> {
    return this.repo.expireStale(this.clock.now());
  }

  private async load(principal: AuthPrincipal, id: string): Promise<PendingActionRecord> {
    const record = await this.repo.findPendingAction(id, principal.userId);
    if (!record) throw notFound();
    return record;
  }

  /** Throws unless the action can still be answered; records a lapsed expiry on the way. */
  private async assertOpen(record: PendingActionRecord, now: Date): Promise<void> {
    if (record.status === 'EXPIRED') throw expired();
    if (record.status !== 'PENDING') throw alreadyResolved();
    if (record.expiresAt.getTime() <= now.getTime()) {
      await this.repo.transition(record.id, 'PENDING', 'EXPIRED');
      throw expired();
    }
  }

  private async execute(principal: AuthPrincipal, record: PendingActionRecord): Promise<Booking> {
    const proposal = proposalOf(record);
    switch (proposal.kind) {
      case 'BOOK':
        return (await this.bookings.create(principal, record.id, proposal.payload.input, 'AGENT'))
          .booking;
      case 'CANCEL':
        return (await this.bookings.cancel(principal, proposal.payload.input.bookingId)).booking;
      case 'RESCHEDULE': {
        const { bookingId, startsAt } = proposal.payload.input;
        return (await this.bookings.reschedule(principal, bookingId, { startsAt }, 'AGENT'))
          .booking;
      }
    }
  }
}
