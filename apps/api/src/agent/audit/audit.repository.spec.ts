import { AgentAuditRepository } from './audit.repository';

import type { PrismaService } from '../../database/prisma.service';

function setup() {
  const agentConversation = {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
  };
  return {
    agentConversation,
    repo: new AgentAuditRepository({ agentConversation } as unknown as PrismaService),
  };
}

function whereOf(findMany: jest.Mock): { where: { AND: unknown[] } } {
  const [args] = findMany.mock.calls as [[{ where: { AND: unknown[] } }]];
  return args[0];
}

describe('AgentAuditRepository', () => {
  it('lists newest activity first, one row over the page size, always by clinic', async () => {
    const { agentConversation, repo } = setup();
    await repo.list({ clinicId: 'c1' });
    expect(agentConversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 21,
        where: { AND: [{ clinicId: 'c1' }, expect.anything()] },
      }),
    );
  });

  it('adds the outcome filter and the keyset position', async () => {
    const { agentConversation, repo } = setup();
    const updatedAt = new Date('2026-12-09T08:00:00Z');
    await repo.list({ clinicId: 'c1', outcome: 'cancelled', after: { updatedAt, id: 'x' } });
    const { where } = whereOf(agentConversation.findMany);
    expect(where.AND).toHaveLength(4);
    expect(where.AND[3]).toEqual({
      OR: [{ updatedAt: { lt: updatedAt } }, { updatedAt, id: { lt: 'x' } }],
    });
  });

  it.each(['booked', 'cancelled', 'rescheduled', 'answered', 'no_slot'] as const)(
    'builds a where for outcome %s',
    async (outcome) => {
      const { agentConversation, repo } = setup();
      await repo.list({ clinicId: 'c1', outcome });
      const { where } = whereOf(agentConversation.findMany);
      expect(where.AND[2]).toBeDefined();
    },
  );

  it('finds one conversation only inside the clinic', async () => {
    const { agentConversation, repo } = setup();
    await repo.findOne('cv1', 'c1');
    expect(agentConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'cv1', clinicId: 'c1' } }),
    );
  });
});
