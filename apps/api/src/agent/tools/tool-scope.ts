import type { AuthPrincipal } from '../../auth/principal';
import type { ToolContext } from './agent-tool';

/**
 * The patient's principal narrowed to the conversation's clinic, for the services that scope
 * doctor lookups by `principal.clinicId` (availability). A patient token carries no clinic, so
 * without this the agent of clinic A could offer clinic B's doctors. The clinic comes from the
 * stored conversation (server-side), never from the model.
 */
export function clinicScoped(ctx: ToolContext): AuthPrincipal {
  return { ...ctx.principal, clinicId: ctx.clinicId };
}
