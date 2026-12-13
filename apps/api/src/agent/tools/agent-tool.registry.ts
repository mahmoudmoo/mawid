import { performance } from 'node:perf_hooks';

import { HttpException, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { ErrorCode } from '@mawid/shared';

import { AgentRepository } from '../agent.repository';
import { type AgentTool, type ToolContext, ToolError, type ToolKind } from './agent-tool';
import { GetAvailabilityTool } from './get-availability.tool';
import { ListMyBookingsTool } from './list-my-bookings.tool';
import { ProposeBookingTool } from './propose-booking.tool';
import { ProposeCancelTool } from './propose-cancel.tool';
import { ProposeRescheduleTool } from './propose-reschedule.tool';
import { SearchDoctorsTool } from './search-doctors.tool';

/** Error codes the registry itself reports to the model. */
export const ToolErrorCode = {
  UNKNOWN_TOOL: 'UNKNOWN_TOOL',
  INVALID_ARGUMENTS: 'INVALID_ARGUMENTS',
} as const;

/** What the model gets back from a tool call. Errors are data for the model, never thrown. */
export type ToolOutcome =
  | { ok: true; data: unknown }
  | {
      ok: false;
      error: { code: string; message: string; details?: { path: string; message: string }[] };
    };

/** A finished tool call: what the model gets, plus the validated args and audit summary. */
export interface ToolRun {
  outcome: ToolOutcome;
  /** The arguments after Zod validation; `{}` when they were rejected (raw output is never kept). */
  args: unknown;
  summary: string;
}

/** A tool as declared to the model (function-calling schema). */
export interface ToolDefinition {
  name: string;
  description: string;
  kind: ToolKind;
  parameters: Record<string, unknown>;
}

/**
 * The agent's fixed allow-list of tools (Standards §10) and the only way to run one.
 *
 * For every call: unknown name → `UNKNOWN_TOOL`; arguments failing the tool's Zod schema →
 * `INVALID_ARGUMENTS` (rejected, never "fixed"); expected failures (not found, slot taken) →
 * their error code; anything unexpected → a generic `INTERNAL_ERROR` with the details kept in the
 * server log. Each outcome is returned to the model, never thrown at the patient, and every call
 * is written to `AgentToolCall` with its validated arguments and latency for the audit view.
 *
 * There is no confirm tool and no tool that writes a booking: the registry test pins the list,
 * so adding one would have to change that test on purpose.
 */
@Injectable()
export class AgentToolRegistry {
  private readonly logger = new Logger(AgentToolRegistry.name);
  private readonly tools: ReadonlyMap<string, AgentTool>;

  constructor(
    searchDoctors: SearchDoctorsTool,
    getAvailability: GetAvailabilityTool,
    listMyBookings: ListMyBookingsTool,
    proposeBooking: ProposeBookingTool,
    proposeCancel: ProposeCancelTool,
    proposeReschedule: ProposeRescheduleTool,
    private readonly repo: AgentRepository,
  ) {
    const all: AgentTool[] = [
      searchDoctors,
      getAvailability,
      listMyBookings,
      proposeBooking,
      proposeCancel,
      proposeReschedule,
    ];
    this.tools = new Map(all.map((tool) => [tool.name, tool]));
  }

  /** The tools to declare to the model, with JSON-schema parameters from their Zod schemas. */
  definitions(): ToolDefinition[] {
    return [...this.tools.values()].map((tool) => ({
      name: tool.name,
      description: tool.description,
      kind: tool.kind,
      parameters: z.toJSONSchema(tool.argsSchema, { io: 'input' }),
    }));
  }

  /** Runs one tool call for the patient in `ctx` and audits it. Never throws on tool failure. */
  async execute(ctx: ToolContext, name: string, rawArgs: unknown): Promise<ToolOutcome> {
    return (await this.run(ctx, name, rawArgs)).outcome;
  }

  /** {@link execute}, also returning the validated arguments and summary for the chat trace. */
  async run(ctx: ToolContext, name: string, rawArgs: unknown): Promise<ToolRun> {
    const started = performance.now();
    const tool = this.tools.get(name);
    let args: unknown = {};
    let outcome: ToolOutcome;
    let summary: string;

    if (!tool) {
      outcome = failure(ToolErrorCode.UNKNOWN_TOOL, `There is no tool named "${name}".`);
      summary = 'unknown tool';
    } else {
      const parsed = tool.argsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        outcome = failure(
          ToolErrorCode.INVALID_ARGUMENTS,
          'The arguments do not match the tool schema.',
          parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        );
        summary = 'invalid arguments';
      } else {
        args = parsed.data;
        try {
          const result = await tool.run(ctx, parsed.data);
          outcome = { ok: true, data: result.data };
          summary = result.summary;
        } catch (error) {
          outcome = this.toFailure(name, error);
          summary = outcome.ok ? '' : `error ${outcome.error.code}`;
        }
      }
    }

    await this.audit(ctx, name, args, outcome, summary, performance.now() - started);
    return { outcome, args, summary };
  }

  private toFailure(name: string, error: unknown): ToolOutcome {
    if (error instanceof ToolError) return failure(error.code, error.message);
    if (error instanceof HttpException && error.getStatus() < 500) {
      const body = error.getResponse();
      const { code, message } =
        typeof body === 'object' ? (body as { code?: unknown; message?: unknown }) : {};
      return failure(
        typeof code === 'string' ? code : ErrorCode.BAD_REQUEST,
        typeof message === 'string' ? message : error.message,
      );
    }
    // Internals (SQL, stack traces) stay in the log; the model only learns it failed.
    this.logger.error({ err: error, tool: name }, 'Agent tool failed');
    return failure(ErrorCode.INTERNAL_ERROR, 'The tool failed. Try again later.');
  }

  /** An audit row must never turn a tool result into an error for the patient. */
  private async audit(
    ctx: ToolContext,
    name: string,
    args: unknown,
    outcome: ToolOutcome,
    summary: string,
    latencyMs: number,
  ): Promise<void> {
    try {
      await this.repo.recordToolCall({
        conversationId: ctx.conversationId,
        messageId: ctx.messageId ?? null,
        name: name.slice(0, 64),
        args: args ?? {},
        ok: outcome.ok,
        resultSummary: summary,
        latencyMs: Math.max(0, Math.round(latencyMs)),
      });
    } catch (error) {
      this.logger.error({ err: error, tool: name }, 'Could not record agent tool call');
    }
  }
}

function failure(
  code: string,
  message: string,
  details?: { path: string; message: string }[],
): ToolOutcome {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } };
}
