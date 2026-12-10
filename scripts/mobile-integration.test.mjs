import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { driveArgs, listJourneys } from './mobile-integration.mjs';

test('listJourneys returns only *_test.dart files, sorted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'journeys-'));
  try {
    for (const file of ['b_test.dart', 'a_test.dart', 'helper.dart', 'notes.md']) {
      writeFileSync(join(dir, file), '');
    }
    assert.deepEqual(listJourneys(dir), ['a_test.dart', 'b_test.dart']);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('driveArgs targets the journey on web-server with the API url injected', () => {
  const args = driveArgs({
    journey: 'app_boots_test.dart',
    apiUrl: 'http://localhost:4200',
    webPort: 5000,
    headless: true,
  });
  assert.ok(args.includes('--target=integration_test/app_boots_test.dart'));
  assert.ok(args.includes('--dart-define=API_URL=http://localhost:4200'));
  assert.ok(args.includes('--headless'));
  assert.equal(args[args.indexOf('-d') + 1], 'web-server');
});

test('driveArgs passes the seed password to the journeys only when given', () => {
  const base = { journey: 'x_test.dart', apiUrl: 'u', webPort: 1, headless: true };
  assert.ok(
    driveArgs({ ...base, seedPassword: 'pw-123' }).includes('--dart-define=SEED_PASSWORD=pw-123'),
  );
  assert.ok(!driveArgs(base).some((arg) => arg.includes('SEED_PASSWORD')));
});

test('driveArgs can run headed', () => {
  const args = driveArgs({ journey: 'x_test.dart', apiUrl: 'u', webPort: 1, headless: false });
  assert.ok(args.includes('--no-headless'));
  assert.ok(!args.includes('--headless'));
});
