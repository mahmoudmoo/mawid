import { getSiteUrl } from '@/lib/site-url';

import type { MetadataRoute } from 'next';

/** The landing page is public; the API proxy and the signed-in dashboard are not for crawlers. */
export default function robots(): MetadataRoute.Robots {
  const site = getSiteUrl();
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/ar/login', '/en/login'] }],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
