import { EnvSchema, EXAMPLE_JWT_SECRET, validateEnv } from './env.schema';

const TEST_SECRET = 's'.repeat(32);

const validEnv = {
  NODE_ENV: 'production',
  API_PORT: '4000',
  CORS_ORIGINS: 'http://localhost:3000, https://app.mawid.test',
  LOG_LEVEL: 'warn',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/mawid',
  JWT_ACCESS_SECRET: TEST_SECRET,
};

describe('validateEnv', () => {
  it('parses a valid environment into typed values', () => {
    expect(validateEnv(validEnv)).toEqual({
      NODE_ENV: 'production',
      API_PORT: 4000,
      CORS_ORIGINS: ['http://localhost:3000', 'https://app.mawid.test'],
      LOG_LEVEL: 'warn',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/mawid',
      DATABASE_POOL_MAX: 10,
      DATABASE_POOL_TIMEOUT_MS: 10_000,
      APP_VERSION: undefined,
      CRON_SECRET: undefined,
      DEMO_MODE: false,
      JWT_ACCESS_SECRET: TEST_SECRET,
      JWT_ACCESS_SECRET_PREVIOUS: undefined,
      AUTH_RATE_LIMIT: 5,
      AUTH_COOKIE_PATH_PREFIX: '/api',
      GOOGLE_CLIENT_IDS: [],
      GOOGLE_TOKEN_VERIFIER: 'google',
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: undefined,
      GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite',
      TRUST_PROXY: false,
    });
  });

  it('applies defaults for optional variables', () => {
    const env = validateEnv({
      CORS_ORIGINS: 'http://localhost:3000',
      DATABASE_URL: 'postgres://localhost/mawid',
      JWT_ACCESS_SECRET: TEST_SECRET,
    });

    expect(env).toMatchObject({ NODE_ENV: 'development', API_PORT: 4000, LOG_LEVEL: 'info' });
  });

  describe('database pool', () => {
    it('parses a custom pool size and wait', () => {
      expect(
        validateEnv({ ...validEnv, DATABASE_POOL_MAX: '3', DATABASE_POOL_TIMEOUT_MS: '250' }),
      ).toMatchObject({ DATABASE_POOL_MAX: 3, DATABASE_POOL_TIMEOUT_MS: 250 });
    });

    it.each([
      ['DATABASE_POOL_MAX', '0'],
      ['DATABASE_POOL_MAX', 'many'],
      ['DATABASE_POOL_TIMEOUT_MS', '0'],
      ['DATABASE_POOL_TIMEOUT_MS', '120000'],
    ])('rejects %s=%s', (key, value) => {
      expect(() => validateEnv({ ...validEnv, [key]: value })).toThrow(key);
    });
  });

  describe('APP_VERSION', () => {
    const sha = '9ffba022330a7801676a3b550d8517300969d15e';

    it('uses APP_VERSION when set', () => {
      expect(
        validateEnv({ ...validEnv, APP_VERSION: sha, VERCEL_GIT_COMMIT_SHA: 'other' }).APP_VERSION,
      ).toBe(sha);
    });

    it("falls back to Vercel's VERCEL_GIT_COMMIT_SHA", () => {
      expect(validateEnv({ ...validEnv, VERCEL_GIT_COMMIT_SHA: sha }).APP_VERSION).toBe(sha);
    });

    it('stays undefined when neither is set', () => {
      expect(validateEnv(validEnv).APP_VERSION).toBeUndefined();
    });

    it.each(['', 'has spaces', '<script>', 'x'.repeat(65)])('rejects %j', (value) => {
      expect(() => validateEnv({ ...validEnv, APP_VERSION: value })).toThrow(/APP_VERSION/);
    });
  });

  describe('CRON_SECRET', () => {
    it('is optional (the cron route then fails closed)', () => {
      expect(validateEnv(validEnv).CRON_SECRET).toBeUndefined();
    });

    it('rejects a secret shorter than 16 characters', () => {
      expect(() => validateEnv({ ...validEnv, CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/);
    });

    it('accepts a long enough secret', () => {
      const secret = 'c'.repeat(32);
      expect(validateEnv({ ...validEnv, CRON_SECRET: secret }).CRON_SECRET).toBe(secret);
    });
  });

  describe('DEMO_MODE', () => {
    it('is off by default', () => {
      expect(validateEnv(validEnv).DEMO_MODE).toBe(false);
    });

    it('turns on only for the literal "true"', () => {
      expect(validateEnv({ ...validEnv, DEMO_MODE: 'true' }).DEMO_MODE).toBe(true);
      expect(validateEnv({ ...validEnv, DEMO_MODE: 'false' }).DEMO_MODE).toBe(false);
    });

    it.each(['1', 'TRUE', 'yes', ''])('rejects %j instead of guessing', (value) => {
      expect(() => validateEnv({ ...validEnv, DEMO_MODE: value })).toThrow(/DEMO_MODE/);
    });
  });

  it('trusts proxy headers only on the Vercel runtime', () => {
    expect(validateEnv({ ...validEnv, VERCEL: '1' }).TRUST_PROXY).toBe(true);
    expect(validateEnv(validEnv).TRUST_PROXY).toBe(false);
  });

  it('accepts a Vercel preview wildcard in CORS_ORIGINS', () => {
    const env = validateEnv({
      ...validEnv,
      CORS_ORIGINS: 'https://mawid-web.vercel.app,https://mawid-web-*-team.vercel.app',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'https://mawid-web.vercel.app',
      'https://mawid-web-*-team.vercel.app',
    ]);
  });

  it('throws naming DATABASE_URL when it is missing', () => {
    const withoutDb: Partial<typeof validEnv> = { ...validEnv };
    delete withoutDb.DATABASE_URL;

    expect(() => validateEnv(withoutDb)).toThrow(/DATABASE_URL/);
  });

  it('never echoes secret values in the error message', () => {
    const invalid = { ...validEnv, DATABASE_URL: 'mysql://root:SuperSecret@db/prod' };

    expect(() => validateEnv(invalid)).toThrow(/DATABASE_URL/);
    expect(() => validateEnv(invalid)).not.toThrow(/SuperSecret/);
  });

  it.each([
    ['API_PORT', { API_PORT: '70000' }],
    ['API_PORT', { API_PORT: 'abc' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: 'not-a-url' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: ' , ' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: 'https://*.vercel.app' }],
    ['LOG_LEVEL', { LOG_LEVEL: 'verbose' }],
    ['NODE_ENV', { NODE_ENV: 'staging' }],
  ])('rejects an invalid %s', (name, override) => {
    expect(() => validateEnv({ ...validEnv, ...override })).toThrow(name);
  });

  describe('auth', () => {
    it('requires JWT_ACCESS_SECRET with at least 32 characters', () => {
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: undefined })).toThrow(
        /JWT_ACCESS_SECRET/,
      );
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: 'x'.repeat(31) })).toThrow(
        /JWT_ACCESS_SECRET: must be at least 32 characters/,
      );
    });

    it('accepts an optional previous secret for rotation, with the same rules', () => {
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET_PREVIOUS: 'short' })).toThrow(
        /JWT_ACCESS_SECRET_PREVIOUS/,
      );
      expect(
        validateEnv({ ...validEnv, JWT_ACCESS_SECRET_PREVIOUS: 'y'.repeat(32) })
          .JWT_ACCESS_SECRET_PREVIOUS,
      ).toBe('y'.repeat(32));
    });

    it('refuses the .env.example placeholder in production only', () => {
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: EXAMPLE_JWT_SECRET })).toThrow(
        /JWT_ACCESS_SECRET: is the public .env.example placeholder/,
      );
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'development', JWT_ACCESS_SECRET: EXAMPLE_JWT_SECRET })
          .JWT_ACCESS_SECRET,
      ).toBe(EXAMPLE_JWT_SECRET);
    });

    it('caps AUTH_RATE_LIMIT at 5 in production, but lets test harnesses raise it', () => {
      expect(() => validateEnv({ ...validEnv, AUTH_RATE_LIMIT: '6' })).toThrow(
        /AUTH_RATE_LIMIT: must be at most 5/,
      );
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'test', AUTH_RATE_LIMIT: '50' }).AUTH_RATE_LIMIT,
      ).toBe(50);
    });

    it('leaves Google sign-in off when GOOGLE_CLIENT_IDS is unset, so the API still boots', () => {
      const env = validateEnv(validEnv);
      expect(env.GOOGLE_CLIENT_IDS).toEqual([]);
      expect(env.GOOGLE_TOKEN_VERIFIER).toBe('google');
    });

    it('splits and trims GOOGLE_CLIENT_IDS', () => {
      expect(
        validateEnv({
          ...validEnv,
          GOOGLE_CLIENT_IDS:
            ' 1-web.apps.googleusercontent.com, 1-android.apps.googleusercontent.com,',
        }).GOOGLE_CLIENT_IDS,
      ).toEqual(['1-web.apps.googleusercontent.com', '1-android.apps.googleusercontent.com']);
    });

    it('rejects a GOOGLE_CLIENT_IDS entry that is not an OAuth client id', () => {
      expect(() => validateEnv({ ...validEnv, GOOGLE_CLIENT_IDS: 'my-secret' })).toThrow(
        /GOOGLE_CLIENT_IDS/,
      );
    });

    it.each(['production', 'development'])(
      'refuses the fake Google verifier when NODE_ENV=%s (it would accept forged tokens)',
      (nodeEnv) => {
        expect(() =>
          validateEnv({ ...validEnv, NODE_ENV: nodeEnv, GOOGLE_TOKEN_VERIFIER: 'fake' }),
        ).toThrow(/GOOGLE_TOKEN_VERIFIER: can only be "fake" when NODE_ENV=test/);
      },
    );

    it('allows the fake Google verifier in tests', () => {
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'test', GOOGLE_TOKEN_VERIFIER: 'fake' })
          .GOOGLE_TOKEN_VERIFIER,
      ).toBe('fake');
    });

    it.each(['', '/api', '/api/v1'])('accepts the cookie path prefix %j', (prefix) => {
      expect(
        validateEnv({ ...validEnv, AUTH_COOKIE_PATH_PREFIX: prefix }).AUTH_COOKIE_PATH_PREFIX,
      ).toBe(prefix);
    });

    it.each(['api', '/api/', '/A PI'])('rejects the cookie path prefix %j', (prefix) => {
      expect(() => validateEnv({ ...validEnv, AUTH_COOKIE_PATH_PREFIX: prefix })).toThrow(
        /AUTH_COOKIE_PATH_PREFIX/,
      );
    });
  });

  describe('AI provider', () => {
    it('boots without GEMINI_API_KEY (the agent then answers 503 AI_UNAVAILABLE)', () => {
      const env = validateEnv(validEnv);
      expect(env.AI_PROVIDER).toBe('gemini');
      expect(env.GEMINI_API_KEY).toBeUndefined();
    });

    it('reads the key and a custom model id', () => {
      const env = validateEnv({
        ...validEnv,
        GEMINI_API_KEY: ' k-123 ',
        GEMINI_CHAT_MODEL: 'gemini-x.y-flash',
      });
      expect(env).toMatchObject({ GEMINI_API_KEY: 'k-123', GEMINI_CHAT_MODEL: 'gemini-x.y-flash' });
    });

    it('rejects a model id that is not a plain id (it goes into the request path)', () => {
      expect(() => validateEnv({ ...validEnv, GEMINI_CHAT_MODEL: '../files' })).toThrow(
        /GEMINI_CHAT_MODEL/,
      );
    });

    it('refuses the scripted fake provider in production only', () => {
      expect(() => validateEnv({ ...validEnv, AI_PROVIDER: 'fake' })).toThrow(
        /AI_PROVIDER: cannot be "fake" when NODE_ENV=production/,
      );
      expect(validateEnv({ ...validEnv, NODE_ENV: 'test', AI_PROVIDER: 'fake' }).AI_PROVIDER).toBe(
        'fake',
      );
    });
  });

  it('exposes the schema for reuse', () => {
    expect(EnvSchema.safeParse(validEnv).success).toBe(true);
  });
});
