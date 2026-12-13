import { AgentRepository } from './agent.repository';

import type { PrismaService } from '../database/prisma.service';

const NOW = new Date('2026-12-09T08:00:00Z');

function setup() {
  const pendingAgentAction = {
    create: jest.fn().mockResolvedValue({ id: 'act1' }),
    findFirst: jest.fn().mockResolvedValue({ id: 'act1' }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const agentToolCall = { create: jest.fn().mockResolvedValue({ id: 'tc1' }) };
  const prisma = { pendingAgentAction, agentToolCall };
  return {
    pendingAgentAction,
    agentToolCall,
    repo: new AgentRepository(prisma as unknown as PrismaService),
  };
}

describe('AgentRepository', () => {
  it('creates a pending action', async () => {
    const { pendingAgentAction, repo } = setup();
    const action = {
      conversationId: 'cv1',
      patientId: 'p1',
      kind: 'BOOK' as const,
      payload: { input: {} },
      expiresAt: NOW,
    };
    await expect(repo.createPendingAction(action)).resolves.toEqual({ id: 'act1' });
    expect(pendingAgentAction.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: action }),
    );
  });

  it("finds an action only within the patient's own scope", async () => {
    const { pendingAgentAction, repo } = setup();
    await repo.findPendingAction('act1', 'p1');
    expect(pendingAgentAction.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'act1', patientId: 'p1' } }),
    );
  });

  it('transitions conditionally on the current status, and on expiry when asked', async () => {
    const { pendingAgentAction, repo } = setup();
    await expect(repo.transition('act1', 'PENDING', 'CONFIRMED', NOW)).resolves.toBe(true);
    expect(pendingAgentAction.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'act1', status: 'PENDING', expiresAt: { gt: NOW } },
      data: { status: 'CONFIRMED' },
    });

    pendingAgentAction.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(repo.transition('act1', 'CONFIRMED', 'FAILED')).resolves.toBe(false);
    expect(pendingAgentAction.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'act1', status: 'CONFIRMED' },
      data: { status: 'FAILED' },
    });
  });

  it('expires every pending action past its expiry and returns the count', async () => {
    const { pendingAgentAction, repo } = setup();
    pendingAgentAction.updateMany.mockResolvedValueOnce({ count: 4 });
    await expect(repo.expireStale(NOW)).resolves.toBe(4);
    expect(pendingAgentAction.updateMany).toHaveBeenCalledWith({
      where: { status: 'PENDING', expiresAt: { lte: NOW } },
      data: { status: 'EXPIRED' },
    });
  });

  it('records a tool call', async () => {
    const { agentToolCall, repo } = setup();
    const call = {
      conversationId: 'cv1',
      messageId: 'm1',
      name: 'search_doctors',
      args: { specialty: 'dent' },
      ok: true,
      resultSummary: '2 doctor(s) found',
      latencyMs: 12,
    };
    await repo.recordToolCall(call);
    expect(agentToolCall.create).toHaveBeenCalledWith({ data: call });
  });
});
