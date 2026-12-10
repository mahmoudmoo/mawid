import { describe, expect, it } from 'vitest';

import { CronRunResponseSchema } from './cron';

describe('CronRunResponseSchema', () => {
  it('accepts a run with task counts', () => {
    const payload = {
      status: 'ok',
      ranAt: '2026-12-10T03:00:00.000Z',
      tasks: [{ name: 'expire-pending-actions', affected: 2 }],
    };

    expect(CronRunResponseSchema.parse(payload)).toEqual(payload);
  });

  it('accepts a run with no tasks', () => {
    expect(
      CronRunResponseSchema.safeParse({ status: 'ok', ranAt: '2026-12-10T03:00:00Z', tasks: [] })
        .success,
    ).toBe(true);
  });

  it.each([
    ['a non-ISO time', { status: 'ok', ranAt: 'yesterday', tasks: [] }],
    [
      'a negative count',
      { status: 'ok', ranAt: '2026-12-10T03:00:00Z', tasks: [{ name: 'x', affected: -1 }] },
    ],
    [
      'an empty task name',
      { status: 'ok', ranAt: '2026-12-10T03:00:00Z', tasks: [{ name: '', affected: 0 }] },
    ],
  ])('rejects %s', (_label, payload) => {
    expect(CronRunResponseSchema.safeParse(payload).success).toBe(false);
  });
});
