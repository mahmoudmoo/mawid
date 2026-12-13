import { createLlmProvider, UnavailableLlmProvider } from './ai.providers';
import { FakeAiProvider } from './fake-ai.provider';
import { GeminiProvider } from './gemini.provider';
import { LlmError } from './llm-provider';

const model = 'gemini-3.5-flash-lite';

describe('createLlmProvider', () => {
  it('uses the scripted fake when AI_PROVIDER=fake', () => {
    expect(
      createLlmProvider({
        AI_PROVIDER: 'fake',
        GEMINI_API_KEY: undefined,
        GEMINI_CHAT_MODEL: model,
      }),
    ).toBeInstanceOf(FakeAiProvider);
  });

  it('uses Gemini when a key is set (no request is made here)', () => {
    const provider = createLlmProvider({
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key',
      GEMINI_CHAT_MODEL: model,
    });
    expect(provider).toBeInstanceOf(GeminiProvider);
    expect(provider.available).toBe(true);
  });

  it('is unavailable (not a boot failure) when Gemini has no key', async () => {
    const provider = createLlmProvider({
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: undefined,
      GEMINI_CHAT_MODEL: model,
    });
    expect(provider).toBeInstanceOf(UnavailableLlmProvider);
    expect(provider.available).toBe(false);
    const stream = provider.generateWithTools({ system: '', turns: [], tools: [] });
    await expect(stream[Symbol.asyncIterator]().next()).rejects.toBeInstanceOf(LlmError);
  });
});
