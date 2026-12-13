import { Logger } from '@nestjs/common';

import {
  GEMINI_MAX_OUTPUT_TOKENS,
  GeminiProvider,
  toFunctionDeclarations,
  toGeminiContents,
  type StreamingFetch,
  type StreamingFetchResponse,
} from './gemini.provider';
import { LlmError, type LlmEvent, type LlmToolRequest } from './llm-provider';

const KEY = 'test-key-not-real';
const request: LlmToolRequest = {
  system: 'You are the booking assistant.',
  turns: [{ role: 'user', text: 'Book me a dentist' }],
  tools: [
    {
      name: 'search_doctors',
      description: 'Find doctors',
      parameters: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: { specialty: { type: 'string' } },
        additionalProperties: false,
      },
    },
  ],
};

function sse(...payloads: unknown[]): string {
  return payloads.map((payload) => `data: ${JSON.stringify(payload)}\n\n`).join('');
}

function response(status: number, body = '', headers: Record<string, string> = {}) {
  const cancel = jest.fn().mockResolvedValue(undefined);
  const res: StreamingFetchResponse = {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    body: {
      cancel,
      async *[Symbol.asyncIterator]() {
        await Promise.resolve();
        yield new TextEncoder().encode(body);
      },
    },
  };
  return { res, cancel };
}

function setup(...responses: (StreamingFetchResponse | Error)[]) {
  const fetch = jest.fn<ReturnType<StreamingFetch>, Parameters<StreamingFetch>>();
  for (const next of responses) {
    if (next instanceof Error) fetch.mockRejectedValueOnce(next);
    else fetch.mockResolvedValueOnce(next);
  }
  const sleep = jest.fn().mockResolvedValue(undefined);
  const provider = new GeminiProvider({ apiKey: KEY, model: 'gemini-test', fetch, sleep });
  return { fetch, sleep, provider };
}

async function collect(stream: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const all: LlmEvent[] = [];
  for await (const event of stream) all.push(event);
  return all;
}

describe('toGeminiContents', () => {
  it('maps turns, sends tool results as functionResponse, replays signatures, merges and trims', () => {
    expect(
      toGeminiContents([
        { role: 'model', text: 'dropped: a leading model turn', toolCalls: [] },
        { role: 'user', text: 'a' },
        { role: 'user', text: 'b' },
        {
          role: 'model',
          text: '',
          toolCalls: [{ name: 'search_doctors', args: { specialty: 'dent' }, signature: 'sig' }],
        },
        { role: 'tool', results: [{ name: 'search_doctors', response: { ok: true } }] },
        { role: 'model', text: 'Done', toolCalls: [{ name: 'x', args: undefined }] },
        { role: 'tool', results: [] },
      ]),
    ).toEqual([
      { role: 'user', parts: [{ text: 'a' }, { text: 'b' }] },
      {
        role: 'model',
        parts: [
          {
            functionCall: { name: 'search_doctors', args: { specialty: 'dent' } },
            thoughtSignature: 'sig',
          },
        ],
      },
      {
        role: 'user',
        parts: [{ functionResponse: { name: 'search_doctors', response: { ok: true } } }],
      },
      { role: 'model', parts: [{ text: 'Done' }, { functionCall: { name: 'x', args: {} } }] },
    ]);
  });
});

describe('toFunctionDeclarations', () => {
  it('sends the JSON schema as parametersJsonSchema without the $schema marker', () => {
    expect(toFunctionDeclarations(request.tools)).toEqual([
      {
        name: 'search_doctors',
        description: 'Find doctors',
        parametersJsonSchema: {
          type: 'object',
          properties: { specialty: { type: 'string' } },
          additionalProperties: false,
        },
      },
    ]);
  });
});

