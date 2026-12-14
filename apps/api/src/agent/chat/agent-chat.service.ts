import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

import {
  DEMO_AGENT_MESSAGES_PER_DAY,
  detectLocale,
  ErrorCode,
  type AgentChatMessage,
  type AgentConversationResponse,
  type AgentMessageRequest,
  type AgentStreamEvent,
} from '@mawid/shared';

import { LLM_PROVIDER, type LlmProvider } from '../../ai/llm-provider';
import { stripDataBlocks } from '../../ai/prompt-format';
import { Clock } from '../../common/time/clock';
import { toAgentAction } from '../agent-actions.service';
import {
  AgentChatRepository,
  type ConversationRecord,
  type MessageRecord,
} from './agent-chat.repository';
import { AgentLoop } from './agent-loop';
import { actionCard } from './agent-options';
import {
  buildSystemPrompt,
  historyTurns,
  HISTORY_LIMIT,
  offeredOptions,
  storedOptions,
} from './agent-prompt';

import type { AuthPrincipal } from '../../auth/principal';
import type { ToolContext } from '../tools/agent-tool';

/** Whole-turn budget (issue MAW-20): model steps and tool calls together. */
export const AGENT_TURN_TIMEOUT_MS = 25_000;
/** Rolling window of the demo assistant quota. */
const DEMO_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Messages `GET /agent/conversations/me` returns for resume. */
export const RESUME_MESSAGE_LIMIT = 50;

/** Overrides for tests (a short timeout without waiting 25 s). */
export const AGENT_CHAT_OPTIONS = Symbol('AGENT_CHAT_OPTIONS');
export interface AgentChatOptions {
  timeoutMs: number;
}

const TIMEOUT_MESSAGE = 'The assistant took too long to answer. Please try again.';
const UNAVAILABLE_MESSAGE = 'The assistant is unavailable right now. Please try again later.';

const unavailable = () =>
  new ServiceUnavailableException({
    code: ErrorCode.AI_UNAVAILABLE,
    message: 'The assistant is not available right now. You can still book from the app.',
  });

export interface AgentChat {
  events: AsyncIterable<AgentStreamEvent>;
}

/**
 * The patient's chat with the clinic's agent: conversation scoping, persistence and the event
 * stream around {@link AgentLoop}.
 *
 * Everything that can be refused is checked before the stream opens, so it is a normal JSON
 * error: 503 when no model is configured, 404 for a conversation that is not the patient's own.
 * The tool context is built here from the session (patient) and the stored conversation (clinic)
 * — never from the request body or the model (Standards §10).
 */
@Injectable()
export class AgentChatService {
  private readonly logger = new Logger(AgentChatService.name);
  private readonly timeoutMs: number;

  constructor(
    private readonly repo: AgentChatRepository,
    private readonly loop: AgentLoop,
    private readonly clock: Clock,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Optional() @Inject(AGENT_CHAT_OPTIONS) options?: AgentChatOptions,
  ) {
    this.timeoutMs = options?.timeoutMs ?? AGENT_TURN_TIMEOUT_MS;
  }

  /**
   * Stores the patient's message and returns the answer as a stream of events.
   *
   * @throws ServiceUnavailableException `AI_UNAVAILABLE` when no model is configured.
   * @throws NotFoundException `conversationId` is not one of the patient's conversations.
   * @throws HttpException 429 `DEMO_QUOTA_EXCEEDED` a demo user sent 30 messages in 24 hours.
   */
  async send(
    principal: AuthPrincipal,
    body: AgentMessageRequest,
    clientSignal: AbortSignal,
  ): Promise<AgentChat> {
    if (!this.llm.available) throw unavailable();
    await this.enforceDemoQuota(principal.userId);
    const conversation = await this.conversationFor(principal, body.conversationId);
    const history = await this.repo.recentMessages(conversation.id, HISTORY_LIMIT - 1);
    const fallback = history.findLast((message) => message.role === 'USER')?.locale ?? 'en';
    const locale = detectLocale(body.text, fallback);

    await this.repo.addMessage({
      conversationId: conversation.id,
      role: 'USER',
      content: body.text,
      locale,
    });
    // The answer row exists from the start so its id can be announced in `meta` and the tool
    // calls can link to it; it stays empty (invisible) until the answer is complete.
    const answer = await this.repo.addMessage({
      conversationId: conversation.id,
      role: 'ASSISTANT',
      content: '',
      locale,
    });
    const ctx: ToolContext = {
      principal,
      clinicId: conversation.clinicId,
      conversationId: conversation.id,
      locale,
      timeZone: conversation.clinic.timeZone,
      messageId: answer.id,
    };
    return {
      events: this.answer(conversation, ctx, history, body.text, answer.id, clientSignal),
    };
  }

