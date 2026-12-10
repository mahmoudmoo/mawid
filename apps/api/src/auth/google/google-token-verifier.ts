/** What the API takes from a verified Google ID token. Nothing else in the token is trusted. */
export interface GoogleClaims {
  /** Google's stable account id. Identities are keyed on this, never on the email. */
  subject: string;
  /** Lower-cased email address from the token. */
  email: string;
  /** Google's `email_verified` claim, exactly `true` only. */
  emailVerified: boolean;
  /** Display name from the token, when Google included one. */
  name: string | undefined;
}

/** The token is not a valid Google ID token for one of our client ids (bad signature, `aud`, `iss`, expired, malformed). */
export class GoogleTokenInvalidError extends Error {
  constructor(reason: string) {
    super(`Google ID token rejected: ${reason}`);
    this.name = 'GoogleTokenInvalidError';
  }
}

/** No OAuth client ids are configured on this deployment, so no token can be accepted. */
export class GoogleSignInDisabledError extends Error {
  constructor() {
    super('Google sign-in is not configured (GOOGLE_CLIENT_IDS is empty)');
    this.name = 'GoogleSignInDisabledError';
  }
}

/**
 * Verifies a Google ID token and returns its claims. An abstract class (not an interface) so it
 * doubles as the Nest injection token; tests and the E2E harness swap the implementation.
 *
 * Implementations throw `GoogleTokenInvalidError` for any token that must not be trusted and
 * `GoogleSignInDisabledError` when sign-in is not configured. Any other error (Google's
 * certificate endpoint down) propagates as a 500, so a Google outage is not reported to users as
 * "your token is invalid".
 */
export abstract class GoogleTokenVerifier {
  abstract verify(idToken: string): Promise<GoogleClaims>;
}
