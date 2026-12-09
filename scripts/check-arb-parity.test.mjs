import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareArb } from './check-arb-parity.mjs';

const en = {
  '@@locale': 'en',
  hello: 'Hello {name}',
  '@hello': { placeholders: { name: {} } },
  bye: 'Bye',
};

test('identical keys and placeholders pass', () => {
  assert.deepEqual(
    compareArb(en, { '@@locale': 'ar', hello: 'أهلاً {name}', bye: 'سلام' }, 'ar'),
    [],
  );
});

test('missing and extra keys are reported', () => {
  const problems = compareArb(en, { hello: 'أهلاً {name}', extra: 'x' }, 'ar');
  assert.deepEqual(problems, [
    'ar: missing key "bye"',
    'ar: extra key "extra" not in the template',
  ]);
});

test('placeholder drift is reported', () => {
  const problems = compareArb(en, { hello: 'أهلاً {user}', bye: 'سلام' }, 'ar');
  assert.equal(problems.length, 1);
  assert.match(problems[0], /"hello" placeholders/);
});
