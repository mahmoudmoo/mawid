import { type Provider } from '@nestjs/common';

import { AppConfigService } from '../../config/app-config.service';
import { FakeGoogleTokenVerifier } from './fake-google-token.verifier';
import { GoogleAuthLibraryVerifier } from './google-auth-library.verifier';
import { GoogleTokenVerifier } from './google-token-verifier';

/**
 * Picks the verifier from validated config. `fake` is only reachable when `NODE_ENV=test`
 * (enforced by `EnvSchema` at boot), so a production deploy always verifies with Google.
 */
export function createGoogleTokenVerifier(config: AppConfigService): GoogleTokenVerifier {
  if (config.get('GOOGLE_TOKEN_VERIFIER') === 'fake' && config.get('NODE_ENV') === 'test') {
    return new FakeGoogleTokenVerifier();
  }
  return new GoogleAuthLibraryVerifier(config.get('GOOGLE_CLIENT_IDS'));
}

export const googleTokenVerifierProvider: Provider = {
  provide: GoogleTokenVerifier,
  inject: [AppConfigService],
  useFactory: createGoogleTokenVerifier,
};
