import { type AppConfigService } from '../../config/app-config.service';
import {
  FAKE_GOOGLE_TOKEN_PREFIX,
  FakeGoogleTokenVerifier,
  fakeGoogleToken,
} from './fake-google-token.verifier';
import { GoogleAuthLibraryVerifier } from './google-auth-library.verifier';
import { GoogleTokenInvalidError } from './google-token-verifier';
import { createGoogleTokenVerifier } from './google-verifier.provider';

const claims = { sub: 's1', email: 'Nour@Mawid.example', email_verified: true, name: 'Nour' };

describe('FakeGoogleTokenVerifier', () => {
  const verifier = new FakeGoogleTokenVerifier();

  it('round-trips a token built by fakeGoogleToken', async () => {
    await expect(verifier.verify(fakeGoogleToken(claims))).resolves.toEqual({
      subject: 's1',
      email: 'nour@mawid.example',
      emailVerified: true,
      name: 'Nour',
    });
  });

  it.each([
    // Built at runtime: a literal JWT in source trips the secret scanner (gitleaks).
    ['a real-looking JWT', `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.e30.sig`],
    ['a prefix with broken JSON', `${FAKE_GOOGLE_TOKEN_PREFIX}%%%`],
    [
      'claims without a sub',
      FAKE_GOOGLE_TOKEN_PREFIX + Buffer.from('{"email":"a@b.eg"}').toString('base64url'),
    ],
  ])('rejects %s', async (_case, token) => {
    await expect(verifier.verify(token)).rejects.toBeInstanceOf(GoogleTokenInvalidError);
  });
});

describe('createGoogleTokenVerifier', () => {
  const config = (env: Record<string, unknown>) =>
    // eslint-disable-next-line security/detect-object-injection -- test double over a literal map
    ({ get: (key: string) => env[key] }) as unknown as AppConfigService;

  it('uses the fake only when NODE_ENV=test asks for it', () => {
    expect(
      createGoogleTokenVerifier(config({ NODE_ENV: 'test', GOOGLE_TOKEN_VERIFIER: 'fake' })),
    ).toBeInstanceOf(FakeGoogleTokenVerifier);
  });

  it.each(['production', 'development'])(
    'falls back to the real verifier in %s even if config says fake (defence in depth)',
    (nodeEnv) => {
      expect(
        createGoogleTokenVerifier(
          config({ NODE_ENV: nodeEnv, GOOGLE_TOKEN_VERIFIER: 'fake', GOOGLE_CLIENT_IDS: [] }),
        ),
      ).toBeInstanceOf(GoogleAuthLibraryVerifier);
    },
  );

  it('uses google-auth-library by default', () => {
    expect(
      createGoogleTokenVerifier(
        config({ NODE_ENV: 'test', GOOGLE_TOKEN_VERIFIER: 'google', GOOGLE_CLIENT_IDS: [] }),
      ),
    ).toBeInstanceOf(GoogleAuthLibraryVerifier);
  });
});
