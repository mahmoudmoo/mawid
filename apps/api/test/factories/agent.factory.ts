import {
  type AgentConversation,
  type AgentMessage,
  type AgentToolCall,
  type PendingAgentAction,
  type Prisma,
  type PrismaClient,
} from '../../src/generated/prisma/client';

const MINUTE_MS = 60_000;

export function createAgentConversation(
  prisma: PrismaClient,
  patientId: string,
  clinicId: string,
): Promise<AgentConversation> {
  return prisma.agentConversation.create({ data: { patientId, clinicId } });
}

export function createAgentMessage(
  prisma: PrismaClient,
  conversationId: string,
  overrides: Partial<Prisma.AgentMessageUncheckedCreateInput> = {},
): Promise<AgentMessage> {
  return prisma.agentMessage.create({
    data: {
      conversationId,
      role: 'USER',
      content: 'I need a dentist tomorrow',
      locale: 'en',
      ...overrides,
    },
  });
}

export function createAgentToolCall(
  prisma: PrismaClient,
  conversationId: string,
  overrides: Partial<Prisma.AgentToolCallUncheckedCreateInput> = {},
): Promise<AgentToolCall> {
  return prisma.agentToolCall.create({
    data: {
      conversationId,
      name: 'search_doctors',
      args: { specialty: 'dent' },
      resultSummary: '2 doctors found',
      ok: true,
      latencyMs: 42,
      ...overrides,
    },
  });
}

/** A PENDING booking proposal that expires in 10 minutes (Standards §10). */
export function createPendingAgentAction(
  prisma: PrismaClient,
  conversation: Pick<AgentConversation, 'id' | 'patientId'>,
  overrides: Partial<Prisma.PendingAgentActionUncheckedCreateInput> = {},
): Promise<PendingAgentAction> {
  return prisma.pendingAgentAction.create({
    data: {
      conversationId: conversation.id,
      patientId: conversation.patientId,
      kind: 'BOOK',
      payload: { doctorId: 'doc', startsAt: '2030-01-05T14:00:00Z' },
      expiresAt: new Date(Date.now() + 10 * MINUTE_MS),
      ...overrides,
    },
  });
}
