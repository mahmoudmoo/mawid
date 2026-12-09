import { createCorsOriginCheck, isValidCorsOrigin } from './cors-origins';

const PREVIEW_PATTERN = 'https://mawid-web-*-mahmoud-ashraf2.vercel.app';

describe('isValidCorsOrigin', () => {
  it.each([
    'http://localhost:3000',
    'https://mawid-web.vercel.app',
    PREVIEW_PATTERN,
    'https://*-preview.example.com',
  ])('accepts %s', (origin) => {
    expect(isValidCorsOrigin(origin)).toBe(true);
  });

  it.each([
    ['not a URL', 'not-a-url'],
    ['no scheme', 'mawid-web.vercel.app'],
    ['another scheme', 'ftp://mawid-web.vercel.app'],
    ['a path', 'https://mawid-web.vercel.app/'],
    ['credentials', 'https://user@mawid-web.vercel.app'],
    ['an upper-case host', 'https://Mawid-web.vercel.app'],
    ['an underscore', 'https://mawid_web.vercel.app'],
    ['any subdomain', 'https://*.vercel.app'],
    ['a bare wildcard label', 'https://*-.example.com'],
    ['a wildcard outside the first label', 'https://mawid.*.example.com'],
    ['a wildcard on a two-label host', 'https://mawid-*.app'],
    ['two wildcards', 'https://*-web-*.example.com'],
    ['a wildcard in the port', 'https://mawid.example.com:*'],
  ])('rejects %s', (_case, origin) => {
    expect(isValidCorsOrigin(origin)).toBe(false);
  });
});

describe('createCorsOriginCheck', () => {
  const isAllowed = createCorsOriginCheck(['https://mawid-web.vercel.app', PREVIEW_PATTERN]);

  it('allows exact origins', () => {
    expect(isAllowed('https://mawid-web.vercel.app')).toBe(true);
  });

  it('lets requests without an Origin header through (not a CORS request)', () => {
    expect(isAllowed(undefined)).toBe(true);
  });

  it.each([
    'https://mawid-web-git-doc-4-mahmoud-ashraf2.vercel.app',
    'https://mawid-web-a1b2c3d4e-mahmoud-ashraf2.vercel.app',
  ])('allows the preview origin %s', (origin) => {
    expect(isAllowed(origin)).toBe(true);
  });

  it.each([
    'https://evil.example',
    'http://mawid-web.vercel.app',
    'https://mawid-web-x-mahmoud-ashraf2.vercel.app.evil.example',
    'https://evil.mawid-web-x-mahmoud-ashraf2.vercel.app',
    'https://mawid-web-a.b-mahmoud-ashraf2.vercel.app',
    'https://mawid-web--mahmoud-ashraf2.vercel.app',
    'https://mawid-web-mahmoud-ashraf2.vercel.app',
  ])('rejects %s', (origin) => {
    expect(isAllowed(origin)).toBe(false);
  });
});