describe('GeminiProvider', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('streams text and function calls, skipping thoughts, and reports usage', async () => {
    const body = sse(
      {
        candidates: [
          { content: { parts: [{ text: 'thinking', thought: true }, { text: 'Let me ' }] } },
        ],
      },
      { candidates: [{ content: { parts: [{ text: 'check.' }] } }] },
      {
        candidates: [
          {
            content: {
              parts: [
                {
                  functionCall: { name: 'search_doctors', args: { specialty: 'dent' } },
                  thoughtSignature: 's1',
                },
                { functionCall: { name: 'list_my_bookings' } },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 8 },
      },
      {},
    );
    const { fetch, provider } = setup(response(200, body).res);
    await expect(collect(provider.generateWithTools(request))).resolves.toEqual([
      { type: 'text', text: 'Let me ' },
      { type: 'text', text: 'check.' },
      {
        type: 'tool_call',
        call: { name: 'search_doctors', args: { specialty: 'dent' }, signature: 's1' },
      },
      { type: 'tool_call', call: { name: 'list_my_bookings', args: {} } },
      { type: 'usage', usage: { inputTokens: 120, outputTokens: 8 } },
    ]);

    const [url, init] = fetch.mock.calls[0] ?? ['', { method: '', headers: {}, body: '{}' }];
    expect(url).toMatch(/\/models\/gemini-test:streamGenerateContent\?alt=sse$/);
    // Security: the key travels in a header only, never in the URL.
    expect(url).not.toContain(KEY);
    expect(init.headers['x-goog-api-key']).toBe(KEY);
    const sent = JSON.parse(init.body) as Record<string, unknown>;
    expect(sent).toMatchObject({
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: 'user', parts: [{ text: 'Book me a dentist' }] }],
      tools: [{ functionDeclarations: [{ name: 'search_doctors' }] }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig: { maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS },
    });
  });

  it('retries once on a 5xx, a short 429 and a network error before any output', async () => {
    const ok = sse({ candidates: [{ content: { parts: [{ text: 'Hi' }] } }] });
    for (const first of [
      response(503).res,
      response(429, '', { 'retry-after': '1' }).res,
      new Error('ECONNRESET'),
    ]) {
      const { fetch, sleep, provider } = setup(first, response(200, ok).res);
      await expect(collect(provider.generateWithTools(request))).resolves.toEqual([
        { type: 'text', text: 'Hi' },
      ]);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(sleep).toHaveBeenCalledTimes(1);
    }
  });

  it('gives up after the retry, as rate_limited or unavailable, without leaking details', async () => {
    const limited = setup(response(429).res, response(429).res);
    const error = await collect(limited.provider.generateWithTools(request)).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(LlmError);
    expect((error as LlmError).kind).toBe('rate_limited');

    const down = setup(response(500).res, response(502).res);
    await expect(collect(down.provider.generateWithTools(request))).rejects.toMatchObject({
      kind: 'unavailable',
    });

    const network = setup(new Error('ECONNRESET'), new Error('ECONNRESET'));
    const failure = await collect(network.provider.generateWithTools(request)).catch(
      (e: unknown) => e,
    );
    expect(failure).toBeInstanceOf(LlmError);
    expect(String(failure)).not.toContain(KEY);
  });

  it('does not wait out a long Retry-After and does not retry a 4xx', async () => {
    const long = setup(response(429, '', { 'retry-after': '30' }).res);
    await expect(collect(long.provider.generateWithTools(request))).rejects.toMatchObject({
      kind: 'rate_limited',
    });
    expect(long.sleep).not.toHaveBeenCalled();

    const bad = setup(response(400).res);
    await expect(collect(bad.provider.generateWithTools(request))).rejects.toThrow('HTTP 400');
    expect(bad.fetch).toHaveBeenCalledTimes(1);
  });

  it('fails on an error chunk or malformed data, and cancels the body', async () => {
    const { res, cancel } = response(200, sse({ error: { code: 500 } }));
    const { provider } = setup(res);
    await expect(collect(provider.generateWithTools(request))).rejects.toBeInstanceOf(LlmError);
    expect(cancel).toHaveBeenCalled();

    const garbled = setup(response(200, 'data: {not json\n\n').res);
    await expect(collect(garbled.provider.generateWithTools(request))).rejects.toBeInstanceOf(
      LlmError,
    );
  });

  it('fails when the response has no body', async () => {
    const { res } = response(200);
    const { provider } = setup({ ...res, body: null });
    await expect(collect(provider.generateWithTools(request))).rejects.toThrow('no body');
  });

  it('rethrows the abort reason when the caller aborts', async () => {
    const abort = new AbortController();
    const reason = new Error('turn timed out');
    const fetch: StreamingFetch = () => {
      abort.abort(reason);
      return Promise.reject(new Error('aborted fetch'));
    };
    const provider = new GeminiProvider({ apiKey: KEY, model: 'm', fetch });
    await expect(
      collect(provider.generateWithTools(request, { signal: abort.signal })),
    ).rejects.toBe(reason);
  });
});
