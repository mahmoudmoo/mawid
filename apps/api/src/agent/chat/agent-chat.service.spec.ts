import { Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { type AgentAction, type AgentStreamEvent, AgentStreamEventSchema } from '@mawid/shared';

import { OFFERED_OPTIONS, readDataBlocks } from '../../ai/prompt-format';
import { Clock } from '../../common/time/clock';
import { AgentChatService } from './agent-chat.service';

import type { LlmProvider } from '../../ai/llm-provider';
import type { AgentChatRepository, MessageRecord } from './agent-chat.repository';
import type { AgentLoop, LoopInput, LoopResult } from './agent-loop';

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };
const NOW = new Date('2026-12-09T08:00:00Z');
const SUN_16 = '2026-12-13T16:00:00+02:00';
const conversation = {
  id: 'cv1',
  clinicId: 'c1',
  clinic: { name: 'Smile Care', nameAr: 'سمايل كير', timeZone: 'Africa/Cairo' },
};
const doctor = {
  id: 'd1',
  nameEn: 'Dr. Sara',
  nameAr: 'د. سارة',
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  feeEgp: 400,
};
const action: AgentAction = {
  id: 'act1',
  kind: 'BOOK',
  status: 'PENDING',
  expiresAt: '2026-12-09T08:10:00.000Z',
  doctor,
  startsAt: SUN_16,
  endsAt: '2026-12-13T16:30:00+02:00',
  timeZone: 'Africa/Cairo',
  booking: null,
};
const options = [{ doctorId: 'd1', startsAt: SUN_16, label: 'Dr. Sara · Sun 4:00 PM' }];
/** An answer stored before MAW-35, with the data block the model echoed. */
const LEAKED = `Pick one\n\n<data kind="offered_options">\n[{"doctorId":"d1","startsAt":"${SUN_16}"}]\n</data>`;

function message(overrides: Partial<MessageRecord>): MessageRecord {
  return {
    id: 'm0',
    role: 'USER',
    content: 'hello',
    locale: 'en',
    options: null,
    createdAt: NOW,
    action: null,
    ...overrides,
  };
}

type LoopScript = (
  input: LoopInput,
) => AsyncGenerator<Extract<AgentStreamEvent, { event: 'token' | 'tool' }>, LoopResult>;

function setup(script?: LoopScript, available = true, timeoutMs?: number) {
  const repo = {
    isDemoUser: jest.fn().mockResolvedValue(false),
    countUserMessagesSince: jest.fn().mockResolvedValue(0),
    findConversation: jest.fn().mockResolvedValue(conversation),
    createConversation: jest.fn().mockResolvedValue(conversation),
    defaultClinicId: jest.fn().mockResolvedValue('c1'),
    latestConversationId: jest.fn().mockResolvedValue('cv1'),
    recentMessages: jest.fn().mockResolvedValue([]),
    addMessage: jest
      .fn()
      .mockResolvedValueOnce({ id: 'mUser' })
      .mockResolvedValueOnce({ id: 'mAnswer' }),
    completeMessage: jest.fn().mockResolvedValue(undefined),
    deleteMessage: jest.fn().mockResolvedValue(undefined),
  };
  const defaultScript: LoopScript = async function* () {
    await Promise.resolve();
    yield { event: 'tool', data: { name: 'search_doctors', args: {}, ok: true, summary: '1' } };
    yield { event: 'token', data: 'Here you go' };
    return { text: 'Here you go', options, action: null };
  };
  const loop = { run: jest.fn(script ?? defaultScript) };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const llm: LlmProvider = {
    name: 'fake',
    available,
    generateWithTools: jest.fn(),
  };
  const service = new AgentChatService(
    repo as unknown as AgentChatRepository,
    loop as unknown as AgentLoop,
    clock,
    llm,
    timeoutMs === undefined ? undefined : { timeoutMs },
  );
  return { repo, loop, service };
}

async function collect(events: AsyncIterable<AgentStreamEvent>): Promise<AgentStreamEvent[]> {
  const all: AgentStreamEvent[] = [];
  for await (const event of events) all.push(AgentStreamEventSchema.parse(event));
  return all;
}

