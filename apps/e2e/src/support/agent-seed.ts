import { expect } from '@playwright/test';

import type { ApiClient } from '../fixtures/api-client';

interface SseEvent {
  event: string;
  data: unknown;
}

/** Parses a `text/event-stream` body into events (data JSON-decoded when it is JSON). */
function parseSse(text: string): SseEvent[] {
  return text.split(/\r?\n\r?\n/).flatMap((block) => {
    const lines = block.split(/\r?\n/);
    const event = lines
      .find((line) => line.startsWith('event:'))
      ?.slice(6)
      .trim();
    const raw = lines
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!event) return [];
    try {
      return [{ event, data: JSON.parse(raw) as unknown }];
    } catch {
      return [{ event, data: raw }];
    }
  });
}

interface Option {
  label: string;
}
interface ActionCard {
  actionId: string;
}

/**
 * Plays a booking through the real API with the fake AI (`AI_PROVIDER=fake`, never a real model):
 * a new patient asks for a dentist, picks an offered time and taps Confirm. Leaves one
 * conversation with tool calls and a confirmed booking, which the audit log must show as "Booked".
 *
 * `pick` chooses which offered time to take; the two language projects share one database, so
 * they take opposite ends of the list to avoid booking the same slot.
 */
export async function seedBookedConversation(
  api: ApiClient,
  patient: { fullName: string; email: string; password: string; locale: 'en' | 'ar' },
  pick: 'first' | 'last',
): Promise<{ conversationId: string }> {
  const signup = await api.post('/auth/signup', patient, { 'x-client': 'mobile' });
  expect(signup.status).toBe(201);
  const { accessToken } = signup.body as { accessToken: string };

  const first = parseSse(
    await api.postForText('/agent/messages', { text: 'Book me a dentist tomorrow' }, accessToken),
  );
  const meta = first.find((event) => event.event === 'meta')?.data as { conversationId: string };
  const options = first.find((event) => event.event === 'options')?.data as Option[] | undefined;
  expect(options?.length, 'the fake AI offered no free time').toBeGreaterThan(0);
  const chosen = pick === 'first' ? options?.at(0) : options?.at(-1);

  const second = parseSse(
    await api.postForText(
      '/agent/messages',
      { conversationId: meta.conversationId, text: chosen?.label },
      accessToken,
    ),
  );
  const card = second.find((event) => event.event === 'action')?.data as ActionCard | undefined;
  expect(card, 'the fake AI proposed no booking').toBeDefined();

  const confirm = await api.post(`/agent/actions/${card?.actionId}/confirm`, undefined, {
    'x-client': 'mobile',
    authorization: `Bearer ${accessToken}`,
  });
  expect(confirm.status).toBe(200);
  return { conversationId: meta.conversationId };
}
