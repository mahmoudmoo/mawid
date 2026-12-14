import { describe, expect, it } from 'vitest';

import robots from './robots';
import sitemap from './sitemap';

describe('sitemap', () => {
  it('lists every locale with hreflang alternates for all of them', () => {
    const entries = sitemap();
    expect(entries.map((entry) => entry.url).sort()).toEqual([
      expect.stringMatching(/\/ar$/),
      expect.stringMatching(/\/en$/),
    ]);
    for (const entry of entries) {
      expect(Object.keys(entry.alternates?.languages ?? {}).sort()).toEqual(['ar', 'en']);
    }
  });

  it('ranks the default language first', () => {
    const [first] = sitemap();
    expect(first?.url).toMatch(/\/ar$/);
    expect(first?.priority).toBe(1);
  });
});

describe('robots', () => {
  it('allows the landing page, hides the API proxy and points at the sitemap', () => {
    const result = robots();
    expect(result.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(JSON.stringify(result.rules)).toContain('/api/');
    expect(result.rules).toEqual([expect.objectContaining({ allow: '/' })]);
  });
});
