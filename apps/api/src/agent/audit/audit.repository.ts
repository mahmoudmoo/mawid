import { Injectable } from '@nestjs/common';

import { ADMIN_CONVERSATIONS_PAGE_SIZE, type AgentOutcome } from '@mawid/shared';

import { PrismaService } from '../../database/prisma.service';
import { NO_SLOTS_SUMMARY } from '../tools/get-availability.tool';

import type { Prisma } from '../../generated/prisma/client';

const hasConfirmed = (
  kind: 'BOOK' | 'CANCEL' | 'RESCHEDULE',
): Prisma.AgentConversationWhereInput => ({
  pendingActions: { some: { status: 'CONFIRMED', kind } },
});
const anyConfirmed: Prisma.AgentConversationWhereInput = {
  pendingActions: { some: { status: 'CONFIRMED' } },
};
const foundNoSlot: Prisma.AgentConversationWhereInput = {
  toolCalls: { some: { name: 'get_availability', ok: true, resultSummary: NO_SLOTS_SUMMARY } },
};

/** SQL form of `deriveOutcome` (agent-outcome.ts); keep the two in step. */
function outcomeWhere(outcome: AgentOutcome): Prisma.AgentConversationWhereInput {
  switch (outcome) {
    case 'rescheduled':
      return hasConfirmed('RESCHEDULE');
    case 'cancelled':
      return { AND: [hasConfirmed('CANCEL'), { NOT: hasConfirmed('RESCHEDULE') }] };
    case 'booked':
      return {
        AND: [
          hasConfirmed('BOOK'),
          { NOT: hasConfirmed('RESCHEDULE') },
          { NOT: hasConfirmed('CANCEL') },
        ],
      };
    case 'no_slot':
      return { AND: [foundNoSlot, { NOT: anyConfirmed }] };
    case 'answered':
      return { AND: [{ NOT: anyConfirmed }, { NOT: foundNoSlot }] };
  }
}

/** Outcome facts, selected with every conversation. */
const OUTCOME_SELECT = {
  pendingActions: { where: { status: 'CONFIRMED' }, select: { kind: true } },
  toolCalls: {
    where: { name: 'get_availability', ok: true, resultSummary: NO_SLOTS_SUMMARY },
    select: { id: true },
    take: 1,
  },
} satisfies Prisma.AgentConversationSelect;

const LIST_SELECT = {
  id: true,
  updatedAt: true,
  patient: { select: { fullName: true } },
  // Empty content marks an answer still being written (or one whose request died): not shown.
  messages: {
    where: { content: { not: '' } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { role: true, content: true, createdAt: true },
  },
  ...OUTCOME_SELECT,
} satisfies Prisma.AgentConversationSelect;

const DETAIL_SELECT = {
  id: true,
  patient: { select: { fullName: true, email: true } },
  messages: {
    where: { content: { not: '' } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, role: true, content: true, createdAt: true },
  },
  toolCalls: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      messageId: true,
      name: true,
      args: true,
      ok: true,
      resultSummary: true,
      latencyMs: true,
      createdAt: true,
    },
  },
  pendingActions: OUTCOME_SELECT.pendingActions,
} satisfies Prisma.AgentConversationSelect;

export type ConversationListRow = Prisma.AgentConversationGetPayload<{
  select: typeof LIST_SELECT;
}>;
export type ConversationDetailRow = Prisma.AgentConversationGetPayload<{
  select: typeof DETAIL_SELECT;
}>;

export interface ListFilter {
  clinicId: string;
  outcome?: AgentOutcome;
  /** Keyset position: rows strictly older than this `(updatedAt, id)`. */
  after?: { updatedAt: Date; id: string };
}

/** Read-only queries of the assistant chats audit log; the only audit code that touches Prisma. */
@Injectable()
export class AgentAuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * One page of the clinic's conversations, newest activity first, plus one extra row so the
   * caller knows whether another page exists. Always filtered by `clinicId` (from the session).
   */
  list(filter: ListFilter): Promise<ConversationListRow[]> {
    const { clinicId, outcome, after } = filter;
    const and: Prisma.AgentConversationWhereInput[] = [
      { clinicId },
      { messages: { some: { content: { not: '' } } } },
    ];
    if (outcome !== undefined) and.push(outcomeWhere(outcome));
    if (after) {
      and.push({
        OR: [
          { updatedAt: { lt: after.updatedAt } },
          { updatedAt: after.updatedAt, id: { lt: after.id } },
        ],
      });
    }
    return this.prisma.agentConversation.findMany({
      where: { AND: and },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: ADMIN_CONVERSATIONS_PAGE_SIZE + 1,
      select: LIST_SELECT,
    });
  }

  /** The clinic's conversation; another clinic's is indistinguishable from none. */
  findOne(id: string, clinicId: string): Promise<ConversationDetailRow | null> {
    return this.prisma.agentConversation.findFirst({
      where: { id, clinicId },
      select: DETAIL_SELECT,
    });
  }
}
