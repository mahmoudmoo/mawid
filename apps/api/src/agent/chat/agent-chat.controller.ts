import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  AGENT_RATE_LIMIT_PER_MINUTE,
  AgentConversationResponseSchema,
  AgentMessageRequestSchema,
  type AgentConversationResponse,
} from '@mawid/shared';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../../bookings/user-throttler.guard';
import { AgentChatService } from './agent-chat.service';
import { AgentMessageDto } from './dto/agent-message.dto';
import { writeSse } from './sse';

import type { AuthPrincipal } from '../../auth/principal';
import type { Response } from 'express';

/** Each message costs model tokens: 20 per minute per user (Standards §10). */
const MESSAGE_THROTTLE = { default: { limit: AGENT_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

/**
 * The patient's chat with the clinic's AI agent. HTTP only: validation by the global pipe, the
 * patient from the verified token, the answer streamed as Server-Sent Events.
 */
@ApiTags('agent')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('agent')
@Roles('PATIENT')
export class AgentChatController {
  constructor(private readonly chat: AgentChatService) {}

  @Post('messages')
  @UseGuards(UserThrottlerGuard)
  @Throttle(MESSAGE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send a message to the assistant; the answer streams as Server-Sent Events',
    description:
      'Events: `meta`, then `tool` / `token`, then optional `options` and `action`, then `done` ' +
      'or `error` (`AI_TIMEOUT`, `AI_UNAVAILABLE`). Before the stream: 400, 404 `NOT_FOUND` ' +
      "(another patient's conversation), 429, 503 `AI_UNAVAILABLE` (no model configured).",
  })
  @ApiBody({
    schema: z.toJSONSchema(AgentMessageRequestSchema, { io: 'input' }) as Record<string, unknown>,
  })
  @ApiProduces('text/event-stream')
  @ApiOkResponse({ description: 'Server-Sent Events stream' })
  async message(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: AgentMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    const abort = new AbortController();
    // Errors up to here (400/404/503) are normal JSON responses: no byte of the stream is sent.
    const chat = await this.chat.send(principal, body, abort.signal);
    await writeSse(res, chat.events, { abort });
  }

  @Get('conversations/me')
  @ApiOperation({ summary: "The patient's latest conversation with its messages (resume)" })
  @ApiOkResponse({
    schema: z.toJSONSchema(AgentConversationResponseSchema, {
      io: 'output',
      unrepresentable: 'any',
    }) as Record<string, unknown>,
  })
  latest(@CurrentUser() principal: AuthPrincipal): Promise<AgentConversationResponse> {
    return this.chat.latest(principal);
  }
}
