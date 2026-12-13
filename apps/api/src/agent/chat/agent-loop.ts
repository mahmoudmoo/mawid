import { Inject, Injectable } from '@nestjs/common';

import {
  AGENT_MAX_TOOL_CALLS,
  AgentActionSchema,
  type AgentAction,
  type AgentOption,
  type AgentStreamEvent,
  type Locale,
} from '@mawid/shared';

import {
  LLM_PROVIDER,
  type LlmProvider,
  type LlmToolCall,
  type LlmToolResult,
  type LlmTurn,
} from '../../ai/llm-provider';
import { DataBlockStripper, tidy } from '../../ai/prompt-format';
import { AgentToolRegistry } from '../tools/agent-tool.registry';
import { optionsFromSlots, type ToolSlot } from './agent-options';

import type { ToolContext } from '../tools/agent-tool';

/** What the patient reads when the model needed more than 6 tool calls (Standards §10). */
export const TOO_MANY_STEPS_REPLY: Record<Locale, string> = {
  en: "Sorry, I couldn't finish that. Could you tell me the doctor or specialty and the day you prefer?",
  ar: 'معلش، معرفتش أكمل الطلب ده. ممكن تقولي الدكتور أو التخصص واليوم اللي يناسبك؟',
};

/** What the patient reads when the model ended its turn without saying anything. */
export const EMPTY_REPLY: Record<Locale, string> = {
  en: 'Sorry, I did not get that. Could you say it another way?',
  ar: 'معلش، مفهمتش. ممكن تقولها بطريقة تانية؟',
};

export interface LoopInput {
  ctx: ToolContext;
  /** Clinic zone, for the labels of the quick replies. */
  timeZone: string;
  system: string;
  /** History, ending with the patient's new message. */
  turns: readonly LlmTurn[];
  signal: AbortSignal;
}

export interface LoopResult {
  text: string;
  options: AgentOption[];
  action: AgentAction | null;
}

/** Stream events the loop produces (the service adds `meta`, `done` and `error`). */
export type LoopEvent = Extract<AgentStreamEvent, { event: 'token' | 'tool' }>;

/**
 * The function-calling loop of one patient message.
 *
 * Each round asks the model for a step and streams its text. If it asked for tools, each call
 * goes through {@link AgentToolRegistry.run} — allow-list, Zod validation (invalid args are
 * returned to the model as an error, never "fixed"), patient scoping, audit — and the results are
 * appended for the next round. It ends with the model's final answer, or after
 * {@link AGENT_MAX_TOOL_CALLS} tool calls with a polite fallback, so a confused or manipulated
 * model cannot spin. Nothing here can change a booking: the strongest tool only proposes.
 */
@Injectable()
export class AgentLoop {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly registry: AgentToolRegistry,
  ) {}

  async *run(input: LoopInput): AsyncGenerator<LoopEvent, LoopResult> {
    const { ctx, signal } = input;
    const tools = this.registry
      .definitions()
      .map(({ name, description, parameters }) => ({ name, description, parameters }));
    const turns: LlmTurn[] = [...input.turns];
    let text = '';
    let toolCalls = 0;
    let slots: ToolSlot[] = [];
    let action: AgentAction | null = null;

    for (;;) {
      let stepText = '';
      const calls: LlmToolCall[] = [];
      // Echoed `<data>` blocks are cut before anything is streamed, stored or fed back (MAW-35).
      const stripper = new DataBlockStripper();
      for await (const event of this.llm.generateWithTools(
        { system: input.system, turns, tools },
        { signal },
      )) {
        if (event.type === 'text') {
          const clean = stripper.push(event.text);
          stepText += clean;
          if (clean !== '') yield { event: 'token', data: clean };
        } else if (event.type === 'tool_call') {
          calls.push(event.call);
        }
      }
      const rest = stripper.flush();
      stepText += rest;
      if (rest !== '') yield { event: 'token', data: rest };
      text += stepText;
      if (calls.length === 0) break;

      if (toolCalls + calls.length > AGENT_MAX_TOOL_CALLS) {
        const reply = `${text === '' ? '' : '\n\n'}${TOO_MANY_STEPS_REPLY[ctx.locale]}`;
        text += reply;
        yield { event: 'token', data: reply };
        slots = [];
        break;
      }

      turns.push({ role: 'model', text: stepText, toolCalls: calls });
      const results: LlmToolResult[] = [];
      for (const call of calls) {
        signal.throwIfAborted();
        toolCalls++;
        const run = await this.registry.run(ctx, call.name, call.args);
        yield {
          event: 'tool',
          data: { name: call.name, args: run.args, ok: run.outcome.ok, summary: run.summary },
        };
        results.push({ name: call.name, response: { ...run.outcome } });
        if (run.outcome.ok && call.name === 'get_availability') {
          slots = (run.outcome.data as { slots: ToolSlot[] }).slots;
        }
        if (run.outcome.ok && call.name.startsWith('propose_')) {
          action = AgentActionSchema.parse((run.outcome.data as { action: unknown }).action);
        }
      }
      turns.push({ role: 'tool', results });
    }

    text = tidy(text);
    if (text === '') {
      text = EMPTY_REPLY[ctx.locale];
      yield { event: 'token', data: text };
    }
    // Offered times become buttons, unless the turn ended with a card to confirm instead.
    const options = action === null ? optionsFromSlots(slots, ctx.locale, input.timeZone) : [];
    return { text, options, action };
  }
}
