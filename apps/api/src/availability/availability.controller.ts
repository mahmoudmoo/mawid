import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  AvailabilitySearchResultSchema,
  DoctorAvailabilitySchema,
  type AvailabilitySearchResult,
  type DoctorAvailability,
} from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AvailabilityService } from './availability.service';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { AvailabilitySearchQueryDto } from './dto/availability-search-query.dto';

import type { AuthPrincipal } from '../auth/principal';

const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** A doctor's bookable and taken slots, day by day (the app's day chips and time grid). */
@ApiTags('availability')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('doctors/:id/availability')
export class DoctorAvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get()
  @ApiOperation({ summary: "A doctor's slots per day (from = today, days ≤ 30)" })
  @ApiOkResponse({ schema: outputOf(DoctorAvailabilitySchema) })
  get(
    @CurrentUser() principal: AuthPrincipal,
    @Param('id') id: string,
    @Query() query: AvailabilityQueryDto,
  ): Promise<DoctorAvailability> {
    return this.availability.forDoctor(principal, id, query);
  }
}

/** Earliest free slots across doctors (the agent and the Home "next free" label). */
@ApiTags('availability')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('availability')
export class AvailabilitySearchController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get('search')
  @ApiOperation({ summary: 'Earliest free slots, optionally by specialty, date and time window' })
  @ApiOkResponse({ schema: outputOf(AvailabilitySearchResultSchema) })
  search(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: AvailabilitySearchQueryDto,
  ): Promise<AvailabilitySearchResult> {
    return this.availability.search(principal, query);
  }
}
