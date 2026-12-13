import { setTimeout as sleepFor } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import { z } from 'zod';

import {
  LlmError,
  type LlmCallOptions,
  type LlmEvent,
  type LlmProvider,
  type LlmToolDeclaration,
  type LlmToolRequest,
  type LlmTurn,
  type LlmUsage,
} from './llm-provider';
import { readSseData } from './sse-reader';

export const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
/** Low temperature: the agent should follow the rules and the tools, not be creative. */
export const GEMINI_TEMPERATURE = 0.2;
/** Output cap per model step (Standards §10: output length capped). */
export const GEMINI_MAX_OUTPUT_TOKENS = 1024;
/** 1 try + 1 retry on 429/5xx/network, only before any output (a started step cannot be replayed). */
export const GEMINI_MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 500;
/** A longer `Retry-After` than this means "rate limited" instead of a retry inside the 25 s turn. */
const MAX_RETRY_AFTER_MS = 2_000;

/** A readable, cancellable response body (Node's `ReadableStream` is both). */
export interface StreamBody extends AsyncIterable<Uint8Array> {
  cancel: () => Promise<void>;
}

/** The parts of a fetch response this provider reads (structural, see DocuBot ADR 0006). */
export interface StreamingFetchResponse {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  body: StreamBody | null;
}

export type StreamingFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<StreamingFetchResponse>;

const globalFetch: StreamingFetch = (url, init) =>
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  fetch(url, init) as Promise<StreamingFetchResponse>;

const PartSchema = z.object({
  text: z.string().optional(),
  thought: z.boolean().optional(),
  thoughtSignature: z.string().optional(),
  functionCall: z.object({ name: z.string(), args: z.unknown().optional() }).optional(),
});

/** One `data:` payload of `streamGenerateContent?alt=sse`. Unknown fields are ignored. */
const StreamChunkSchema = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(PartSchema).optional() }).optional() }))
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
  error: z.unknown().optional(),
});

type GeminiPart =
  | { text: string }
  | { functionCall: { name: string; args: unknown }; thoughtSignature?: string }
  | { functionResponse: { name: string; response: Record<string, unknown> } };
interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

/**
 * Turns → Gemini `contents`. Tool results travel as `functionResponse` parts of a user turn (the
 * API's convention). Neighbouring turns with the same role are merged (Gemini wants alternation:
 * e.g. a question whose answer failed and was never stored) and leading model turns are dropped.
 */
export function toGeminiContents(turns: readonly LlmTurn[]): GeminiContent[] {
  const contents: GeminiContent[] = [];
  for (const turn of turns) {
    const content = toContent(turn);
    if (content.parts.length === 0) continue;
    const last = contents.at(-1);
    if (last?.role === content.role) {
      last.parts.push(...content.parts);
    } else if (contents.length > 0 || content.role === 'user') {
      contents.push(content);
    }
  }
  return contents;
}

function toContent(turn: LlmTurn): GeminiContent {
  switch (turn.role) {
    case 'user':
      return { role: 'user', parts: [{ text: turn.text }] };
    case 'model':
      return {
        role: 'model',
        parts: [
          ...(turn.text === '' ? [] : [{ text: turn.text }]),
          ...turn.toolCalls.map((call) => ({
            functionCall: { name: call.name, args: call.args ?? {} },
            ...(call.signature === undefined ? {} : { thoughtSignature: call.signature }),
          })),
        ],
      };
    case 'tool':
      return {
        role: 'user',
        parts: turn.results.map((result) => ({
          functionResponse: { name: result.name, response: result.response },
        })),
      };
  }
}

/**
 * Tool declarations for Gemini. `parametersJsonSchema` takes standard JSON Schema, so the schema
 * generated from each tool's Zod schema is sent as is, minus the `$schema` marker.
 */
export function toFunctionDeclarations(tools: readonly LlmToolDeclaration[]) {
  return tools.map((tool) => {
    const parameters = Object.fromEntries(
      Object.entries(tool.parameters).filter(([key]) => key !== '$schema'),
    );
    return { name: tool.name, description: tool.description, parametersJsonSchema: parameters };
  });
}

