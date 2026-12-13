import { Controller, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  AgentActionResponseSchema,
  BOOKING_RATE_LIMIT_PER_MINUTE,
  ConfirmAgentActionResponseSchema,
  type AgentActionResponse,
  type ConfirmAgentActionResponse,
} from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../bookings/user-throttler.guard';
import { AgentActionsService } from './agent-actions.service';
import { AgentActionParamsDto } from './dto/agent-action-params.dto';

import type { AuthPrincipal } from '../auth/principal';

const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** Confirming writes a booking, so it shares the booking write limit (Standards §10). */
const ACTION_THROTTLE = { default: { limit: BOOKING_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

/**
 * The patient's answer to an agent proposal. These routes are the only way a proposal becomes a
 * real change, and they need the patient's own session (JWT + role PATIENT, owner-scoped in the
 * service): the AI agent has no tool that reaches them (ADR 0007).
 */
@ApiTags('agent')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('agent/actions')
@Roles('PATIENT')
@UseGuards(UserThrottlerGuard)
@Throttle(ACTION_THROTTLE)
export class AgentActionsController {
  constructor(private readonly actions: AgentActionsService) {}

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm an agent proposal (executes the booking change)',
    description:
      '404 `NOT_FOUND`, 410 `ACTION_EXPIRED`, 409 `ACTION_ALREADY_RESOLVED`, plus the booking ' +
      'errors (409 `SLOT_TAKEN` → the action is FAILED).',
  })
  @ApiOkResponse({ schema: outputOf(ConfirmAgentActionResponseSchema) })
  confirm(
    @CurrentUser() principal: AuthPrincipal,
    @Param() params: AgentActionParamsDto,
  ): Promise<ConfirmAgentActionResponse> {
    return this.actions.confirm(principal, params.id);
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dismiss an agent proposal',
    description: '404 `NOT_FOUND`, 410 `ACTION_EXPIRED`, 409 `ACTION_ALREADY_RESOLVED`.',
  })
  @ApiOkResponse({ schema: outputOf(AgentActionResponseSchema) })
  dismiss(
    @CurrentUser() principal: AuthPrincipal,
    @Param() params: AgentActionParamsDto,
  ): Promise<AgentActionResponse> {
    return this.actions.dismiss(principal, params.id);
  }
}
