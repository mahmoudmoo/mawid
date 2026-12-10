import { OAuth2Client } from 'google-auth-library';

import {
  type GoogleClaims,
  GoogleSignInDisabledError,
  GoogleTokenInvalidError,
  GoogleTokenVerifier,
} from './google-token-verifier';

/** The only issuers Google uses for ID tokens (Google Identity docs, "Verify the ID token"). */
export const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

/**
 * The production verifier, built on `google-auth-library`.
 *
 * Checks (Standards §10): RS256 signature against Google's published certificates, `aud` is one
 * of OUR client ids (a token minted for another app must not sign anyone in here), `iss` is
 * Google, `exp`/`iat` are current. The certificates are fetched separately from the token check
 * so a network failure is not mistaken for a forged token.
 */
export class GoogleAuthLibraryVerifier extends GoogleTokenVerifier {
  constructor(
    private readonly clientIds: readonly string[],
    private readonly client: OAuth2Client = new OAuth2Client(),
  ) {
    super();
  }

  async verify(idToken: string): Promise<GoogleClaims> {
    if (this.clientIds.length === 0) {
      throw new GoogleSignInDisabledError();
    }
    // Cached by the client until Google's Cache-Control expiry; errors here are outages (500).
    const { certs } = await this.client.getFederatedSignonCertsAsync();

    let payload;
    try {
      const ticket = await this.client.verifySignedJwtWithCertsAsync(
        idToken,
        certs,
        [...this.clientIds],
        GOOGLE_ISSUERS,
      );
      payload = ticket.getPayload();
    } catch (error) {
      throw new GoogleTokenInvalidError(error instanceof Error ? error.message : 'unverifiable');
    }

    // Defence in depth: the library checks these too, but a regression there must not let a
    // foreign or third-party token through.
    if (!payload || !GOOGLE_ISSUERS.includes(payload.iss)) {
      throw new GoogleTokenInvalidError('wrong issuer');
    }
    const audience = payload.aud;
    if (!this.clientIds.includes(audience)) {
      throw new GoogleTokenInvalidError('wrong audience');
    }
    if (!payload.sub || !payload.email) {
      throw new GoogleTokenInvalidError('missing sub or email');
    }
    return {
      subject: payload.sub,
      email: payload.email.trim().toLowerCase(),
      emailVerified: payload.email_verified === true,
      // An empty or blank name counts as none, so the email fallback kicks in.
      name: payload.name?.trim() ? payload.name.trim() : undefined,
    };
  }
}