describe('AgentChatService demo quota', () => {
  const body = { text: 'hello', conversationId: 'cv1' };

  it('lets a demo user send until the 30th message of the last 24 hours', async () => {
    const { repo, service } = setup();
    repo.isDemoUser.mockResolvedValue(true);
    repo.countUserMessagesSince.mockResolvedValue(29);

    await collect((await service.send(patient, body, new AbortController().signal)).events);

    expect(repo.countUserMessagesSince).toHaveBeenCalledWith(
      'p1',
      new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
    );
  });

  it('refuses the 31st message with 429 DEMO_QUOTA_EXCEEDED and stores nothing', async () => {
    const { repo, service } = setup();
    repo.isDemoUser.mockResolvedValue(true);
    repo.countUserMessagesSince.mockResolvedValue(30);

    await expect(service.send(patient, body, new AbortController().signal)).rejects.toMatchObject({
      status: 429,
      response: { code: 'DEMO_QUOTA_EXCEEDED' },
    });
    expect(repo.addMessage).not.toHaveBeenCalled();
  });

  it('never counts or limits a real patient', async () => {
    const { repo, service } = setup();
    repo.countUserMessagesSince.mockResolvedValue(500);

    await collect((await service.send(patient, body, new AbortController().signal)).events);

    expect(repo.countUserMessagesSince).not.toHaveBeenCalled();
  });
});

