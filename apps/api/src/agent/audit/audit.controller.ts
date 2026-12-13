import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  AdminConversationDetailSchema,
  AdminConversationListSchema,
  type AdminConversationDetail,
  type AdminConversationList,
} from '@mawid/shared';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AgentAuditService } from './audit.service';
import {
  AdminConversationParamsDto,
  AdminConversationsQueryDto,
} from './dto/admin-conversations.dto';

import type { AuthPrincipal } from '../../auth/principal';

const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** Read-only audit of what the assistant said and did, for the clinic admin. HTTP only. */
@ApiTags('agent')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CLINIC_ADMIN')
@Controller('admin/agent/conversations')
export class AgentAuditController {
  constructor(private readonly audit: AgentAuditService) {}

  @Get()
  @ApiOperation({
    summary: "The clinic's assistant conversations, newest first",
    description: 'Cursor pagination; `outcome` filters by the derived outcome.',
  })
  @ApiOkResponse({ schema: outputOf(AdminConversationListSchema) })
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: AdminConversationsQueryDto,
  ): Promise<AdminConversationList> {
    return this.audit.list(principal, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One conversation: messages and tool calls in order, patient name and masked email',
    description: '404 `NOT_FOUND` also for another clinic’s conversation.',
  })
  @ApiOkResponse({ schema: outputOf(AdminConversationDetailSchema) })
  get(
    @CurrentUser() principal: AuthPrincipal,
    @Param() params: AdminConversationParamsDto,
  ): Promise<AdminConversationDetail> {
    return this.audit.get(principal, params.id);
  }
}
