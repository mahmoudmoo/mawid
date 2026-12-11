import { UserThrottlerGuard } from './user-throttler.guard';

import type { Reflector } from '@nestjs/core';
import type { ThrottlerStorage } from '@nestjs/throttler';

/** Exposes the protected tracker for the test. */
class TestableGuard extends UserThrottlerGuard {
  tracker(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }
}

function guard(): TestableGuard {
  return new TestableGuard({ throttlers: [] }, {} as ThrottlerStorage, {} as unknown as Reflector);
}

describe('UserThrottlerGuard', () => {
  it('tracks a signed-in user by id, so a shared IP does not throttle other patients', async () => {
    await expect(
      guard().tracker({
        principal: { userId: 'p1', role: 'PATIENT', clinicId: null },
        ip: '1.2.3.4',
      }),
    ).resolves.toBe('user:p1');
  });

  it('falls back to the IP without a principal', async () => {
    await expect(guard().tracker({ ip: '1.2.3.4' })).resolves.toBe('ip:1.2.3.4');
    await expect(guard().tracker({})).resolves.toBe('ip:unknown');
  });
});
