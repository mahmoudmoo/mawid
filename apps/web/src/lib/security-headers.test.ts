import { describe, expect, it } from 'vitest';

import nextConfig from '../../next.config';

async function headersFor(source: string): Promise<Record<string, string>> {
  const rules = await nextConfig.headers?.();
  const rule = rules?.find((r) => r.source === source);
  return Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
}

describe('dashboard security headers', () => {
  it('sends the hardening headers on every route', async () => {
    const headers = await headersFor('/:path*');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Permissions-Policy']).toContain('camera=()');
  });

  it('sends a Content-Security-Policy that blocks framing, plugins and foreign scripts', async () => {
    const csp = (await headersFor('/:path*'))['Content-Security-Policy'] ?? '';
    const directives = new Map(
      csp.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)] as const),
    );
    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'self'"]);
    expect(directives.get('form-action')).toEqual(["'self'"]);
    // Only our own origin and Google's sign-in script may run.
    const scriptHosts = (directives.get('script-src') ?? []).filter((v) => v.startsWith('https:'));
    expect(scriptHosts).toEqual(['https://accounts.google.com/gsi/client']);
    expect(csp).not.toContain('*');
  });
});
