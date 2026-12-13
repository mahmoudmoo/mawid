#!/usr/bin/env node
/**
 * Manual check of the AI agent against a running API with the REAL model (MAW-20). Not part of CI
 * and never run by tests (Standards §7): it costs model tokens. See docs/deploy.md →
 * "Checking the real model".
 *
 *   SMOKE_API_URL=https://… SMOKE_PASSWORD=… pnpm agent:smoke
 *
 * Signs in as a seeded patient, sends the demo prompts (booking in English, booking in Arabic, a
 * pick of the first offered time, a cancel request) and prints every Server-Sent Event, so the
 * output can be pasted into a PR. It never taps Confirm: no booking is changed.
 */

import { fileURLToPath } from 'node:url';

/** The demo prompts: each continues the conversation of the previous one. */
export const DEMO_PROMPTS = [
  'Book me a dentist tomorrow afternoon',
  'عايز احجز دكتور أسنان بكرة بعد الضهر',
  { pickFirstOption: true },
  'عايز الغي الحجز الجاي',
];

/** Parses a `text/event-stream` body into `{ event, data }` objects (data JSON-decoded). */
export function parseSse(text) {
  return text
    .split(/\r?\n\r?\n/)
    .map((block) => {
      const lines = block.split(/\r?\n/);
      const event = lines
        .find((line) => line.startsWith('event:'))
        ?.slice(6)
        .trim();
      const data = lines
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).replace(/^ /, ''))
        .join('\n');
      if (!event) return null;
      try {
        return { event, data: JSON.parse(data) };
      } catch {
        return { event, data };
      }
    })
    .filter((event) => event !== null);
}

/** One readable line per event; tokens are joined into the answer by the caller. */
export function describeEvent({ event, data }) {
  switch (event) {
    case 'meta':
      return `meta     conversation=${data.conversationId} locale=${data.locale}`;
    case 'tool':
      return `tool     ${data.ok ? 'ok ' : 'ERR'} ${data.name}(${JSON.stringify(data.args)}) → ${data.summary}`;
    case 'options':
      return `options  ${data.map((option) => option.label).join(' | ')}`;
    case 'action':
      return `action   ${data.kind} ${data.doctor.nameEn} ${data.startsAt} fee=${data.fee} (pending until ${data.expiresAt})`;
    case 'done':
      return 'done';
    case 'error':
      return `error    ${data.code}: ${data.message}`;
    default:
      return `${event} ${JSON.stringify(data)}`;
  }
}

async function main() {
  const api = (process.env.SMOKE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const email = process.env.SMOKE_EMAIL ?? 'rana.samy@mawid.example';
  const password = process.env.SMOKE_PASSWORD ?? process.env.SEED_DEMO_PASSWORD;
  if (!password) throw new Error('Set SMOKE_PASSWORD (the seeded demo password).');

  const login = await fetch(`${api}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client': 'mobile' },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error(`Login failed: HTTP ${login.status}`);
  const { accessToken } = await login.json();

  let conversationId;
  let options = [];
  for (const prompt of DEMO_PROMPTS) {
    const text = typeof prompt === 'string' ? prompt : options[0]?.label;
    if (!text) {
      process.stdout.write('\n(no option was offered to pick)\n');
      continue;
    }
    process.stdout.write(`\n> ${text}\n`);
    const started = Date.now();
    const res = await fetch(`${api}/agent/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-client': 'mobile',
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(conversationId ? { conversationId, text } : { text }),
    });
    if (!res.ok) {
      process.stdout.write(`HTTP ${res.status} ${await res.text()}\n`);
      continue;
    }
    const events = parseSse(await res.text());
    let answer = '';
    for (const event of events) {
      if (event.event === 'token') {
        answer += event.data;
        continue;
      }
      if (event.event === 'meta') conversationId = event.data.conversationId;
      if (event.event === 'options') options = event.data;
      process.stdout.write(`  ${describeEvent(event)}\n`);
    }
    process.stdout.write(`  answer   ${answer.trim()}\n  (${Date.now() - started} ms)\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((error) => {
    process.stderr.write(`agent:smoke failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
