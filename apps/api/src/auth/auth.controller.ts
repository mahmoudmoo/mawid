import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';

import {
  CLIENT_HEADER,
  type DemoStatus,
  DemoSignInSchema,
  DemoStatusSchema,
  GoogleSignInSchema,
  LoginSchema,
  MobileSessionSchema,
  type MobileSession,
  RefreshBodySchema,
  SignupSchema,
  WebSessionSchema,
  type WebSession,
} from '@mawid/shared';

import { AuthCookies } from './auth-cookies';
import { type AuthResult, AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import { DemoAuthService } from './demo-auth.service';
import { DemoSignInDto } from './dto/demo-sign-in.dto';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { SignupDto } from './dto/signup.dto';
import { GoogleAuthService } from './google-auth.service';
import { sessionModeOf } from './session-mode';

import type { Request, Response } from 'express';

/** OpenAPI views of the shared Zod schemas, so Swagger documents exactly what is validated. */
const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
const SESSION_DOC = {
  description: 'Web mode: `{ user }` plus cookies. Mobile mode: `{ user, accessToken, ... }`.',
  schema: { oneOf: [schemaOf(WebSessionSchema), schemaOf(MobileSessionSchema)] },
};

type SessionBody = WebSession | MobileSession;

/**
 * Session endpoints for both modes (see session-mode.ts). HTTP only: every decision lives in
 * `AuthService`. Web mode answers `{ user }` and sets `HttpOnly` cookies; mobile mode
 * (`X-Client: mobile`) answers the token pair as JSON and never sets a cookie.
 * Signup, login and Google sign-in are rate limited per IP (brute force, credential stuffing), and web-mode POSTs
 * pass the global `OriginGuard` (CSRF).
 */
@ApiTags('auth')
@ApiHeader({ name: CLIENT_HEADER, required: false, description: '`mobile` selects bearer mode' })
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
    private readonly googleAuth: GoogleAuthService,
    private readonly demo: DemoAuthService,
  ) {}

  @Post('signup')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a patient account and start a session' })
  @ApiBody({ schema: schemaOf(SignupSchema) })
  @ApiCreatedResponse(SESSION_DOC)
  async signup(
    @Body() body: SignupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionBody> {
    return this.respond(req, res, await this.auth.signup(body));
  }

  @Post('login')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiBody({ schema: schemaOf(LoginSchema) })
  @ApiOkResponse(SESSION_DOC)
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionBody> {
    return this.respond(req, res, await this.auth.login(body));
  }

  @Post('google')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in (or sign up as a patient) with a Google ID token',
    description:
      '401 `GOOGLE_TOKEN_INVALID`, 403 `GOOGLE_EMAIL_UNVERIFIED`, 409 `CONFLICT` (email linked ' +
      'to another Google account), 503 `GOOGLE_SIGN_IN_DISABLED` (no client ids configured).',
  })
  @ApiBody({ schema: schemaOf(GoogleSignInSchema) })
  @ApiOkResponse(SESSION_DOC)
  async googleSignIn(
    @Body() body: GoogleSignInDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionBody> {
    return this.respond(req, res, await this.googleAuth.signIn(body));
  }

  @Get('demo')
  @ApiOperation({
    summary: 'Is demo mode on? (the sign-in screens show the demo buttons when this answers 200)',
    description: '404 `NOT_FOUND` when `DEMO_MODE` is not `true`.',
  })
  @ApiOkResponse({ schema: schemaOf(DemoStatusSchema) })
  demoStatus(): DemoStatus {
    return this.demo.status();
  }

  @Post('demo')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in to the seeded demo account of a role (demo mode only)',
    description: '404 `NOT_FOUND` when `DEMO_MODE` is not `true` or the demo data is not seeded.',
  })
  @ApiBody({ schema: schemaOf(DemoSignInSchema) })
  @ApiOkResponse(SESSION_DOC)
  async demoSignIn(
    @Body() body: DemoSignInDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionBody> {
    return this.respond(req, res, await this.demo.signIn(body.role));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access token' })
  @ApiBody({ schema: schemaOf(RefreshBodySchema), required: false })
  @ApiOkResponse(SESSION_DOC)
  async refresh(
    @Body() body: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionBody> {
    const isWeb = sessionModeOf(req) === 'web';
    try {
      const token = isWeb ? this.cookies.readRefreshToken(req) : body.refreshToken;
      return this.respond(req, res, await this.auth.refresh(token));
    } catch (error) {
      // A dead session must not linger in the browser, or the web middleware would keep
      // treating the user as signed in and loop between sign-in and dashboard.
      if (isWeb) {
        this.cookies.clear(res);
      }
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the refresh token (and clear the cookies in web mode)' })
  @ApiBody({ schema: schemaOf(RefreshBodySchema), required: false })
  @ApiNoContentResponse()
  async logout(
    @Body() body: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    if (sessionModeOf(req) === 'web') {
      await this.auth.logout(this.cookies.readRefreshToken(req));
      this.cookies.clear(res);
      return;
    }
    await this.auth.logout(body.refreshToken);
  }

  /** Web: tokens go to cookies only. Mobile: tokens go to the body only, never a cookie. */
  private respond(req: Request, res: Response, result: AuthResult): SessionBody {
    if (sessionModeOf(req) === 'mobile') {
      return { user: result.user, ...result.tokens };
    }
    this.cookies.set(res, result.tokens);
    return { user: result.user };
  }
}
