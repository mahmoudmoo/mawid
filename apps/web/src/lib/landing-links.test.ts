import { describe, expect, it } from 'vitest';

import { DEFAULT_LANDING_LINKS, getLandingLinks } from './landing-links';

describe('getLandingLinks', () => {
  it('uses the production defaults and omits LinkedIn when nothing is configured', () => {
    expect(getLandingLinks({})).toEqual({ ...DEFAULT_LANDING_LINKS, linkedin: null });
  });

  it('accepts valid http(s) overrides', () => {
    const links = getLandingLinks({
      NEXT_PUBLIC_WEB_APP_URL: ' https://app.example.com ',
      NEXT_PUBLIC_APK_URL: 'https://example.com/a.apk',
      NEXT_PUBLIC_GITHUB_URL: 'https://github.com/someone/else',
      NEXT_PUBLIC_LINKEDIN_URL: 'https://www.linkedin.com/in/someone',
    });
    expect(links.webApp).toBe('https://app.example.com/');
    expect(links.apk).toBe('https://example.com/a.apk');
    expect(links.github).toBe('https://github.com/someone/else');
    expect(links.linkedin).toBe('https://www.linkedin.com/in/someone');
  });

  it.each(['javascript:alert(1)', 'not a url', 'ftp://example.com', '   '])(
    'ignores the unsafe or malformed value %j',
    (raw) => {
      const links = getLandingLinks({
        NEXT_PUBLIC_WEB_APP_URL: raw,
        NEXT_PUBLIC_APK_URL: raw,
        NEXT_PUBLIC_GITHUB_URL: raw,
        NEXT_PUBLIC_LINKEDIN_URL: raw,
      });
      expect(links).toEqual({ ...DEFAULT_LANDING_LINKS, linkedin: null });
    },
  );

  it('reads process.env by default', () => {
    expect(getLandingLinks().webApp).toMatch(/^https?:\/\//);
  });
});
