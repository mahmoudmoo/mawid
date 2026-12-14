import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  DoctorWeekStatsSchema,
  OverviewSchema,
  type DoctorWeekStats,
  type Overview,
} from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { OverviewQueryDto } from './dto/overview-query.dto';
import { StatsService } from './stats.service';

import type { AuthPrincipal } from '../auth/principal';

const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** The dashboard landing page's numbers; the clinic comes from the admin's token. */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CLINIC_ADMIN')
@Controller('admin/stats')
export class AdminStatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Weekly stats, today’s bookings, bookings per day and assistant topics',
    description:
      'ISO week in the clinic time zone (`?week=2026-W50`, current by default). Cached 60 s.',
  })
  @ApiOkResponse({ schema: outputOf(OverviewSchema) })
  overview(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: OverviewQueryDto,
  ): Promise<Overview> {
    return this.stats.overview(principal, query);
  }
}

/** The signed-in doctor's own weekly card; no doctor id in the path (it comes from the token). */
@ApiTags('doctor')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('DOCTOR')
@Controller('doctor/stats')
export class DoctorStatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('week')
  @ApiOperation({ summary: 'My bookings, bookings via the assistant and no-show rate this week' })
  @ApiOkResponse({ schema: outputOf(DoctorWeekStatsSchema) })
  week(@CurrentUser() principal: AuthPrincipal): Promise<DoctorWeekStats> {
    return this.stats.doctorWeek(principal);
  }
}
