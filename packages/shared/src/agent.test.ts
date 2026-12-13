import { describe, expect, it } from 'vitest';

import {
  AgentActionParamsSchema,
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
