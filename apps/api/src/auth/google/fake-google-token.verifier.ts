import { z } from 'zod';

import {
  type GoogleClaims,
  GoogleTokenInvalidError,
  GoogleTokenVerifier,
} from './google-token-verifier';

/** Prefix of every token the fake accepts. Anything else is rejected like a forged token. */
export const FAKE_GOOGLE_TOKEN_PREFIX = 'fake-google.';

const FakeClaimsSchema = z.object({
  sub: z.string().min(1),
  email: z.email(),
  email_verified: z.boolean(),
  name: z.string().optional(),
});
export type FakeGoogleClaims = z.infer<typeof FakeClaimsSchema>;

/** Builds a token the fake verifier accepts. Used by tests and the E2E GIS stub. */
export function fakeGoogleToken(claims: FakeGoogleClaims): string {
  return FAKE_GOOGLE_TOKEN_PREFIX + Buffer.from(JSON.stringify(claims)).toString('base64url');
}

/**
 * Deterministic stand-in for Google, so integration and E2E tests never call Google (Standards
 * §7). A token is `fake-google.<base64url JSON claims>`; there is no signature, which is exactly
 * why `EnvSchema` refuses `GOOGLE_TOKEN_VERIFIER=fake` unless `NODE_ENV=test`.
 */
export class FakeGoogleTokenVerifier extends GoogleTokenVerifier {
  verify(idToken: string): Promise<GoogleClaims> {
    if (!idToken.startsWith(FAKE_GOOGLE_TOKEN_PREFIX)) {
      return Promise.reject(new GoogleTokenInvalidError('not a fake token'));
    }
    let raw: unknown;
    try {
      raw = JSON.parse(
        Buffer.from(idToken.slice(FAKE_GOOGLE_TOKEN_PREFIX.length), 'base64url').toString('utf8'),
      );
    } catch {
      return Promise.reject(new GoogleTokenInvalidError('malformed fake token'));
    }
    const parsed = FakeClaimsSchema.safeParse(raw);
    if (!parsed.success) {
      return Promise.reject(new GoogleTokenInvalidError('malformed fake token'));
    }
    return Promise.resolve({
      subject: parsed.data.sub,
      email: parsed.data.email.toLowerCase(),
      emailVerified: parsed.data.email_verified,
      name: parsed.data.name,
    });
  }
}
