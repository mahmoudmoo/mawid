import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  AdminDoctorSchema,
  CreateDoctorSchema,
  DoctorSchema,
  LinkUserSchema,
  SpecialtySchema,
  UpdateDoctorSchema,
  type AdminDoctor,
  type Doctor,
  type Specialty,
} from '@mawid/shared';

import { CurrentClinicId } from '../auth/clinic-scope';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { DoctorsService } from './doctors.service';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { DoctorListQueryDto } from './dto/doctor-list-query.dto';
import { LinkUserDto } from './dto/link-user.dto';
import { UpdateDoctorDto } from './dto/update-doctor.dto';

import type { AuthPrincipal } from '../auth/principal';

const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
const outputOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;

/** Specialty catalogue: reference data with bilingual names, readable before signing in. */
@ApiTags('doctors')
@Public()
@Controller('specialties')
export class SpecialtiesController {
  constructor(private readonly doctors: DoctorsService) {}

  @Get()
  @ApiOperation({ summary: 'All specialties' })
  @ApiOkResponse({ schema: { type: 'array', items: outputOf(SpecialtySchema) } })
  list(): Promise<Specialty[]> {
    return this.doctors.listSpecialties();
  }
}

/** Doctors as patients see them (public fields of bookable doctors only). */
@ApiTags('doctors')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctors: DoctorsService) {}

  @Get()
  @ApiOperation({ summary: 'Doctors accepting bookings, optionally of one specialty' })
  @ApiOkResponse({ schema: { type: 'array', items: outputOf(DoctorSchema) } })
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: DoctorListQueryDto,
  ): Promise<Doctor[]> {
    return this.doctors.listBookable(principal, query.specialty);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One doctor accepting bookings' })
  @ApiOkResponse({ schema: outputOf(DoctorSchema) })
  get(@CurrentUser() principal: AuthPrincipal, @Param('id') id: string): Promise<Doctor> {
    return this.doctors.getBookable(principal, id);
  }
}

/**
 * Doctor management for the clinic admin. The clinic always comes from the admin's token
 * (`@CurrentClinicId()`), never from the request, so one clinic can never touch another's doctors.
 */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CLINIC_ADMIN')
@Controller('admin/doctors')
export class AdminDoctorsController {
  constructor(private readonly doctors: DoctorsService) {}

  @Get()
  @ApiOperation({ summary: "All doctors of the admin's clinic" })
  @ApiOkResponse({ schema: { type: 'array', items: outputOf(AdminDoctorSchema) } })
  list(@CurrentClinicId() clinicId: string): Promise<AdminDoctor[]> {
    return this.doctors.listForAdmin(clinicId);
  }

  @Post()
  @ApiOperation({ summary: 'Add a doctor' })
  @ApiBody({ schema: schemaOf(CreateDoctorSchema) })
  @ApiCreatedResponse({ schema: outputOf(AdminDoctorSchema) })
  create(@CurrentClinicId() clinicId: string, @Body() body: CreateDoctorDto): Promise<AdminDoctor> {
    return this.doctors.create(clinicId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a doctor or toggle accepting bookings' })
  @ApiBody({ schema: schemaOf(UpdateDoctorSchema) })
  @ApiOkResponse({ schema: outputOf(AdminDoctorSchema) })
  update(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
    @Body() body: UpdateDoctorDto,
  ): Promise<AdminDoctor> {
    return this.doctors.update(clinicId, id, body);
  }

  @Post(':id/link-user')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Make an existing patient account the login of this doctor' })
  @ApiBody({ schema: schemaOf(LinkUserSchema) })
  @ApiOkResponse({ schema: outputOf(AdminDoctorSchema) })
  linkUser(
    @CurrentClinicId() clinicId: string,
    @Param('id') id: string,
    @Body() body: LinkUserDto,
  ): Promise<AdminDoctor> {
    return this.doctors.linkUser(clinicId, id, body);
  }
}
