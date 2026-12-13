import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_PROMPTS, describeEvent, parseSse } from './agent-smoke.mjs';

test('parses events with JSON data, skipping comments', () => {
  const body =
    ': ping\n\nevent: meta\ndata: {"conversationId":"c1","locale":"en"}\n\n' +
    'event: token\ndata: "Hi"\n\nevent: odd\ndata: not json\n\n';
  assert.deepEqual(parseSse(body), [
    { event: 'meta', data: { conversationId: 'c1', locale: 'en' } },
    { event: 'token', data: 'Hi' },
    { event: 'odd', data: 'not json' },
  ]);
});

test('describes every event kind on one line', () => {
  assert.match(
    describeEvent({ event: 'meta', data: { conversationId: 'c1', locale: 'ar' } }),
    /locale=ar/,
  );
  assert.match(
    describeEvent({
      event: 'tool',
      data: { name: 'search_doctors', args: {}, ok: true, summary: '1' },
    }),
    /ok {2}search_doctors\(\{\}\) → 1/,
  );
  assert.match(
    describeEvent({ event: 'tool', data: { name: 'x', args: {}, ok: false, summary: 'e' } }),
    /ERR x/,
  );
  assert.equal(
    describeEvent({ event: 'options', data: [{ label: 'A' }, { label: 'B' }] }),
    'options  A | B',
  );
  assert.match(
    describeEvent({
      event: 'action',
      data: { kind: 'BOOK', doctor: { nameEn: 'Dr. S' }, startsAt: 's', fee: 400, expiresAt: 'e' },
    }),
    /BOOK Dr\. S s fee=400/,
  );
  assert.equal(describeEvent({ event: 'done', data: {} }), 'done');
  assert.match(
    describeEvent({ event: 'error', data: { code: 'AI_TIMEOUT', message: 'm' } }),
    /AI_TIMEOUT: m/,
  );
  assert.match(describeEvent({ event: 'x', data: 1 }), /^x 1$/);
});

test('covers the three demo intents in English and Arabic', () => {
  assert.equal(DEMO_PROMPTS.length, 4);
  assert.ok(DEMO_PROMPTS.some((prompt) => typeof prompt === 'string' && /[؀-ۿ]/.test(prompt)));
  assert.ok(DEMO_PROMPTS.some((prompt) => typeof prompt === 'object' && prompt.pickFirstOption));
});
