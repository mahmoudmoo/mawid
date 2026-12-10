import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, type Me, MeSchema, UpdateMeSchema } from '@mawid/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UpdateMeDto } from './dto/update-me.dto';
import { UsersService } from './users.service';

import type { AuthPrincipal } from '../auth/principal';

const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;

/**
 * The signed-in user's own profile, for every role. The user id always comes from the access
 * token (`@CurrentUser()`), so there is no way to address another account here.
 */
@ApiTags('me')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiOkResponse({ schema: schemaOf(MeSchema) })
  me(@CurrentUser() principal: AuthPrincipal): Promise<Me> {
    return this.users.me(principal);
  }

  @Patch()
  @ApiOperation({ summary: 'Update name, phone or locale of the signed-in user' })
  @ApiBody({ schema: schemaOf(UpdateMeSchema) })
  @ApiOkResponse({ schema: schemaOf(MeSchema) })
  update(@CurrentUser() principal: AuthPrincipal, @Body() body: UpdateMeDto): Promise<Me> {
    return this.users.updateMe(principal, body);
  }
}
