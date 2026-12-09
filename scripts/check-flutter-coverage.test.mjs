import assert from 'node:assert/strict';
import { test } from 'node:test';

import { linePercent, parseLcov } from './check-flutter-coverage.mjs';

const lcov = [
  'SF:lib\\app\\router.dart',
  'DA:1,1',
  'DA:2,0',
  'end_of_record',
  'SF:lib/core/env.dart',
  'DA:1,3',
  'end_of_record',
  'SF:lib/features/health/domain/health_response.g.dart',
  'DA:1,0',
  'end_of_record',
  'SF:lib/features/x.freezed.dart',
  'DA:1,0',
  'end_of_record',
  'SF:lib/l10n/gen/app_localizations.dart',
  'DA:1,0',
  'end_of_record',
  'SF:lib/main.dart',
  'DA:1,0',
  'end_of_record',
].join('\n');

test('parses lcov, normalises Windows paths and drops generated files and main.dart', () => {
  const files = parseLcov(lcov);
  assert.deepEqual(
    files.map((f) => f.file),
    ['lib/app/router.dart', 'lib/core/env.dart'],
  );
  assert.deepEqual(files[0], { file: 'lib/app/router.dart', found: 2, hit: 1 });
});

test('computes line percentage', () => {
  assert.equal(linePercent(parseLcov(lcov)), (2 / 3) * 100);
  assert.equal(linePercent([]), 100);
});