  /**
   * Caps the public demo accounts (shared by every visitor) so they cannot drain the model quota
   * (MAW-25). Real patients are never limited here. Checked before anything is stored.
   */
  private async enforceDemoQuota(userId: string): Promise<void> {
    if (!(await this.repo.isDemoUser(userId))) return;
    const since = new Date(this.clock.now().getTime() - DEMO_QUOTA_WINDOW_MS);
    const used = await this.repo.countUserMessagesSince(userId, since);
    if (used >= DEMO_AGENT_MESSAGES_PER_DAY) {
      throw new HttpException(
        {
          code: ErrorCode.DEMO_QUOTA_EXCEEDED,
          message: 'The demo assistant limit for today is reached. Please try again tomorrow.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** The patient's latest conversation with its recent messages, for resume. */
  async latest(principal: AuthPrincipal): Promise<AgentConversationResponse> {
    const id = await this.repo.latestConversationId(principal.userId);
    if (id === null) return { conversation: null };
    const messages = await this.repo.recentMessages(id, RESUME_MESSAGE_LIMIT);
    return { conversation: { id, messages: messages.map(toChatMessage) } };
  }

  private async conversationFor(
    principal: AuthPrincipal,
    conversationId: string | undefined,
  ): Promise<ConversationRecord> {
    if (conversationId !== undefined) {
      const found = await this.repo.findConversation(conversationId, principal.userId);
      if (!found) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Conversation not found',
        });
      }
      return found;
    }
    const clinicId = await this.repo.defaultClinicId();
    if (clinicId === null) throw unavailable();
    return this.repo.createConversation(principal.userId, clinicId);
  }

  private async *answer(
    conversation: ConversationRecord,
    ctx: ToolContext,
    history: readonly MessageRecord[],
    text: string,
    messageId: string,
    clientSignal: AbortSignal,
  ): AsyncGenerator<AgentStreamEvent> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const signal = AbortSignal.any([timeout, clientSignal]);
    yield {
      event: 'meta',
      data: { conversationId: conversation.id, messageId, locale: ctx.locale },
    };
    try {
      const run = this.loop.run({
        ctx,
        timeZone: conversation.clinic.timeZone,
        system: buildSystemPrompt(
          conversation.clinic,
          this.clock.now(),
          ctx.locale,
          offeredOptions(history),
        ),
        turns: [...historyTurns(history), { role: 'user', text }],
        signal,
      });
      let step = await run.next();
      while (!step.done) {
        yield step.value;
        step = await run.next();
      }
      const result = step.value;
      if (result.options.length > 0) yield { event: 'options', data: result.options };
      if (result.action) yield { event: 'action', data: actionCard(result.action) };
      await this.repo.completeMessage(messageId, {
        content: result.text,
        ...(result.options.length > 0 ? { options: result.options } : {}),
        actionId: result.action?.id ?? null,
      });
      yield { event: 'done', data: { messageId } };
    } catch (error) {
      await this.repo.deleteMessage(messageId).catch((cleanup: unknown) => {
        this.logger.error({ err: cleanup }, 'Could not remove an unfinished agent answer');
      });
      if (clientSignal.aborted) return; // nobody is listening any more
      const code = timeout.aborted ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE';
      // Provider and tool internals stay in the log; the patient gets a stable code.
      this.logger.error({ err: error, code, provider: this.llm.name }, 'Agent turn failed');
      const message = code === 'AI_TIMEOUT' ? TIMEOUT_MESSAGE : UNAVAILABLE_MESSAGE;
      yield { event: 'error', data: { code, message } };
    }
  }
}

function toChatMessage(message: MessageRecord): AgentChatMessage {
  return {
    id: message.id,
    role: message.role === 'USER' ? 'user' : 'assistant',
    // Answers stored before MAW-35 may hold an echoed data block: the patient never sees it.
    content: message.role === 'USER' ? message.content : stripDataBlocks(message.content),
    locale: message.locale,
    createdAt: message.createdAt.toISOString(),
    options: storedOptions(message.options),
    action: message.action ? toAgentAction(message.action) : null,
  };
}
