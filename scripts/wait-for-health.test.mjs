import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

import { probe, waitForHealth } from './wait-for-health.mjs';

const SHA = '9ffba022330a7801676a3b550d8517300969d15e';

/** Answers like the deployed API: the old build first, then the new one after `switchAfter` calls. */
let calls = 0;
let switchAfter = 0;
let mode = 'json';
const server = createServer((_req, res) => {
  calls += 1;
  if (mode === 'error') {
    res.writeHead(503).end();
    return;
  }
  const version = calls > switchAfter ? SHA : 'old-sha';
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ status: 'ok', version, uptime: 1 }));
});
let url = '';

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/health`;
});

after(() => {
  server.close();
});

function reset(options) {
  calls = 0;
  switchAfter = options.switchAfter ?? 0;
  mode = options.mode ?? 'json';
}

test('probe returns null once the expected version is served', async () => {
  reset({});
  assert.equal(await probe(url, SHA), null);
});

test('probe reports the version still being served', async () => {
  reset({ switchAfter: 1 });
  assert.equal(await probe(url, SHA), 'version old-sha');
});

test('probe reports a non-200 status', async () => {
  reset({ mode: 'error' });
  assert.equal(await probe(url, SHA), 'HTTP 503');
});

test('probe reports an unreachable host instead of throwing', async () => {
  const status = await probe('http://127.0.0.1:1/health', SHA);
  assert.equal(typeof status, 'string');
});

test('waitForHealth keeps polling until the new build is live', async () => {
  reset({ switchAfter: 2 });
  const lines = [];
  const ok = await waitForHealth({
    url,
    expected: SHA,
    timeoutMs: 5_000,
    intervalMs: 10,
    log: (line) => lines.push(line),
  });
  assert.equal(ok, true);
  assert.equal(calls, 3);
  assert.match(lines.at(-1), /is healthy and serving/);
});

test('waitForHealth gives up after the timeout', async () => {
  reset({ switchAfter: Number.POSITIVE_INFINITY });
  const ok = await waitForHealth({ url, expected: SHA, timeoutMs: 100, intervalMs: 30 });
  assert.equal(ok, false);
  assert.ok(calls >= 2);
});
