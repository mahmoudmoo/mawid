import createNextIntlPlugin from 'next-intl/plugin';

import type { NextConfig } from 'next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** Where the API lives. Read at build time (set per environment on Vercel). */
const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

/**
 * Baseline hardening for every page. No CSP yet: Next.js inlines bootstrap scripts, so a safe
 * policy needs per-request nonces.
 * - nosniff: the browser must not guess a type for a response (script-from-upload attacks).
 * - X-Frame-Options: the dashboard is never meant to be framed (clickjacking).
 * - Referrer-Policy: do not leak dashboard paths to third parties.
 * - Permissions-Policy: the app uses no camera, microphone or geolocation.
 */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  /**
   * Same-origin API proxy: the browser calls `/api/*` on the web origin and Next forwards it to
   * the API. Web and API are different sites in production (`*.vercel.app` is a public suffix),
   * so without the proxy `SameSite=Lax` session cookies would never be sent. Through the proxy
   * they are first-party cookies.
   */
  rewrites() {
    return Promise.resolve([{ source: '/api/:path*', destination: `${apiUrl}/:path*` }]);
  },
  headers() {
    return Promise.resolve([{ source: '/:path*', headers: SECURITY_HEADERS }]);
  },
};

export default withNextIntl(nextConfig);
