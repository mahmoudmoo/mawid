import { HealthResponseSchema, ReadinessResponseSchema } from '@mawid/shared';

import { expect, test } from '../src/fixtures';

// API-level checks, run once by the `api` project (see playwright.config.ts).
test.describe('API health', () => {
  test('GET /health reports liveness with the shared contract', async ({ apiClient }) => {
    const { status, body } = await apiClient.get('/health');
    expect(status).toBe(200);
    expect(HealthResponseSchema.safeParse(body).success).toBe(true);
  });

  test('GET /health/ready proves the API reaches the migrated Postgres', async ({ apiClient }) => {
    const { status, body } = await apiClient.get('/health/ready');
    expect(status).toBe(200);
    expect(ReadinessResponseSchema.parse(body)).toEqual({ status: 'ok', database: 'ok' });
  });

  test('unknown routes answer with the standard error envelope', async ({ apiClient }) => {
    const { status, body } = await apiClient.get('/nope');
    expect(status).toBe(404);
    expect(body).toMatchObject({ error: { requestId: expect.any(String) as unknown } });
  });
});
