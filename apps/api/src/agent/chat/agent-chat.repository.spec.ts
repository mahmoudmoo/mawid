import { AgentChatRepository } from './agent-chat.repository';

import type { PrismaService } from '../../database/prisma.service';

function setup() {
  const agentConversation = {
    findFirst: jest.fn().mockResolvedValue({ id: 'cv1' }),
    create: jest.fn().mockResolvedValue({ id: 'cv1' }),
    update: jest.fn().mockReturnValue('update-op'),
  };
  const agentMessage = {
    findMany: jest.fn().mockResolvedValue([{ id: 'm2' }, { id: 'm1' }]),
    create: jest.fn().mockReturnValue('create-op'),
    update: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    count: jest.fn().mockResolvedValue(7),
  };
  const clinic = { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) };
  const user = { findUnique: jest.fn().mockResolvedValue({ isDemo: true }) };
  const $transaction = jest.fn().mockResolvedValue([{ id: 'm1' }, { id: 'cv1' }]);
  const prisma = { agentConversation, agentMessage, clinic, user, $transaction };
  return {
    agentConversation,
    agentMessage,
    clinic,
    user,
    $transaction,
    repo: new AgentChatRepository(prisma as unknown as PrismaService),
  };
}

describe('AgentChatRepository', () => {
  it("finds a conversation only among the patient's own", async () => {
    const { agentConversation, repo } = setup();
    await expect(repo.findConversation('cv1', 'p1')).resolves.toEqual({ id: 'cv1' });
    expect(agentConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'cv1', patientId: 'p1' } }),
    );
  });

  it('creates a conversation for the patient in a clinic', async () => {
    const { agentConversation, repo } = setup();
    await repo.createConversation('p1', 'c1');
    expect(agentConversation.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { patientId: 'p1', clinicId: 'c1' } }),
    );
  });

  it('picks the oldest clinic for a new conversation, or none', async () => {
    const { clinic, repo } = setup();
    await expect(repo.defaultClinicId()).resolves.toBe('c1');
    expect(clinic.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    );
    clinic.findFirst.mockResolvedValueOnce(null);
    await expect(repo.defaultClinicId()).resolves.toBeNull();
  });

  it("finds the patient's most recently active conversation, or none", async () => {
    const { agentConversation, repo } = setup();
    await expect(repo.latestConversationId('p1')).resolves.toBe('cv1');
    expect(agentConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { patientId: 'p1' } }),
    );
    agentConversation.findFirst.mockResolvedValueOnce(null);
    await expect(repo.latestConversationId('p1')).resolves.toBeNull();
  });

  it('reads the last messages with content, oldest first', async () => {
    const { agentMessage, repo } = setup();
    await expect(repo.recentMessages('cv1', 11)).resolves.toEqual([{ id: 'm1' }, { id: 'm2' }]);
    expect(agentMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { conversationId: 'cv1', content: { not: '' } },
        take: 11,
      }),
    );
  });

  it('stores a message and touches the conversation in one transaction', async () => {
    const { $transaction, agentConversation, agentMessage, repo } = setup();
    const message = {
      conversationId: 'cv1',
      role: 'USER' as const,
      content: 'hi',
      locale: 'en' as const,
    };
    await expect(repo.addMessage(message)).resolves.toEqual({ id: 'm1' });
    expect(agentMessage.create).toHaveBeenCalledWith({ data: message, select: { id: true } });
    expect(agentConversation.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'cv1' } }),
    );
    expect($transaction).toHaveBeenCalledWith(['create-op', 'update-op']);
  });

  it('completes an answer, writing options only when there are some', async () => {
    const { agentMessage, repo } = setup();
    await repo.completeMessage('m1', { content: 'Hi', actionId: null });
    expect(agentMessage.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { content: 'Hi', actionId: null },
    });
    const options = [{ doctorId: 'd1', startsAt: 's', label: 'l' }];
    await repo.completeMessage('m1', { content: 'Hi', options, actionId: 'a1' });
    expect(agentMessage.update).toHaveBeenLastCalledWith({
      where: { id: 'm1' },
      data: { content: 'Hi', options, actionId: 'a1' },
    });
  });

  it('deletes an unfinished answer', async () => {
    const { agentMessage, repo } = setup();
    await repo.deleteMessage('m1');
    expect(agentMessage.deleteMany).toHaveBeenCalledWith({ where: { id: 'm1' } });
  });

  it('tells demo logins apart from real patients (a missing user is not a demo)', async () => {
    const { user, repo } = setup();
    user.findUnique.mockResolvedValueOnce({ isDemo: true }).mockResolvedValueOnce(null);

    await expect(repo.isDemoUser('p1')).resolves.toBe(true);
    await expect(repo.isDemoUser('gone')).resolves.toBe(false);
  });

  it("counts only the patient's own USER messages since a time", async () => {
    const { agentMessage, repo } = setup();
    const since = new Date('2026-12-08T08:00:00Z');

    await expect(repo.countUserMessagesSince('p1', since)).resolves.toBe(7);
    expect(agentMessage.count).toHaveBeenCalledWith({
      where: { role: 'USER', createdAt: { gte: since }, conversation: { patientId: 'p1' } },
    });
  });
});
