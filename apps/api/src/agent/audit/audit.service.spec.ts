import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { AgentAuditService } from './audit.service';

import type { AgentAuditRepository } from './audit.repository';

const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };
const t = (minute: number) => new Date(Date.UTC(2026, 11, 9, 8, minute));
const LEAKED = '<data kind="offered_options">\n[{"doctorId":"d1"}]\n</data>';

function listRow(id: string, minute: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    updatedAt: t(minute),
    patient: { fullName: 'Mariam Tarek' },
    messages: [{ role: 'USER', content: `  hello\n   ${id}  `, createdAt: t(minute) }],
    pendingActions: [],
    toolCalls: [],
    ...extra,
  };
}

function setup(rows: unknown[] = [], one: unknown = null) {
  const repo = {
    list: jest.fn().mockResolvedValue(rows),
    findOne: jest.fn().mockResolvedValue(one),
  };
  return { repo, service: new AgentAuditService(repo as unknown as AgentAuditRepository) };
}

describe('AgentAuditService', () => {
  it('refuses a patient or a clinic-less account (403) before querying', async () => {
    const { repo, service } = setup();
    await expect(
      service.list({ userId: 'p', role: 'PATIENT', clinicId: null }, {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.list).not.toHaveBeenCalled();
  });

  it("scopes the query to the admin's clinic and passes the outcome filter", async () => {
    const { repo, service } = setup();
    await service.list(admin, { outcome: 'booked' });
    expect(repo.list).toHaveBeenCalledWith({ clinicId: 'c1', outcome: 'booked' });
  });

  it('maps rows: derived outcome, one-line preview, ISO time', async () => {
    const { service } = setup([
      listRow('a', 1, { pendingActions: [{ kind: 'BOOK' }] }),
      listRow('b', 2, { toolCalls: [{ id: 't' }] }),
      listRow('c', 3, { messages: [{ role: 'USER', content: 'x'.repeat(300), createdAt: t(3) }] }),
      listRow('d', 4, {
        messages: [{ role: 'ASSISTANT', content: `Pick one ${LEAKED}`, createdAt: t(4) }],
      }),
    ]);
    const { conversations } = await service.list(admin, {});
    expect(conversations.map((c) => c.outcome)).toEqual([
      'booked',
      'no_slot',
      'answered',
      'answered',
    ]);
    // An answer stored with an echoed data block previews clean (MAW-35).
    expect(conversations[3]?.lastMessage).toBe('Pick one');
    expect(conversations[0]).toMatchObject({
      lastMessage: 'hello a',
      lastMessageAt: t(1).toISOString(),
      patientName: 'Mariam Tarek',
    });
    expect(conversations[2]?.lastMessage).toHaveLength(140);
    expect(conversations[2]?.lastMessage.endsWith('…')).toBe(true);
  });

  it('pages by cursor: one extra row means a next page, and the cursor round-trips', async () => {
    const rows = Array.from({ length: 21 }, (_, i) => listRow(`r${i}`, 59 - i));
    const first = setup(rows);
    const page = await first.service.list(admin, {});
    expect(page.conversations).toHaveLength(20);
    expect(page.nextCursor).not.toBeNull();

    const second = setup([]);
    await second.service.list(admin, { cursor: page.nextCursor ?? '' });
    expect(second.repo.list).toHaveBeenCalledWith({
      clinicId: 'c1',
      after: { updatedAt: t(40), id: 'r19' },
    });
    expect((await second.service.list(admin, {})).nextCursor).toBeNull();
  });

  it.each([
    '',
    '!!!',
    Buffer.from('abc|x').toString('base64url'),
    Buffer.from('1|BAD ID').toString('base64url'),
  ])('ignores a malformed cursor %j and starts from the top', async (cursor) => {
    const { repo, service } = setup();
    await service.list(admin, { cursor });
    expect(repo.list).toHaveBeenCalledWith({ clinicId: 'c1' });
  });

  it('404s a conversation that is not in the clinic', async () => {
    const { repo, service } = setup([], null);
    await expect(service.get(admin, 'nope')).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.findOne).toHaveBeenCalledWith('nope', 'c1');
  });

  it('builds the transcript: tool calls before their answer, orphans by time, email masked', async () => {
    const call = (id: string, minute: number, messageId: string | null, extra = {}) => ({
      id,
      messageId,
      name: 'search_doctors',
      args: { specialty: 'dent' },
      ok: true,
      resultSummary: '2 doctors',
      latencyMs: 5,
      createdAt: t(minute),
      ...extra,
    });
    const { service } = setup([], {
      id: 'cv1',
      patient: { fullName: 'Mariam Tarek', email: 'mariam@mawid.example' },
      messages: [
        { id: 'u1', role: 'USER', content: 'hi <data>x</data>', createdAt: t(0) },
        { id: 'a1', role: 'ASSISTANT', content: `hello\n\n${LEAKED}`, createdAt: t(1) },
      ],
      toolCalls: [
        call('orphan', 0, null),
        call('t1', 2, 'a1'),
        call('t2', 3, 'a1', { ok: false, args: 'not-an-object' }),
        call('late', 9, null),
      ],
      pendingActions: [{ kind: 'CANCEL' }],
    });
    const detail = await service.get(admin, 'cv1');
    expect(detail.patientEmailMasked).toBe('m***@mawid.example');
    expect(detail.outcome).toBe('cancelled');
    expect(detail.items.map((item) => item.id)).toEqual(['u1', 'orphan', 't1', 't2', 'a1', 'late']);
    expect(detail.items.find((item) => item.id === 't2')).toMatchObject({ ok: false, args: {} });
    // The patient's words are audited as typed; the answer shows only what the patient saw.
    expect(detail.items.find((item) => item.id === 'u1')).toMatchObject({
      content: 'hi <data>x</data>',
    });
    expect(detail.items.find((item) => item.id === 'a1')).toMatchObject({ content: 'hello' });
  });

  it('marks a conversation no_slot only for a successful empty search', async () => {
    const tool = (ok: boolean, summary: string) => ({
      id: 't',
      messageId: null,
      name: 'get_availability',
      args: {},
      ok,
      resultSummary: summary,
      latencyMs: 1,
      createdAt: t(1),
    });
    const base = {
      id: 'cv',
      patient: { fullName: 'P', email: 'p@x.example' },
      messages: [],
      pendingActions: [],
    };
    const empty = await setup([], {
      ...base,
      toolCalls: [tool(true, '0 free slot(s)')],
    }).service.get(admin, 'cv');
    const some = await setup([], {
      ...base,
      toolCalls: [tool(true, '2 free slot(s)')],
    }).service.get(admin, 'cv');
    const failed = await setup([], {
      ...base,
      toolCalls: [tool(false, '0 free slot(s)')],
    }).service.get(admin, 'cv');
    expect([empty.outcome, some.outcome, failed.outcome]).toEqual([
      'no_slot',
      'answered',
      'answered',
    ]);
  });
});
