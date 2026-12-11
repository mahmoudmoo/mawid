import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  AdminCreateBookingSchema,
  BOOKING_RATE_LIMIT_PER_MINUTE,
  BookingListSchema,
  BookingResponseSchema,
  CreateBookingSchema,
  DoctorBookingStatusSchema,
  IDEMPOTENCY_KEY_HEADER,
  RescheduleBookingSchema,
  StaffBookingListSchema,
  StaffBookingResponseSchema,
  type BookingList,
  type BookingResponse,
  type StaffBookingList,
  type StaffBookingResponse,
} from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { BookingsService } from './bookings.service';
import { AdminBookingsQueryDto } from './dto/admin-bookings-query.dto';
import { AdminCreateBookingDto } from './dto/admin-create-booking.dto';
import { CreateBookingDto } from './dto/create-booking.dto';
import { DoctorBookingStatusDto } from './dto/doctor-booking-status.dto';
import { DoctorBookingsQueryDto } from './dto/doctor-bookings-query.dto';
import { MyBookingsQueryDto } from './dto/my-bookings-query.dto';
import { RescheduleBookingDto } from './dto/reschedule-booking.dto';
import { IdempotencyKey } from './idempotency-key.decorator';
import { UserThrottlerGuard } from './user-throttler.guard';

import type { AuthPrincipal } from '../auth/principal';

const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** Booking writes: 30 per minute per user (Standards §10). */
const BOOKING_THROTTLE = { default: { limit: BOOKING_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

const ERRORS =
  '400 `VALIDATION_ERROR`, 404 `NOT_FOUND`, 409 `SLOT_TAKEN`, 422 `OUTSIDE_WORKING_HOURS` / ' +
  '`BOOKING_TOO_SOON`.';

/** The patient's own bookings (cancel is shared with the clinic admin). */
@ApiTags('bookings')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @Roles('PATIENT')
  @UseGuards(UserThrottlerGuard)
  @Throttle(BOOKING_THROTTLE)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Book a slot (idempotent)',
    description: `${ERRORS} Same key + different body → 409 \`IDEMPOTENCY_MISMATCH\`.`,
  })
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true, description: 'UUID per attempt' })
  @ApiBody({ schema: schemaOf(CreateBookingSchema) })
  @ApiCreatedResponse({ schema: outputOf(BookingResponseSchema) })
  create(
    @CurrentUser() principal: AuthPrincipal,
    @IdempotencyKey() key: string,
    @Body() body: CreateBookingDto,
  ): Promise<BookingResponse> {
    return this.bookings.create(principal, key, body);
  }

  @Get('me')
  @Roles('PATIENT')
  @ApiOperation({ summary: 'My bookings: upcoming (default) or past' })
  @ApiOkResponse({ schema: outputOf(BookingListSchema) })
  mine(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: MyBookingsQueryDto,
  ): Promise<BookingList> {
    return this.bookings.listMine(principal, query);
  }

  @Post(':id/cancel')
  @Roles('PATIENT', 'CLINIC_ADMIN')
  @UseGuards(UserThrottlerGuard)
  @Throttle(BOOKING_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel a booking (patient: until 2 h before; admin: any time)',
    description: '404 `NOT_FOUND`, 409 `TOO_LATE_TO_CANCEL` / `BOOKING_NOT_ACTIVE`.',
  })
  @ApiOkResponse({ schema: outputOf(BookingResponseSchema) })
  cancel(
    @CurrentUser() principal: AuthPrincipal,
    @Param('id') id: string,
  ): Promise<BookingResponse> {
    return this.bookings.cancel(principal, id);
  }

  @Post(':id/reschedule')
  @Roles('PATIENT')
  @UseGuards(UserThrottlerGuard)
  @Throttle(BOOKING_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a booking to another slot, atomically',
    description: `${ERRORS} 409 \`TOO_LATE_TO_CANCEL\` / \`BOOKING_NOT_ACTIVE\`.`,
  })
  @ApiBody({ schema: schemaOf(RescheduleBookingSchema) })
  @ApiOkResponse({ schema: outputOf(BookingResponseSchema) })
  reschedule(
    @CurrentUser() principal: AuthPrincipal,
    @Param('id') id: string,
    @Body() body: RescheduleBookingDto,
  ): Promise<BookingResponse> {
    return this.bookings.reschedule(principal, id, body);
  }
}

/**
 * The signed-in doctor's own day. No doctor id in the path: the profile comes from the token, so
 * a doctor can never read or mark another doctor's bookings.
 */
@ApiTags('doctor')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('DOCTOR')
@Controller('doctor/bookings')
export class DoctorBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @ApiOperation({ summary: 'My bookings for a day (clinic date, today by default)' })
  @ApiOkResponse({ schema: outputOf(StaffBookingListSchema) })
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: DoctorBookingsQueryDto,
  ): Promise<StaffBookingList> {
    return this.bookings.listForDoctor(principal, query);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark attended / no-show, or undo (CONFIRMED)',
    description: '404 `NOT_FOUND`, 409 `BOOKING_NOT_STARTED` / `BOOKING_NOT_ACTIVE`.',
  })
  @ApiBody({ schema: schemaOf(DoctorBookingStatusSchema) })
  @ApiOkResponse({ schema: outputOf(StaffBookingResponseSchema) })
  setStatus(
    @CurrentUser() principal: AuthPrincipal,
    @Param('id') id: string,
    @Body() body: DoctorBookingStatusDto,
  ): Promise<StaffBookingResponse> {
    return this.bookings.setStatus(principal, id, body);
  }
}

/** The clinic's calendar and phone bookings; the clinic comes from the admin's token. */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CLINIC_ADMIN')
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @ApiOperation({ summary: "The clinic's bookings for a day, optionally of one doctor" })
  @ApiOkResponse({ schema: outputOf(StaffBookingListSchema) })
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: AdminBookingsQueryDto,
  ): Promise<StaffBookingList> {
    return this.bookings.listForClinic(principal, query);
  }

  @Post()
  @UseGuards(UserThrottlerGuard)
  @Throttle(BOOKING_THROTTLE)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Book a phone booking for a patient name + phone', description: ERRORS })
  @ApiBody({ schema: schemaOf(AdminCreateBookingSchema) })
  @ApiCreatedResponse({ schema: outputOf(StaffBookingResponseSchema) })
  create(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: AdminCreateBookingDto,
  ): Promise<StaffBookingResponse> {
    return this.bookings.createByAdmin(principal, body);
  }
}
