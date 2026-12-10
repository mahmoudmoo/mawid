#!/usr/bin/env node
/**
 * Post-deploy smoke test used by .github/workflows/deploy.yml.
 *
 * Polls `GET <url>` until it answers 200 with `version` equal to the expected commit SHA, so the
 * job only goes green once the new build — not the previous one still serving at the edge — is
 * live. Fails after the timeout (default 10 minutes).
 *
 * Usage: node scripts/wait-for-health.mjs <health-url> <expected-version> [timeout-seconds]
 * `HEALTH_POLL_INTERVAL_MS` (env) overrides the 10 s poll interval (the tests use it).
 */
import { fileURLToPath } from 'node:url';

/**
 * One probe of the health URL.
 *
 * @param {string} url
 * @param {string} expected
 * @returns {Promise<string | null>} null once the expected build is live, otherwise a short status
 */
export async function probe(url, expected) {
  try {
    const res = await fetch(url, {
      headers: { 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status !== 200) return `HTTP ${res.status}`;
    const body = await res.json();
    return body?.version === expected ? null : `version ${String(body?.version)}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Polls until the expected version is live or the deadline passes.
 *
 * @param {{ url: string, expected: string, timeoutMs: number, intervalMs: number,
 *   log?: (line: string) => void }} options
 * @returns {Promise<boolean>} true when the expected version answered in time
 */
export async function waitForHealth({ url, expected, timeoutMs, intervalMs, log = () => {} }) {
  const deadline = Date.now() + timeoutMs;
  for (let attempt = 1; ; attempt += 1) {
    const status = await probe(url, expected);
    if (status === null) {
      log(`${url} is healthy and serving ${expected}`);
      return true;
    }
    log(`attempt ${attempt}: ${status}; waiting for ${expected}`);
    if (Date.now() + intervalMs > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

async function main() {
  const [url, expected, timeoutArg = '600'] = process.argv.slice(2);
  if (!url || !expected) {
    process.stderr.write(
      'usage: wait-for-health.mjs <health-url> <expected-version> [timeout-s]\n',
    );
    process.exit(2);
  }
  const ok = await waitForHealth({
    url,
    expected,
    timeoutMs: Number(timeoutArg) * 1000,
    intervalMs: Number(process.env.HEALTH_POLL_INTERVAL_MS ?? 10_000),
    log: (line) => process.stdout.write(`${line}\n`),
  });
  if (!ok) {
    process.stderr.write(`timed out: ${url} never reported version ${expected}\n`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
