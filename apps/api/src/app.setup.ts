import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { createCorsOriginCheck } from './common/http/cors-origins';
import { requestIdMiddleware } from './common/middleware/request-id';
import { AppConfigService } from './config/app-config.service';

import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * HTTP hardening and cross-cutting middleware, shared by `main.ts` and the
 * integration tests so both run the exact same stack.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfigService);

  // Per-IP rate limits need the real client IP. Only Vercel's edge is trusted to set
  // X-Forwarded-For (it overwrites client-supplied values); elsewhere the header is ignored so a
  // client cannot spoof a fresh IP per request and dodge the limit.
  if (config.get('TRUST_PROXY')) {
    (app as NestExpressApplication).set('trust proxy', true);
  }

  app.useLogger(app.get(Logger));

  // Must run first: logs and error bodies read the id it assigns.
  app.use(requestIdMiddleware);
  // Secure default headers (CSP, HSTS, no sniffing, frame denial).
  app.use(helmet());

  // Threat: any origin calling the API with the user's cookies (CSRF-style reads). Only the
  // configured dashboard / Flutter web origins are allowed; wildcard entries are limited to our
  // own Vercel preview hostnames (see cors-origins.ts).
  const isAllowedOrigin = createCorsOriginCheck(config.get('CORS_ORIGINS'));
  app.enableCors({
    origin: (origin: string | undefined, done: (err: Error | null, allow?: boolean) => void) => {
      done(null, isAllowedOrigin(origin));
    },
    credentials: true,
  });

  // Web-mode session tokens arrive as HttpOnly cookies (see auth/auth-cookies.ts).
  app.use(cookieParser());

  app.enableShutdownHooks();

  // API docs for developers only: production does not advertise its surface.
  if (config.get('NODE_ENV') !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Mawid API')
        .setDescription(
          'Clinic booking API: doctors, availability, bookings and the AI agent. Browsers get ' +
            'HttpOnly session cookies; send `X-Client: mobile` for bearer tokens instead.',
        )
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('docs', app, document);
  }
}
