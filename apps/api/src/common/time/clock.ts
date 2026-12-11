import { Injectable } from '@nestjs/common';

/**
 * The current instant, injected so time-dependent logic (lead time, cache expiry) can be tested
 * with a fixed clock instead of sleeping or mocking `Date` globally (Standards §7).
 */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