export interface GeminiOptions {
  apiKey: string;
  /** e.g. `gemini-3.5-flash-lite` (env `GEMINI_CHAT_MODEL`). */
  model: string;
  /** Injected in unit tests; the global `fetch` otherwise. */
  fetch?: StreamingFetch;
  /** Injected in unit tests so the retry does not really wait. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const defaultSleep = async (ms: number, signal?: AbortSignal): Promise<void> => {
  await sleepFor(ms, undefined, signal ? { signal } : undefined);
};

/**
 * Gemini with function calling (REST `streamGenerateContent`, `alt=sse`).
 *
 * One call = one model step: text streams out as it is generated and function calls arrive as
 * whole parts. The agent loop runs the tools and calls again. Bounded by the caller's signal
 * (the 25 s turn budget) and a single retry before any output on 429 (short `Retry-After`), 5xx
 * or a network error. Security: the API key travels only in the `x-goog-api-key` header and never
 * appears in a URL, error message or log line; prompts and answers are never logged either.
 */
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';
  readonly available = true;
  private readonly logger = new Logger(GeminiProvider.name);
  private readonly fetch: StreamingFetch;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(private readonly options: GeminiOptions) {
    this.fetch = options.fetch ?? globalFetch;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async *generateWithTools(
    request: LlmToolRequest,
    options: LlmCallOptions = {},
  ): AsyncGenerator<LlmEvent> {
    const { signal } = options;
    const fail = (error: unknown): never => {
      if (signal?.aborted === true) throw signal.reason;
      if (error instanceof LlmError) throw error;
      throw new LlmError('Gemini request failed', 'unavailable', { cause: error });
    };

    let response: StreamingFetchResponse;
    try {
      response = await this.connect(request, signal);
    } catch (error) {
      return fail(error);
    }
    const body = response.body;
    if (!body) return fail(new LlmError('Gemini returned no body', 'unavailable'));

    let usage: LlmUsage | undefined;
    try {
      for await (const data of readSseData(body)) {
        const parsed = StreamChunkSchema.safeParse(parseJson(data));
        if (!parsed.success || parsed.data.error !== undefined) {
          throw new LlmError('Gemini sent an error or malformed chunk', 'unavailable');
        }
        for (const part of parsed.data.candidates?.[0]?.content?.parts ?? []) {
          if (part.functionCall) {
            yield {
              type: 'tool_call',
              call: {
                name: part.functionCall.name,
                args: part.functionCall.args ?? {},
                ...(part.thoughtSignature === undefined
                  ? {}
                  : { signature: part.thoughtSignature }),
              },
            };
          } else if (part.text !== undefined && part.text !== '' && part.thought !== true) {
            // Thought summaries are internal reasoning, never part of the answer.
            yield { type: 'text', text: part.text };
          }
        }
        const meta = parsed.data.usageMetadata;
        if (meta) {
          usage = {
            inputTokens: meta.promptTokenCount ?? 0,
            outputTokens: meta.candidatesTokenCount ?? 0,
          };
        }
      }
    } catch (error) {
      await body.cancel().catch(() => undefined);
      return fail(error);
    }
    if (usage) yield { type: 'usage', usage };
  }

  /** Opens the stream, retrying once on a transient failure. */
  private async connect(
    request: LlmToolRequest,
    signal: AbortSignal | undefined,
  ): Promise<StreamingFetchResponse> {
    for (let attempt = 1; ; attempt++) {
      const last = attempt >= GEMINI_MAX_ATTEMPTS;
      let response: StreamingFetchResponse;
      try {
        response = await this.request(request, signal);
      } catch (error) {
        if (signal?.aborted === true || last) throw error;
        await this.retryAfter(RETRY_DELAY_MS, signal, 'network error');
        continue;
      }
      if (response.ok) return response;
      // Drain the body so the connection can be reused; its content is not logged.
      await response.body?.cancel().catch(() => undefined);
      const status = response.status;
      if (status === 429) {
        const header = Number(response.headers.get('retry-after') ?? Number.NaN);
        const wait = Number.isFinite(header) && header >= 0 ? header * 1000 : RETRY_DELAY_MS;
        if (last || wait > MAX_RETRY_AFTER_MS) {
          throw new LlmError('Gemini rate limit reached', 'rate_limited');
        }
        await this.retryAfter(wait, signal, 'HTTP 429');
        continue;
      }
      if (status >= 500 && !last) {
        await this.retryAfter(RETRY_DELAY_MS, signal, `HTTP ${status}`);
        continue;
      }
      throw new LlmError(`Gemini request failed with HTTP ${status}`, 'unavailable');
    }
  }

  private request(
    request: LlmToolRequest,
    signal: AbortSignal | undefined,
  ): Promise<StreamingFetchResponse> {
    return this.fetch(
      `${GEMINI_API_BASE_URL}/models/${this.options.model}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.options.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: toGeminiContents(request.turns),
          tools: [{ functionDeclarations: toFunctionDeclarations(request.tools) }],
          toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
          generationConfig: {
            temperature: GEMINI_TEMPERATURE,
            maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
          },
        }),
        ...(signal ? { signal } : {}),
      },
    );
  }

  private async retryAfter(
    ms: number,
    signal: AbortSignal | undefined,
    reason: string,
  ): Promise<void> {
    this.logger.warn(
      { provider: this.name, model: this.options.model, delayMs: ms },
      `Gemini request failed (${reason}); retrying once`,
    );
    await this.sleep(ms, signal);
  }
}

function parseJson(data: string): unknown {
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return null;
  }
}
