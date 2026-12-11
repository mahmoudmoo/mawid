import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, CalendarDaySchema, type CalendarDay } from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CalendarService } from './calendar.service';
import { CalendarQueryDto } from './dto/calendar-query.dto';

import type { AuthPrincipal } from '../auth/principal';

const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** The clinic's day grid for the dashboard calendar; the clinic comes from the admin's token. */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CLINIC_ADMIN')
@Controller('admin/calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  @ApiOperation({
    summary: "The clinic's day: every accepting doctor's slots as free, booked or time off",
  })
  @ApiOkResponse({ schema: outputOf(CalendarDaySchema) })
  day(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: CalendarQueryDto,
  ): Promise<CalendarDay> {
    return this.calendar.day(principal, query);
  }
}
