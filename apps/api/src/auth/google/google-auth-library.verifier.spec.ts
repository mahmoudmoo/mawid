import { generateKeyPairSync, sign } from 'node:crypto';

import { OAuth2Client } from 'google-auth-library';

import { GoogleAuthLibraryVerifier } from './google-auth-library.verifier';
import { GoogleSignInDisabledError, GoogleTokenInvalidError } from './google-token-verifier';

/**
 * Real `google-auth-library` verification against a locally generated key: no network, no
 * Google. Only the certificate download is stubbed, so signature, audience, issuer and expiry
 * checks all run for real.
 */
const WEB_CLIENT = '123-web.apps.googleusercontent.com';
const ANDROID_CLIENT = '123-android.apps.googleusercontent.com';
const KID = 'test-key';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

const nowSeconds = () => Math.floor(Date.now() / 1000);

function idToken(claims: Record<string, unknown>, key = privateKey): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signed = `${encode({ alg: 'RS256', typ: 'JWT', kid: KID })}.${encode({
    iss: 'https://accounts.google.com',
    aud: WEB_CLIENT,
    sub: '110169484474386276334',
    email: 'Nour@Gmail.example',
    email_verified: true,
    name: ' Nour Hassan ',
    iat: nowSeconds() - 10,
    exp: nowSeconds() + 3600,
    ...claims,
  })}`;
  return `${signed}.${sign('RSA-SHA256', Buffer.from(signed), key).toString('base64url')}`;
}

function verifier(clientIds: string[] = [WEB_CLIENT, ANDROID_CLIENT]) {
  const client = new OAuth2Client();
  const getCerts = jest
    .spyOn(client, 'getFederatedSignonCertsAsync')
    .mockResolvedValue({ certs: { [KID]: publicPem }, format: 'PEM' } as never);
  return { verifier: new GoogleAuthLibraryVerifier(clientIds, client), getCerts };
}

describe('GoogleAuthLibraryVerifier', () => {
  it('returns normalised claims for a valid token', async () => {
    await expect(verifier().verifier.verify(idToken({}))).resolves.toEqual({
      subject: '110169484474386276334',
      email: 'nour@gmail.example',
      emailVerified: true,
      name: 'Nour Hassan',
    });
  });

  it('accepts every configured client id (web and Android) and the short issuer', async () => {
    const { verifier: v } = verifier();

    await expect(v.verify(idToken({ aud: ANDROID_CLIENT }))).resolves.toBeDefined();
    await expect(v.verify(idToken({ iss: 'accounts.google.com' }))).resolves.toBeDefined();
  });

  it('reports email_verified only when it is exactly true', async () => {
    const { verifier: v } = verifier();

    await expect(v.verify(idToken({ email_verified: false }))).resolves.toMatchObject({
      emailVerified: false,
    });
    await expect(v.verify(idToken({ email_verified: 'true' }))).resolves.toMatchObject({
      emailVerified: false,
    });
  });

  it('leaves the name undefined when Google sent none', async () => {
    await expect(verifier().verifier.verify(idToken({ name: undefined }))).resolves.toMatchObject({
      name: undefined,
    });
  });

  it.each([
    ['for another app (wrong audience)', { aud: '999-other.apps.googleusercontent.com' }],
    ['expired', { iat: nowSeconds() - 7200, exp: nowSeconds() - 3600 }],
    ['from another issuer', { iss: 'https://evil.example' }],
    ['without an email', { email: undefined }],
  ])('rejects a token %s', async (_case, claims) => {
    await expect(verifier().verifier.verify(idToken(claims))).rejects.toBeInstanceOf(
      GoogleTokenInvalidError,
    );
  });

  it('rejects a token signed with another key', async () => {
    await expect(verifier().verifier.verify(idToken({}, otherKey))).rejects.toBeInstanceOf(
      GoogleTokenInvalidError,
    );
  });

  it('rejects garbage', async () => {
    await expect(verifier().verifier.verify('not-a-jwt')).rejects.toBeInstanceOf(
      GoogleTokenInvalidError,
    );
  });

  it('is disabled, without calling Google, when no client ids are configured', async () => {
    const { verifier: v, getCerts } = verifier([]);

    await expect(v.verify(idToken({}))).rejects.toBeInstanceOf(GoogleSignInDisabledError);
    expect(getCerts).not.toHaveBeenCalled();
  });

  it('lets a certificate download failure through as an outage, not an invalid token', async () => {
    const { verifier: v, getCerts } = verifier();
    const outage = new Error('network down');
    getCerts.mockRejectedValue(outage);

    await expect(v.verify(idToken({}))).rejects.toBe(outage);
  });

  it('builds its own client by default', () => {
    expect(new GoogleAuthLibraryVerifier([WEB_CLIENT])).toBeInstanceOf(GoogleAuthLibraryVerifier);
  });
});
