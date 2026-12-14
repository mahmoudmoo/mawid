import { defineConfig, devices } from '@playwright/test';

import { E2E } from './src/env';
import { E2E_GOOGLE_CLIENT_ID } from './src/support/fake-google';

import type { Options } from './src/fixtures';

const isCi = Boolean(process.env.CI);

/**
 * Real stack, fake AI: the built API (`apps/api/dist`) and dashboard (`next start`) run against
 * the migrated + seeded disposable Postgres. `AI_PROVIDER=fake` is forced here and checked by
 * `pnpm check:no-real-ai`. Build first (`pnpm test:e2e` does, through turbo).
 */
export default defineConfig<Options>({
  testDir: './tests',
  globalSetup: './src/support/global-setup.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: E2E.webUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Language-independent API contract checks run once, not per language.
    { name: 'api', testMatch: /health.spec.ts$/ },
    {
      name: 'en',
      testIgnore: /health.spec.ts$/,
      use: { ...devices['Desktop Chrome'], locale: 'en-US', lang: 'en' },
    },
    {
      name: 'ar',
      testIgnore: /health.spec.ts$/,
      use: { ...devices['Desktop Chrome'], locale: 'ar-EG', lang: 'ar' },
    },
  ],
  webServer: [
    {
      command: 'node dist/src/main.js',
      cwd: '../api',
      url: `${E2E.apiUrl}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        API_PORT: String(E2E.apiPort),
        CORS_ORIGINS: E2E.webUrl,
        DATABASE_URL: E2E.databaseUrl,
        LOG_LEVEL: 'warn',
        AI_PROVIDER: 'fake',
        // Many journeys sign in from one IP within a minute; the production limit (5/min) would 429 them.
        AUTH_RATE_LIMIT: '1000',
        // Test-only Google verifier: the API refuses it unless NODE_ENV=test (env.schema.ts).
        GOOGLE_TOKEN_VERIFIER: 'fake',
        // One-tap demo logins (MAW-25) are exercised by tests/dashboard-demo.spec.ts.
        DEMO_MODE: 'true',
      },
    },
    {
      // Built here, not by turbo: next.config bakes the /api/* proxy target into the build, and the
      // E2E API listens on its own port, not the one a regular `pnpm build` points at.
      command: `pnpm exec next build && pnpm exec next start --port ${E2E.webPort}`,
      cwd: '../web',
      url: `${E2E.webUrl}/en`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        AI_PROVIDER: 'fake',
        NEXT_PUBLIC_API_URL: E2E.apiUrl,
        // Shows the Google button; the GIS script itself is stubbed per page (src/support/fake-google.ts).
        NEXT_PUBLIC_GOOGLE_CLIENT_ID: E2E_GOOGLE_CLIENT_ID,
      },
    },
  ],
});
