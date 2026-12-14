import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  NotificationListSchema,
  NotificationSchema,
  ReadAllResponseSchema,
  UnreadCountSchema,
  type Notification,
  type NotificationList,
  type ReadAllResponse,
  type UnreadCount,
} from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { NotificationParamsDto, NotificationsQueryDto } from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

import type { AuthPrincipal } from '../auth/principal';

const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** The patient's own in-app notifications. HTTP only; the user always comes from the token. */
@ApiTags('notifications')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('PATIENT')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('me')
  @ApiOperation({
    summary: 'My notifications, newest first',
    description: 'Cursor pagination: pass `nextCursor` back as `cursor`.',
  })
  @ApiOkResponse({ schema: outputOf(NotificationListSchema) })
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: NotificationsQueryDto,
  ): Promise<NotificationList> {
    return this.notifications.list(principal, query);
  }

  @Get('me/unread-count')
  @ApiOperation({ summary: 'How many of my notifications are unread (the bell badge)' })
  @ApiOkResponse({ schema: outputOf(UnreadCountSchema) })
  unreadCount(@CurrentUser() principal: AuthPrincipal): Promise<UnreadCount> {
    return this.notifications.unreadCount(principal);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all my notifications read' })
  @ApiOkResponse({ schema: outputOf(ReadAllResponseSchema) })
  readAll(@CurrentUser() principal: AuthPrincipal): Promise<ReadAllResponse> {
    return this.notifications.markAllRead(principal);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark one notification read',
    description: '404 `NOT_FOUND` also for another user’s notification.',
  })
  @ApiOkResponse({ schema: outputOf(NotificationSchema) })
  read(
    @CurrentUser() principal: AuthPrincipal,
    @Param() params: NotificationParamsDto,
  ): Promise<Notification> {
    return this.notifications.markRead(principal, params.id);
  }
}
