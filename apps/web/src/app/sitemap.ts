import { routing } from '@/i18n/routing';
import { getSiteUrl } from '@/lib/site-url';

import type { MetadataRoute } from 'next';

/** One entry per language of the landing page, each pointing at its translations (`hreflang`). */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = getSiteUrl();
  const languages = Object.fromEntries(routing.locales.map((l) => [l, `${site}/${l}`]));
  return routing.locales.map((locale) => ({
    url: `${site}/${locale}`,
    changeFrequency: 'monthly',
    priority: locale === routing.defaultLocale ? 1 : 0.9,
    alternates: { languages },
  }));
}
