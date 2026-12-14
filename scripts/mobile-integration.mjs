#!/usr/bin/env node
/**
 * `pnpm mobile:integration` — runs every `apps/mobile/integration_test/*_test.dart` journey in
 * Chrome against the real API and a real Postgres (AI provider = fake).
 *
 * Flutter cannot run `integration_test` on web with `flutter test`; the supported route is
 * `flutter drive` on the `web-server` device, which needs a chromedriver that matches the
 * installed Chrome. This script:
 *   1. migrates + seeds the disposable test database (`pnpm db:test:up`),
 *   2. starts the built API (`pnpm build` first; CORS allows the Flutter web origin),
 *   3. starts chromedriver,
 *   4. runs `flutter drive` once per journey file, then stops everything it started.
 *
 * Environment (all optional):
 *   E2E_DATABASE_URL      database to migrate/seed (default: db-test on localhost:5433)
 *   MOBILE_IT_API_PORT    port for the API this script starts (default 4200)
 *   MOBILE_WEB_PORT       port of the Flutter web server (default 5000)
 *   CHROMEDRIVER_PATH     chromedriver binary (default: `chromedriver` on PATH)
 *   MOBILE_IT_HEADED=1    show the browser instead of running headless
 */
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mobileDir = join(root, 'apps', 'mobile');
const isWindows = process.platform === 'win32';

/** Journey files in `integration_test/`, e.g. `app_boots_test.dart`. */
export function listJourneys(dir = join(mobileDir, 'integration_test')) {
  return readdirSync(dir)
    .filter((file) => file.endsWith('_test.dart'))
    .sort();
}

/** Arguments of one `flutter drive` run. */
export function driveArgs({ journey, apiUrl, webPort, headless, seedPassword }) {
  return [
    'drive',
    '--driver=test_driver/integration_test.dart',
    `--target=integration_test/${journey}`,
    '-d',
    'web-server',
    '--web-port',
    String(webPort),
    '--browser-name=chrome',
    headless ? '--headless' : '--no-headless',
    `--dart-define=API_URL=${apiUrl}`,
    // Password the seeded demo accounts were created with (sign-in journeys use them).
    ...(seedPassword ? [`--dart-define=SEED_PASSWORD=${seedPassword}`] : []),
  ];
}

async function waitFor(url, label, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${label} did not answer at ${url} within ${timeoutMs / 1000}s`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: isWindows && command !== 'node',
    ...options,
  });
  return result.status ?? 1;
}

function start(command, args, options) {
  return spawn(command, args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: isWindows && command !== 'node',
    ...options,
  });
}

async function main() {
  const apiPort = process.env.MOBILE_IT_API_PORT ?? '4200';
  const webPort = process.env.MOBILE_WEB_PORT ?? '5000';
  const apiUrl = `http://localhost:${apiPort}`;
  const databaseUrl =
    process.env.E2E_DATABASE_URL ?? 'postgresql://mawid:mawid@localhost:5433/mawid_test';
  const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'e2e-demo-placeholder';
  const chromedriver = process.env.CHROMEDRIVER_PATH ?? 'chromedriver';

  const check = spawnSync(chromedriver, ['--version'], { shell: isWindows, encoding: 'utf8' });
  if (check.status !== 0) {
    throw new Error(
      `chromedriver not found ("${chromedriver}"). Install the one matching your Chrome and put ` +
        'it on PATH or set CHROMEDRIVER_PATH (docs/testing.md).',
    );
  }

  const dbEnv = { ...process.env, DATABASE_URL: databaseUrl, SEED_DEMO_PASSWORD: seedPassword };
  delete dbEnv.DIRECT_URL;
  for (const script of ['db:migrate', 'db:seed']) {
    if (run('pnpm', ['--filter', '@mawid/api', script], { cwd: root, env: dbEnv, stdio: 'pipe' })) {
      throw new Error(`Database step "${script}" failed. Is Postgres up? Run \`pnpm db:test:up\`.`);
    }
  }

  const children = [];
  let exitCode = 1;
  try {
    children.push(
      start('node', ['dist/src/main.js'], {
        cwd: join(root, 'apps', 'api'),
        env: {
          ...process.env,
          NODE_ENV: 'test',
          API_PORT: apiPort,
          // The Flutter web app is served from this origin; CORS must allow it.
          CORS_ORIGINS: `http://localhost:${webPort}`,
          DATABASE_URL: databaseUrl,
          LOG_LEVEL: 'warn',
          AI_PROVIDER: 'fake',
          // Journeys sign in many times from one IP; the default (5/min) would rate-limit them.
          AUTH_RATE_LIMIT: '1000',
          // The one-tap demo sign-in journeys (MAW-25) run against this API.
          DEMO_MODE: 'true',
        },
      }),
    );
    await waitFor(`${apiUrl}/health/ready`, 'API');

    children.push(start(chromedriver, ['--port=4444']));
    await waitFor('http://localhost:4444/status', 'chromedriver', 15_000);

    const headless = process.env.MOBILE_IT_HEADED !== '1';
    exitCode = 0;
    for (const journey of listJourneys()) {
      const status = run(
        'flutter',
        driveArgs({ journey, apiUrl, webPort, headless, seedPassword }),
        {
          cwd: mobileDir,
        },
      );
      if (status !== 0) {
        exitCode = status;
        break;
      }
    }
  } finally {
    for (const child of children) child.kill();
  }
  process.exit(exitCode);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
