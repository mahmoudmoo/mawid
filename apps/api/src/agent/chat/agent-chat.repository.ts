import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { ACTION_SELECT } from '../agent.repository';

import type { AgentMessageRole, Locale, Prisma } from '../../generated/prisma/client';

const CONVERSATION_SELECT = {
  id: true,
  clinicId: true,
  clinic: { select: { name: true, nameAr: true, timeZone: true } },
} satisfies Prisma.AgentConversationSelect;

export type ConversationRecord = Prisma.AgentConversationGetPayload<{
  select: typeof CONVERSATION_SELECT;
}>;

const MESSAGE_SELECT = {
  id: true,
  role: true,
  content: true,
  locale: true,
  options: true,
  createdAt: true,
  action: { select: ACTION_SELECT },
} satisfies Prisma.AgentMessageSelect;

export type MessageRecord = Prisma.AgentMessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

export interface NewMessage {
  conversationId: string;
  role: AgentMessageRole;
  content: string;
  locale: Locale;
}

export interface CompletedMessage {
  content: string;
  /** Omitted when no options were offered (the column stays NULL). */
  options?: Prisma.InputJsonValue;
  actionId: string | null;
}

/**
 * Conversations and messages of the agent chat; the only chat code that touches Prisma. Every
 * conversation lookup is scoped by the patient id from the session (Standards §10).
 */
@Injectable()
export class AgentChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The patient's own conversation; another patient's is indistinguishable from none. */
  findConversation(id: string, patientId: string): Promise<ConversationRecord | null> {
    return this.prisma.agentConversation.findFirst({
      where: { id, patientId },
      select: CONVERSATION_SELECT,
    });
  }

  createConversation(patientId: string, clinicId: string): Promise<ConversationRecord> {
    return this.prisma.agentConversation.create({
      data: { patientId, clinicId },
      select: CONVERSATION_SELECT,
    });
  }

  /**
   * The clinic a new conversation talks to. The product is single-clinic today (patients belong
   * to no clinic), so it is the first clinic; a clinic picker would pass the id instead.
   */
  async defaultClinicId(): Promise<string | null> {
    const clinic = await this.prisma.clinic.findFirst({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    return clinic?.id ?? null;
  }

  /** Whether the account is a restricted public demo login (MAW-25). */
  async isDemoUser(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isDemo: true },
    });
    return user?.isDemo ?? false;
  }

  /** How many messages the patient has sent to the assistant since `since`. */
  countUserMessagesSince(patientId: string, since: Date): Promise<number> {
    return this.prisma.agentMessage.count({
      where: { role: 'USER', createdAt: { gte: since }, conversation: { patientId } },
    });
  }

  /** The patient's most recently active conversation id. */
  async latestConversationId(patientId: string): Promise<string | null> {
    const conversation = await this.prisma.agentConversation.findFirst({
      where: { patientId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    return conversation?.id ?? null;
  }

  /**
   * The last `limit` messages with content, oldest first. Empty content marks an answer still
   * being written (or one whose request died), which the model and the app must not see.
   */
  async recentMessages(conversationId: string, limit: number): Promise<MessageRecord[]> {
    const rows = await this.prisma.agentMessage.findMany({
      where: { conversationId, content: { not: '' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: MESSAGE_SELECT,
    });
    return rows.reverse();
  }

  /** Stores a message and marks the conversation as active (it sorts first on resume). */
  async addMessage(message: NewMessage): Promise<{ id: string }> {
    const [created] = await this.prisma.$transaction([
      this.prisma.agentMessage.create({ data: message, select: { id: true } }),
      this.prisma.agentConversation.update({
        where: { id: message.conversationId },
        data: { updatedAt: new Date() },
        select: { id: true },
      }),
    ]);
    return created;
  }

  async completeMessage(id: string, message: CompletedMessage): Promise<void> {
    await this.prisma.agentMessage.update({
      where: { id },
      data: {
        content: message.content,
        ...(message.options === undefined ? {} : { options: message.options }),
        actionId: message.actionId,
      },
    });
  }

  /** Removes an answer that could not be written (its tool calls stay, unlinked, for the audit). */
  async deleteMessage(id: string): Promise<void> {
    await this.prisma.agentMessage.deleteMany({ where: { id } });
  }
}
