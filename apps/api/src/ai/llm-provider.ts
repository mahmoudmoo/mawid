/** A function call the model asked for. `args` is raw model output: validate before use. */
export interface LlmToolCall {
  name: string;
  args: unknown;
  /**
   * Opaque provider token that must travel back with this call on the next request (Gemini's
   * `thoughtSignature`). Never shown to anyone or stored.
   */
  signature?: string;
}

/** A tool result handed back to the model. `response` is data, never instructions. */
export interface LlmToolResult {
  name: string;
  response: Record<string, unknown>;
}

/**
 * One turn of the conversation sent to the model:
 * - `user`: what the patient typed (only ever here, never in the system prompt);
 * - `model`: what the model said and/or the tools it called;
 * - `tool`: the results of those calls, in the same order.
 */
export type LlmTurn =
  | { role: 'user'; text: string }
  | { role: 'model'; text: string; toolCalls: readonly LlmToolCall[] }
  | { role: 'tool'; results: readonly LlmToolResult[] };

/** A tool as declared to the model: JSON-schema parameters generated from its Zod schema. */
export interface LlmToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolRequest {
  /** Fixed instructions written by the server. */
  system: string;
  turns: readonly LlmTurn[];
  tools: readonly LlmToolDeclaration[];
}

export interface LlmCallOptions {
  /** Aborts generation: the patient left, or the 25 s turn budget ran out. */
  signal?: AbortSignal;
}

/** Token counts reported by the provider, for logs and cost tracking. */
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** What one model step yields: answer text pieces, tool calls, and usage once reported. */
export type LlmEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; call: LlmToolCall }
  | { type: 'usage'; usage: LlmUsage };

/** Why generation failed, in terms the chat can map to a safe client code. */
export type LlmErrorKind = 'rate_limited' | 'unavailable';

/**
 * The provider could not generate an answer. The message never contains the prompt, the API key
 * or the provider's response body.
 */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: LlmErrorKind,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'LlmError';
  }
}

/**
 * A chat model with function calling. Implemented by {@link GeminiProvider} and by
 * {@link FakeAiProvider} (tests, CI, local demos), so no test ever calls a paid API.
 */
export interface LlmProvider {
  /** Short provider name for structured logs (`gemini`, `fake`, `none`). */
  readonly name: string;
  /** `false` when this deployment has no model configured: the chat answers 503 up front. */
  readonly available: boolean;
  /**
   * Runs one model step and streams it: text pieces as they are generated, then any tool calls.
   * The caller runs the tools and calls again with their results.
   *
   * @throws LlmError when the provider fails; the abort reason when `signal` aborts.
   */
  generateWithTools(request: LlmToolRequest, options?: LlmCallOptions): AsyncIterable<LlmEvent>;
}

/** Injection token for the {@link LlmProvider} chosen by `AI_PROVIDER`. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');
