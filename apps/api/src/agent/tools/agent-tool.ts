import type { Locale } from '@mawid/shared';

import type { AuthPrincipal } from '../../auth/principal';
import type { z } from 'zod';

/**
 * Who a tool runs for. Built by the chat loop from the authenticated request and the stored
 * conversation — never from anything the model says — so a tool can only ever act as the
 * signed-in patient, inside the clinic whose agent they are talking to (Standards §10).
 */
export interface ToolContext {
  /** The signed-in patient (role PATIENT). */
  principal: AuthPrincipal;
  /** The clinic of the conversation: doctor search and proposals stay inside it. */
  clinicId: string;
  conversationId: string;
  locale: Locale;
  /** The clinic's IANA zone: every time handed to the model is labelled in it (MAW-36). */
  timeZone: string;
  /** The assistant message being written, so audited tool calls link to it (chat loop only). */
  messageId?: string;
}

/**
 * - `read`: looks data up, never writes.
 * - `propose`: stores a pending action for the patient to confirm; never changes a booking.
 * There is deliberately no third kind: no tool may change data directly.
 */
export type ToolKind = 'read' | 'propose';

/** What a tool hands back on success: data for the model and a short line for the audit log. */
export interface ToolSuccess {
  data: unknown;
  summary: string;
}

/** One entry of the allow-list. `argsSchema` is the only way arguments reach `run`. */
export interface AgentTool<Schema extends z.ZodType = z.ZodType> {
  readonly name: string;
  /** Read by the model to pick the tool; keep it short and factual. */
  readonly description: string;
  readonly kind: ToolKind;
  readonly argsSchema: Schema;
  run(ctx: ToolContext, args: z.output<Schema>): Promise<ToolSuccess>;
}

/**
 * An expected failure a tool reports to the model ("no such booking", "slot taken") so it can
 * tell the patient or try something else. Never shown as an HTTP error.
 */
export class ToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}
