import { Global, Module } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { createLlmProvider } from './ai.providers';
import { LLM_PROVIDER, type LlmProvider } from './llm-provider';

/**
 * Provides {@link LLM_PROVIDER}, chosen by `AI_PROVIDER` in a factory. Feature code injects the
 * token, never a concrete class, so tests and CI run on the fake provider without code changes.
 */
@Global()
@Module({
  providers: [
    {
      provide: LLM_PROVIDER,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): LlmProvider =>
        createLlmProvider({
          AI_PROVIDER: config.get('AI_PROVIDER'),
          GEMINI_API_KEY: config.get('GEMINI_API_KEY'),
          GEMINI_CHAT_MODEL: config.get('GEMINI_CHAT_MODEL'),
        }),
    },
  ],
  exports: [LLM_PROVIDER],
})
export class AiModule {}
