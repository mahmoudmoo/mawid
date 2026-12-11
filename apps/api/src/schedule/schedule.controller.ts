import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  CreatedTimeOffSchema,
  CreateTimeOffSchema,
  ReplaceHoursSchema,
  TimeOffDaysSchema,
  TimeOffListSchema,
  WorkingHoursSchema,
  type CreatedTimeOff,
  type TimeOff,
  type TimeOffDays,
  type WorkingHours,
} from '@mawid/shared';

import { CurrentClinicId } from '../auth/clinic-scope';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateTimeOffDto } from './dto/create-time-off.dto';
import { ReplaceHoursDto } from './dto/replace-hours.dto';
import { ScheduleService } from './schedule.service';

import type { AuthPrincipal } from '../auth/principal';

const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/**
 * A doctor's weekly hours and time off, managed by the clinic admin. The clinic comes from the
 * token, so another clinic's doctor answers 404.
 */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CLINIC_ADMIN')
@Controller('admin/doctors/:id')
export class AdminScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get('hours')
  @ApiOperation({ summary: "A doctor's weekly working hours" })
  @ApiOkResponse({ schema: outputOf(WorkingHoursSchema) })
  async hours(@CurrentClinicId() clinicId: string, @Param('id') id: string): Promise<WorkingHours> {
    return this.schedule.getHours(await this.schedule.adminTarget(clinicId, id));
  }

  @Put('hours')
  @ApiOperation({ summary: 'Replace the whole weekly schedule' })
  @ApiBody({ schema: schemaOf(ReplaceHoursSchema) })
  @ApiOkResponse({ schema: outputOf(WorkingHoursSchema) })
  async replaceHours(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
    @Body() body: ReplaceHoursDto,
  ): Promise<WorkingHours> {
    return this.schedule.replaceHours(await this.schedule.adminTarget(clinicId, id), body);
  }

  @Get('time-off')
  @ApiOperation({ summary: "A doctor's upcoming time off" })
  @ApiOkResponse({ schema: outputOf(TimeOffListSchema) })
  async listTimeOff(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
  ): Promise<TimeOff[]> {
    return this.schedule.listTimeOff(await this.schedule.adminTarget(clinicId, id));
  }

  @Get('time-off/days')
  @ApiOperation({ summary: 'The next days with the clinic UTC offset, for building time off' })
  @ApiOkResponse({ schema: outputOf(TimeOffDaysSchema) })
  async timeOffDays(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
  ): Promise<TimeOffDays> {
    return this.schedule.timeOffDays(await this.schedule.adminTarget(clinicId, id));
  }

  @Post('time-off')
  @ApiOperation({ summary: 'Block a period; lists the confirmed bookings it affects' })
  @ApiBody({ schema: schemaOf(CreateTimeOffSchema) })
  @ApiCreatedResponse({ schema: outputOf(CreatedTimeOffSchema) })
  async createTimeOff(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
    @Body() body: CreateTimeOffDto,
  ): Promise<CreatedTimeOff> {
    return this.schedule.createTimeOff(await this.schedule.adminTarget(clinicId, id), body);
  }

  @Delete('time-off/:timeOffId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a time-off block' })
  @ApiNoContentResponse()
  async deleteTimeOff(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
    @Param('timeOffId') timeOffId: string,
  ): Promise<void> {
    await this.schedule.deleteTimeOff(await this.schedule.adminTarget(clinicId, id), timeOffId);
  }
}

/**
 * The signed-in doctor's own time off. There is no doctor id in the path: the profile is
 * resolved from the token, so a doctor can never reach another doctor's blocks.
 */
@ApiTags('doctor')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('DOCTOR')
@Controller('doctor/time-off')
export class DoctorTimeOffController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get()
  @ApiOperation({ summary: 'My upcoming time off' })
  @ApiOkResponse({ schema: outputOf(TimeOffListSchema) })
  async list(@CurrentUser() principal: AuthPrincipal): Promise<TimeOff[]> {
    return this.schedule.listTimeOff(await this.schedule.ownTarget(principal));
  }

  @Get('days')
  @ApiOperation({ summary: 'The next days with the clinic UTC offset, for building time off' })
  @ApiOkResponse({ schema: outputOf(TimeOffDaysSchema) })
  async days(@CurrentUser() principal: AuthPrincipal): Promise<TimeOffDays> {
    return this.schedule.timeOffDays(await this.schedule.ownTarget(principal));
  }

  @Post()
  @ApiOperation({ summary: 'Block a period; lists the confirmed bookings it affects' })
  @ApiBody({ schema: schemaOf(CreateTimeOffSchema) })
  @ApiCreatedResponse({ schema: outputOf(CreatedTimeOffSchema) })
  async create(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: CreateTimeOffDto,
  ): Promise<CreatedTimeOff> {
    return this.schedule.createTimeOff(await this.schedule.ownTarget(principal), body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unblock one of my time-off blocks' })
  @ApiNoContentResponse()
  async remove(@CurrentUser() principal: AuthPrincipal, @Param('id') id: string): Promise<void> {
    await this.schedule.deleteTimeOff(await this.schedule.ownTarget(principal), id);
  }
}
