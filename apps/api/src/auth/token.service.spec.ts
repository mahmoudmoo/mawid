import { randomBytes } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';

import { TokenService } from './token.service';

import type { AppConfigService } from '../config/app-config.service';
import type { Env } from '../config/env.schema';

// Random per run: no signing secret is ever committed (gitleaks).
const SECRET = randomBytes(32).toString('hex');
const OLD_SECRET = randomBytes(32).toString('hex');

function makeService(env: Partial<Env> = {}): TokenService {
  const values = new Map(Object.entries({ JWT_ACCESS_SECRET: SECRET, ...env }));
  const config = { get: (key: keyof Env) => values.get(key) } as unknown as AppConfigService;
  return new TokenService(config);
}

const principal = { userId: 'user_1', role: 'CLINIC_ADMIN' as const, clinicId: 'clinic_1' };
const patient = { userId: 'user_2', role: 'PATIENT' as const, clinicId: null };
const jwt = new JwtService();

describe('TokenService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  describe('access tokens', () => {
    it('signs HS256 tokens with sub/role/cid claims that expire in 15 minutes', () => {
      const token = makeService().signAccessToken(principal);
      // With `complete: true` the type argument is the payload (@nestjs/jwt 12).
      const decoded = jwt.decode<Record<string, number>>(token, { complete: true });

      expect(decoded.header.alg).toBe('HS256');
      expect(decoded.payload).toMatchObject({
        sub: 'user_1',
        role: 'CLINIC_ADMIN',
        cid: 'clinic_1',
      });
      expect((decoded.payload.exp ?? 0) - (decoded.payload.iat ?? 0)).toBe(900);
    });

    it('verifies its own tokens', () => {
      const service = makeService();
      expect(service.verifyAccessToken(service.signAccessToken(principal))).toEqual(principal);
      expect(service.verifyAccessToken(service.signAccessToken(patient))).toEqual(patient);
    });

    it('rejects an expired token', () => {
      jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
      const service = makeService();
      const token = service.signAccessToken(principal);
      jest.setSystemTime(new Date('2026-01-01T00:15:01Z'));

      expect(service.verifyAccessToken(token)).toBeNull();
    });

    it.each([undefined, '', 'garbage', 'a.b.c'])(
      'rejects the missing or malformed token %j',
      (token) => {
        expect(makeService().verifyAccessToken(token)).toBeNull();
      },
    );

    it('rejects a token signed with another secret', () => {
      const forged = jwt.sign({ sub: 'u', role: 'PATIENT', cid: null }, { secret: 'x'.repeat(40) });
      expect(makeService().verifyAccessToken(forged)).toBeNull();
    });

    it('rejects an unsigned (alg=none) token', () => {
      const unsigned = jwt.sign({ sub: 'u', role: 'PATIENT', cid: null }, { algorithm: 'none' });
      expect(makeService().verifyAccessToken(unsigned)).toBeNull();
    });

    it('rejects a validly signed token without the role claim', () => {
      const noRole = jwt.sign({ sub: 'u', cid: null }, { secret: SECRET });
      expect(makeService().verifyAccessToken(noRole)).toBeNull();
    });

    it('rejects a validly signed token with an unknown role', () => {
      const badRole = jwt.sign({ sub: 'u', role: 'ROOT', cid: null }, { secret: SECRET });
      expect(makeService().verifyAccessToken(badRole)).toBeNull();
    });

    it('accepts tokens signed with the previous secret during a rotation', () => {
      const oldToken = makeService({ JWT_ACCESS_SECRET: OLD_SECRET }).signAccessToken(principal);

      expect(makeService().verifyAccessToken(oldToken)).toBeNull();
      expect(
        makeService({ JWT_ACCESS_SECRET_PREVIOUS: OLD_SECRET }).verifyAccessToken(oldToken),
      ).toEqual(principal);
    });
  });

  describe('refresh tokens', () => {
    it('generates 32 random bytes as base64url with a SHA-256 hex hash', () => {
      const service = makeService();
      const { token, hash } = service.generateRefreshToken();

      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
      expect(service.hashRefreshToken(token)).toBe(hash);
      expect(service.generateRefreshToken().token).not.toBe(token);
    });

    it('starts a new random family per login', () => {
      const service = makeService();
      expect(service.newFamilyId()).toMatch(/^[0-9a-f-]{36}$/);
      expect(service.newFamilyId()).not.toBe(service.newFamilyId());
    });

    it('compares hashes in constant time', () => {
      const service = makeService();
      const { hash } = service.generateRefreshToken();
      const other = service.generateRefreshToken().hash;

      expect(service.hashesEqual(hash, hash)).toBe(true);
      expect(service.hashesEqual(hash, other)).toBe(false);
      expect(service.hashesEqual(hash, hash.slice(0, 10))).toBe(false);
      expect(service.hashesEqual('', '')).toBe(false);
    });
  });
});
