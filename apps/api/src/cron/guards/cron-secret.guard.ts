import { createHash, timingSafeEqual } from 'node:crypto';

import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { AppConfigService } from '../../config/app-config.service';

import type { Request } from 'express';

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * Lets a request through only with `Authorization: Bearer <CRON_SECRET>`, which Vercel Cron
 * sends when the project has a `CRON_SECRET` environment variable.
 *
 * Threat: anyone on the internet calling the public cron route to run housekeeping on demand
 * (load on the database, function time). Without `CRON_SECRET` the route is closed to everyone
 * (fail closed). Both sides are hashed before comparing, so the comparison is constant-time
 * whatever the length of the input and leaks nothing about the secret.
 *
 * @throws UnauthorizedException (401 `UNAUTHORIZED`) without the right bearer token.
 */
@Injectable()
export class CronSecretGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.get('CRON_SECRET');
    const header = context.switchToHttp().getRequest<Request>().get('authorization') ?? '';
    if (secret === undefined || !timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`))) {
      throw new UnauthorizedException('Authentication required');
    }
    return true;
  }
}
