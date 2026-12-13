import { FakeAiProvider } from './fake-ai.provider';
import { GeminiProvider } from './gemini.provider';
import { LlmError, type LlmEvent, type LlmProvider } from './llm-provider';

import type { Env } from '../config/env.schema';

export type AiProviderEnv = Pick<Env, 'AI_PROVIDER' | 'GEMINI_API_KEY' | 'GEMINI_CHAT_MODEL'>;

/**
 * Stands in when `AI_PROVIDER=gemini` but no key is set (e.g. a fresh Vercel project). The API
 * still boots and serves everything else; the chat checks `available` and answers 503
 * `AI_UNAVAILABLE` before opening a stream.
 */
export class UnavailableLlmProvider implements LlmProvider {
  readonly name = 'none';
  readonly available = false;

  // eslint-disable-next-line require-yield -- never yields: there is no model to ask
  async *generateWithTools(): AsyncGenerator<LlmEvent> {
    await Promise.resolve();
    throw new LlmError('No AI model is configured', 'unavailable');
  }
}

/** The provider named by the validated `AI_PROVIDER` env variable. */
export function createLlmProvider(env: AiProviderEnv): LlmProvider {
  if (env.AI_PROVIDER === 'fake') return new FakeAiProvider();
  if (env.GEMINI_API_KEY === undefined) return new UnavailableLlmProvider();
  return new GeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_CHAT_MODEL });
}
