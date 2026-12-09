import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import proxy, { config } from './proxy';

function run(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(new URL(path, 'http://localhost:3000'), { headers }));
}

const location = (response: Response) => response.headers.get('location');

describe('proxy', () => {
  // eslint-disable-next-line security/detect-non-literal-regexp -- the pattern is our own constant
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  it.each(['/', '/en', '/ar/anything'])('runs for page route %s', (path) => {
    expect(matcher.test(path)).toBe(true);
  });

  it.each(['/api/health', '/_next/static/chunk.js', '/favicon.ico', '/robots.txt'])(
    'skips %s',
    (path) => {
      expect(matcher.test(path)).toBe(false);
    },
  );

  it('sends a visitor without a preference to the default locale (ar)', () => {
    expect(location(run('/'))).toBe('http://localhost:3000/ar');
  });

  it('honours Accept-Language on the first visit', () => {
    expect(location(run('/', { 'accept-language': 'en-US,en;q=0.9' }))).toBe(
      'http://localhost:3000/en',
    );
  });

  it('lets a localized path through', () => {
    const response = run('/en');
    expect(location(response)).toBeNull();
    expect(response.status).toBe(200);
  });
});
