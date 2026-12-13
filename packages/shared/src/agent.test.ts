import { describe, expect, it } from 'vitest';

import {
  AGENT_MAX_TOOL_CALLS,
  AGENT_MESSAGE_MAX_LENGTH,
  AGENT_RATE_LIMIT_PER_MINUTE,
  AdminConversationDetailSchema,
  AdminConversationParamsSchema,
  AdminConversationsQuerySchema,
  AgentOutcomeSchema,
  AgentActionParamsSchema,
  AgentConversationResponseSchema,
  AgentMessageRequestSchema,
  AgentStreamEventSchema,
  AgentActionSchema,
  PENDING_ACTION_TTL_MINUTES,
  PendingActionKindSchema,
} from './agent';

const card = {
  id: 'act1',
  kind: 'BOOK',
  status: 'PENDING',
  expiresAt: '2026-12-09T08:10:00.000Z',
  doctor: {
    id: 'd1',
    nameEn: 'Dr. Sara',
    nameAr: 'د. سارة',
    specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
    feeEgp: 400,
  },
  startsAt: '2026-12-13T16:00:00+02:00',
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
  booking: null,
};

describe('agent schemas', () => {
  it('gives the patient 10 minutes to confirm (Standards §10)', () => {
    expect(PENDING_ACTION_TTL_MINUTES).toBe(10);
  });

  it('knows exactly the three mutating kinds', () => {
    expect(PendingActionKindSchema.options).toEqual(['BOOK', 'CANCEL', 'RESCHEDULE']);
  });

  it('accepts a confirm card and rejects an unknown kind', () => {
    expect(AgentActionSchema.safeParse(card).success).toBe(true);
    expect(AgentActionSchema.safeParse({ ...card, kind: 'PAY' }).success).toBe(false);
  });

  it('accepts a cuid action id and rejects anything else', () => {
    expect(AgentActionParamsSchema.safeParse({ id: 'clx1abc2def3' }).success).toBe(true);
    for (const id of ['', 'ABC', 'a/b', 'x'.repeat(65)]) {
      const result = AgentActionParamsSchema.safeParse({ id });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('actionInvalid');
    }
  });
});

describe('agent chat schemas', () => {
  it('pins the guardrail numbers of Standards §10', () => {
    expect(AGENT_MESSAGE_MAX_LENGTH).toBe(1000);
    expect(AGENT_RATE_LIMIT_PER_MINUTE).toBe(20);
    expect(AGENT_MAX_TOOL_CALLS).toBe(6);
  });

  it('accepts 1–1000 characters (trimmed) and an optional cuid conversation id', () => {
    expect(AgentMessageRequestSchema.parse({ text: '  hi  ' })).toEqual({ text: 'hi' });
    expect(
      AgentMessageRequestSchema.safeParse({ conversationId: 'clx1', text: 'x'.repeat(1000) })
        .success,
    ).toBe(true);
    const tooLong = AgentMessageRequestSchema.safeParse({ text: 'x'.repeat(1001) });
    expect(tooLong.error?.issues[0]?.message).toBe('messageTooLong');
    const empty = AgentMessageRequestSchema.safeParse({ text: '   ' });
    expect(empty.error?.issues[0]?.message).toBe('messageEmpty');
    const badId = AgentMessageRequestSchema.safeParse({ conversationId: 'A/B', text: 'hi' });
    expect(badId.error?.issues[0]?.message).toBe('conversationInvalid');
  });

  it('describes every stream event and rejects an unknown one', () => {
    const events = [
      { event: 'meta', data: { conversationId: 'c1', messageId: 'm1', locale: 'ar' } },
      { event: 'tool', data: { name: 'search_doctors', args: {}, ok: true, summary: '1 doctor' } },
      { event: 'token', data: 'Hello' },
      { event: 'options', data: [{ doctorId: 'd1', startsAt: card.startsAt, label: '4:00 PM' }] },
      {
        event: 'action',
        data: {
          actionId: 'act1',
          kind: 'BOOK',
          doctor: card.doctor,
          startsAt: card.startsAt,
          endsAt: card.endsAt,
          timeZone: card.timeZone,
          fee: 400,
          expiresAt: card.expiresAt,
          booking: null,
        },
      },
      { event: 'done', data: { messageId: 'm1' } },
      { event: 'error', data: { code: 'AI_TIMEOUT', message: 'Too slow' } },
    ];
    for (const event of events) expect(AgentStreamEventSchema.safeParse(event).success).toBe(true);
    expect(AgentStreamEventSchema.safeParse({ event: 'booked', data: {} }).success).toBe(false);
  });

  it('describes the resumable conversation, or none', () => {
    expect(AgentConversationResponseSchema.parse({ conversation: null })).toEqual({
      conversation: null,
    });
    const message = {
      id: 'm1',
      role: 'assistant',
      content: 'Here you go',
      locale: 'en',
      createdAt: '2026-12-09T08:00:00.000Z',
      options: [],
      action: card,
    };
    expect(
      AgentConversationResponseSchema.safeParse({ conversation: { id: 'c1', messages: [message] } })
        .success,
    ).toBe(true);
  });
});

describe('assistant chats audit schemas', () => {
  it('knows the five derived outcomes', () => {
    expect(AgentOutcomeSchema.options).toEqual([
      'booked',
      'cancelled',
      'rescheduled',
      'answered',
      'no_slot',
    ]);
  });

  it('rejects an unknown outcome filter and an oversized cursor', () => {
    expect(AdminConversationsQuerySchema.safeParse({ outcome: 'nope' }).success).toBe(false);
    expect(AdminConversationsQuerySchema.safeParse({ cursor: 'x'.repeat(201) }).success).toBe(
      false,
    );
    expect(AdminConversationsQuerySchema.parse({ outcome: 'booked' })).toEqual({
      outcome: 'booked',
    });
  });

  it('rejects a path id that is not a cuid', () => {
    expect(AdminConversationParamsSchema.safeParse({ id: '../x' }).success).toBe(false);
    expect(AdminConversationParamsSchema.safeParse({ id: 'abc123' }).success).toBe(true);
  });

  it('parses a transcript with messages and tool lines', () => {
    const detail = AdminConversationDetailSchema.parse({
      id: 'c1',
      patientName: 'Mariam',
      patientEmailMasked: 'm***@x.example',
      outcome: 'booked',
      items: [
        { type: 'message', id: 'm1', role: 'user', content: 'hi', createdAt: 't' },
        {
          type: 'tool',
          id: 't1',
          name: 'search_doctors',
          args: { specialty: 'dent' },
          ok: true,
          summary: '2 doctors',
          latencyMs: 4,
          createdAt: 't',
        },
      ],
    });
    expect(detail.items).toHaveLength(2);
  });
});
