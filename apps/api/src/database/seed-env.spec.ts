import { SeedEnvSchema } from './seed-env';

const URL = 'postgresql://mawid:mawid@localhost:5432/mawid';

describe('SeedEnvSchema', () => {
  it('accepts a Postgres URL and a long enough demo password', () => {
    expect(
      SeedEnvSchema.parse({
        DATABASE_URL: URL,
        SEED_DEMO_PASSWORD: 'long-enough-pass',
        OTHER: 'x',
      }),
    ).toEqual({ DATABASE_URL: URL, SEED_DEMO_PASSWORD: 'long-enough-pass' });
  });

  it('requires SEED_DEMO_PASSWORD instead of falling back to a built-in one', () => {
    expect(SeedEnvSchema.safeParse({ DATABASE_URL: URL }).success).toBe(false);
  });

  it('rejects a short demo password', () => {
    const result = SeedEnvSchema.safeParse({ DATABASE_URL: URL, SEED_DEMO_PASSWORD: 'short' });

    expect(result.error?.issues[0]?.message).toMatch(/at least 12 characters/);
  });

  it('rejects a non-Postgres DATABASE_URL', () => {
    expect(
      SeedEnvSchema.safeParse({ DATABASE_URL: 'mysql://x', SEED_DEMO_PASSWORD: 'long-enough-pass' })
        .success,
    ).toBe(false);
  });
});