describe('AgentChatService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers 503 AI_UNAVAILABLE before anything is stored when no model is configured', async () => {
    const { repo, service } = setup(undefined, false);
    const error = await service
      .send(patient, { text: 'hi' }, new AbortController().signal)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
      code: 'AI_UNAVAILABLE',
    });
    expect(repo.addMessage).not.toHaveBeenCalled();
  });

  it("404s another patient's conversation without storing anything", async () => {
    const { repo, service } = setup();
    repo.findConversation.mockResolvedValueOnce(null);
    await expect(
      service.send(patient, { conversationId: 'cvX', text: 'hi' }, new AbortController().signal),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.findConversation).toHaveBeenCalledWith('cvX', 'p1');
    expect(repo.addMessage).not.toHaveBeenCalled();
  });

  it('starts a new conversation in the default clinic, or 503s when there is none', async () => {
    const { repo, service } = setup();
    await service.send(patient, { text: 'hi' }, new AbortController().signal);
    expect(repo.createConversation).toHaveBeenCalledWith('p1', 'c1');

    const empty = setup();
    empty.repo.defaultClinicId.mockResolvedValueOnce(null);
    await expect(
      empty.service.send(patient, { text: 'hi' }, new AbortController().signal),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('streams meta → loop events → options → done, and stores the answer', async () => {
    const { repo, loop, service } = setup();
    const chat = await service.send(
      patient,
      { conversationId: 'cv1', text: 'Book me a dentist' },
      new AbortController().signal,
    );
    const events = await collect(chat.events);
    expect(events.map((event) => event.event)).toEqual([
      'meta',
      'tool',
      'token',
      'options',
      'done',
    ]);
    expect(events[0]).toEqual({
      event: 'meta',
      data: { conversationId: 'cv1', messageId: 'mAnswer', locale: 'en' },
    });
    expect(repo.addMessage).toHaveBeenNthCalledWith(1, {
      conversationId: 'cv1',
      role: 'USER',
      content: 'Book me a dentist',
      locale: 'en',
    });
    expect(repo.addMessage).toHaveBeenNthCalledWith(2, expect.objectContaining({ content: '' }));
    expect(repo.completeMessage).toHaveBeenCalledWith('mAnswer', {
      content: 'Here you go',
      options,
      actionId: null,
    });

    // The tool context comes from the session and the stored conversation.
    const [[input]] = loop.run.mock.calls as [[LoopInput]];
    expect(input.ctx).toEqual({
      principal: patient,
      clinicId: 'c1',
      conversationId: 'cv1',
      locale: 'en',
      timeZone: 'Africa/Cairo',
      messageId: 'mAnswer',
    });
    expect(input.turns.at(-1)).toEqual({ role: 'user', text: 'Book me a dentist' });
    expect(input.system).not.toContain('Book me a dentist');
    expect(input.system).toContain('2026-12-09');
  });

  it('emits the confirm card and links the stored answer to the action', async () => {
    const { repo, service } = setup(async function* () {
      await Promise.resolve();
      yield { event: 'token', data: 'Confirm on the card' };
      return { text: 'Confirm on the card', options: [], action };
    });
    const chat = await service.send(patient, { text: 'that one' }, new AbortController().signal);
    const events = await collect(chat.events);
    expect(events.map((event) => event.event)).toEqual(['meta', 'token', 'action', 'done']);
    expect(events[2]).toEqual({
      event: 'action',
      data: {
        actionId: 'act1',
        kind: 'BOOK',
        doctor,
        startsAt: SUN_16,
        endsAt: action.endsAt,
        timeZone: 'Africa/Cairo',
        fee: 400,
        expiresAt: action.expiresAt,
        booking: null,
      },
    });
    expect(repo.completeMessage).toHaveBeenCalledWith('mAnswer', {
      content: 'Confirm on the card',
      actionId: 'act1',
    });
  });

  it('detects Arabic and passes the history (last 11 + the new message) to the loop', async () => {
    const { repo, loop, service } = setup();
    repo.recentMessages.mockResolvedValueOnce([
      message({ role: 'USER', content: 'hi' }),
      message({ id: 'm1', role: 'ASSISTANT', content: 'Hello!' }),
    ]);
    const chat = await service.send(
      patient,
      { conversationId: 'cv1', text: 'عايز احجز' },
      new AbortController().signal,
    );
    const [meta] = await collect(chat.events);
    expect(meta).toMatchObject({ data: { locale: 'ar' } });
    expect(repo.recentMessages).toHaveBeenCalledWith('cv1', 11);
    const [[input]] = loop.run.mock.calls as [[LoopInput]];
    expect(input.turns).toEqual([
      { role: 'user', text: 'hi' },
      { role: 'model', text: 'Hello!', toolCalls: [] },
      { role: 'user', text: 'عايز احجز' },
    ]);
  });

  it('gives offered options to the system prompt, never inside a model turn', async () => {
    const { repo, loop, service } = setup();
    repo.recentMessages.mockResolvedValueOnce([
      message({ role: 'USER', content: 'Book me a dentist' }),
      message({ id: 'm1', role: 'ASSISTANT', content: LEAKED, options }),
    ]);
    const chat = await service.send(
      patient,
      { conversationId: 'cv1', text: 'Dr. Sara · Sun 4:00 PM' },
      new AbortController().signal,
    );
    await collect(chat.events);
    const [[input]] = loop.run.mock.calls as [[LoopInput]];
    expect(JSON.parse(readDataBlocks(input.system, OFFERED_OPTIONS)[0] ?? '')).toEqual(options);
    expect(input.turns[1]).toEqual({ role: 'model', text: 'Pick one', toolCalls: [] });
    expect(JSON.stringify(input.turns)).not.toContain('<data');
  });

  it("keeps the previous message's language for a message without letters", async () => {
    const { repo, service } = setup();
    repo.recentMessages.mockResolvedValueOnce([message({ locale: 'ar' })]);
    const chat = await service.send(patient, { text: '16:00' }, new AbortController().signal);
    const [meta] = await collect(chat.events);
    expect(meta).toMatchObject({ data: { locale: 'ar' } });
  });

  it('turns a failure into an AI_UNAVAILABLE error event and drops the unfinished answer', async () => {
    const { repo, service } = setup(async function* () {
      await Promise.resolve();
      yield { event: 'token', data: 'Hel' };
      throw new Error('provider exploded: secret details');
    });
    const chat = await service.send(patient, { text: 'hi' }, new AbortController().signal);
    const events = await collect(chat.events);
    expect(events.map((event) => event.event)).toEqual(['meta', 'token', 'error']);
    expect(events[2]).toEqual({
      event: 'error',
      data: { code: 'AI_UNAVAILABLE', message: expect.any(String) as string },
    });
    expect(JSON.stringify(events)).not.toContain('secret details');
    expect(repo.deleteMessage).toHaveBeenCalledWith('mAnswer');
    expect(repo.completeMessage).not.toHaveBeenCalled();
  });

  it('reports AI_TIMEOUT when the turn budget runs out', async () => {
    const { service } = setup(
      async function* (input) {
        // Waits for the turn's signal like a slow model would.
        await new Promise<void>((_, reject) => {
          input.signal.addEventListener('abort', () => {
            reject(input.signal.reason as Error);
          });
        });
        yield { event: 'token', data: 'never' };
        return { text: '', options: [], action: null };
      },
      true,
      1,
    );
    const chat = await service.send(patient, { text: 'hi' }, new AbortController().signal);
    const events = await collect(chat.events);
    expect(events.at(-1)).toMatchObject({ event: 'error', data: { code: 'AI_TIMEOUT' } });
  });

  it('ends silently when the patient disconnects, still dropping the unfinished answer', async () => {
    const client = new AbortController();
    const { repo, service } = setup(async function* () {
      await Promise.resolve();
      client.abort(new Error('gone'));
      yield { event: 'token', data: 'x' };
      throw new Error('aborted');
    });
    const chat = await service.send(patient, { text: 'hi' }, client.signal);
    const events = await collect(chat.events);
    expect(events.map((event) => event.event)).toEqual(['meta', 'token']);
    expect(repo.deleteMessage).toHaveBeenCalledWith('mAnswer');
  });

  it('still reports the error if the unfinished answer cannot be removed', async () => {
    const { repo, service } = setup(async function* () {
      await Promise.resolve();
      yield { event: 'token', data: 'x' };
      throw new Error('boom');
    });
    repo.deleteMessage.mockRejectedValueOnce(new Error('db down'));
    const chat = await service.send(patient, { text: 'hi' }, new AbortController().signal);
    const events = await collect(chat.events);
    expect(events.at(-1)).toMatchObject({ event: 'error' });
  });

  describe('latest', () => {
    it('is null when the patient never chatted', async () => {
      const { repo, service } = setup();
      repo.latestConversationId.mockResolvedValueOnce(null);
      await expect(service.latest(patient)).resolves.toEqual({ conversation: null });
    });

    it('returns the messages with their options and confirm cards', async () => {
      const { repo, service } = setup();
      repo.recentMessages.mockResolvedValueOnce([
        message({ id: 'm1', role: 'USER', content: 'Book' }),
        message({ id: 'm2', role: 'ASSISTANT', content: LEAKED, options }),
        message({
          id: 'm3',
          role: 'ASSISTANT',
          content: 'Confirm',
          options: [{ bogus: true }],
          action: {
            id: 'act1',
            conversationId: 'cv1',
            patientId: 'p1',
            kind: 'BOOK',
            status: 'CONFIRMED',
            expiresAt: new Date(action.expiresAt),
            payload: {
              input: { doctorId: 'd1', startsAt: SUN_16 },
              card: {
                doctor,
                startsAt: SUN_16,
                endsAt: action.endsAt,
                timeZone: 'Africa/Cairo',
                booking: null,
              },
            },
          },
        }),
      ]);
      const { conversation: found } = await service.latest(patient);
      expect(repo.recentMessages).toHaveBeenCalledWith('cv1', 50);
      expect(found?.messages).toEqual([
        expect.objectContaining({ id: 'm1', role: 'user', options: [], action: null }),
        // A stored echo of a data block is cleaned on the way out (MAW-35).
        expect.objectContaining({
          id: 'm2',
          role: 'assistant',
          content: 'Pick one',
          options,
          action: null,
        }),
        expect.objectContaining({
          id: 'm3',
          options: [],
          action: { ...action, status: 'CONFIRMED' },
        }),
      ]);
      expect(found?.messages[0]?.createdAt).toBe(NOW.toISOString());
    });
  });
});
