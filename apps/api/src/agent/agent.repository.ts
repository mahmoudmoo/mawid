import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

import type { Prisma, PendingActionKind, PendingActionStatus } from '../generated/prisma/client';

export const ACTION_SELECT = {
  id: true,
  conversationId: true,
  patientId: true,
  kind: true,
  payload: true,
  status: true,
  expiresAt: true,
} satisfies Prisma.PendingAgentActionSelect;

export type PendingActionRecord = Prisma.PendingAgentActionGetPayload<{
  select: typeof ACTION_SELECT;
}>;

export interface NewPendingAction {
  conversationId: string;
  patientId: string;
  kind: PendingActionKind;
  payload: Prisma.InputJsonValue;
  expiresAt: Date;
}

export interface NewToolCall {
  conversationId: string;
  /** The assistant message the call was made for, when known. */
  messageId: string | null;
  name: string;
  /** Validated arguments only — never the raw model output (Standards §10). */
  args: Prisma.InputJsonValue;
  ok: boolean;
  resultSummary: string;
  latencyMs: number;
}

/** Pending agent actions and the tool-call audit trail; the only agent code that touches Prisma. */
@Injectable()
export class AgentRepository {
  constructor(private readonly prisma: PrismaService) {}

  createPendingAction(action: NewPendingAction): Promise<PendingActionRecord> {
    return this.prisma.pendingAgentAction.create({ data: action, select: ACTION_SELECT });
  }

  /** The action if it belongs to `patientId`; another patient's action is indistinguishable from none. */
  findPendingAction(id: string, patientId: string): Promise<PendingActionRecord | null> {
    return this.prisma.pendingAgentAction.findFirst({
      where: { id, patientId },
      select: ACTION_SELECT,
    });
  }

  /**
   * Moves an action from `from` to `to` in one conditional UPDATE and reports whether this call
   * did it. With `liveAt`, only an action that has not expired by then moves.
   *
   * Why conditional: two taps on Confirm (two devices, a double tap, a retry) race here, and
   * exactly one may win — the loser sees `false` and must not execute the booking change.
   */
  async transition(
    id: string,
    from: PendingActionStatus,
    to: PendingActionStatus,
    liveAt?: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.pendingAgentAction.updateMany({
      where: { id, status: from, ...(liveAt === undefined ? {} : { expiresAt: { gt: liveAt } }) },
      data: { status: to },
    });
    return count === 1;
  }

  /** Marks every PENDING action past its expiry as EXPIRED; returns how many. */
  async expireStale(now: Date): Promise<number> {
    const { count } = await this.prisma.pendingAgentAction.updateMany({
      where: { status: 'PENDING', expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    return count;
  }

  async recordToolCall(call: NewToolCall): Promise<void> {
    await this.prisma.agentToolCall.create({ data: call });
  }
}
