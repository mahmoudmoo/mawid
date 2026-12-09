import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import CatchAll from './[...rest]/page';
import NotFound from './not-found';
import HomePage, { generateMetadata, generateStaticParams } from './page';

import type { ReactElement } from 'react';

type Locale = 'en' | 'ar';
const messagesFor = (locale: Locale) => (locale === 'ar' ? ar : en);

/** The namespaces the page asks for, resolved from the real message files. */
function scopeFor(locale: Locale, namespace: string): Record<string, string> {
  const messages = messagesFor(locale);
  if (namespace === 'home.meta') return messages.home.meta;
  if (namespace === 'common') return messages.common;
  return { badge: messages.home.badge, title: messages.home.title, tagline: messages.home.tagline };
}

// The server-side `getTranslations` resolves keys from the real message files, so the page is
// rendered with the copy users will see.
let currentLocale: Locale = 'en';
const setRequestLocale = vi.hoisted(() => vi.fn());
vi.mock('next-intl/server', () => ({
  setRequestLocale,
  getTranslations: (arg: string | { locale: Locale; namespace: string }) => {
    const { locale, namespace } =
      typeof arg === 'string' ? { locale: currentLocale, namespace: arg } : arg;
    const scope = new Map(Object.entries(scopeFor(locale, namespace)));
    return Promise.resolve((key: string) => scope.get(key));
  },
}));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

async function renderPage(locale: Locale) {
  currentLocale = locale;
  const element = (await HomePage({ params: Promise.resolve({ locale }) })) as ReactElement;
  return render(
    <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe('HomePage', () => {
  it('renders the English placeholder with one H1 and a switch to Arabic', async () => {
    await renderPage('en');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mawid — coming soon');
    expect(screen.getByText(en.home.tagline)).toBeInTheDocument();
    expect(screen.getByRole('banner')).toHaveTextContent('Mawid');
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'العربية' })).toHaveAttribute('lang', 'ar');
    expect(setRequestLocale).toHaveBeenCalledWith('en');
  });

  it('renders the Arabic placeholder with a switch to English', async () => {
    await renderPage('ar');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('موعد — قريبًا');
    expect(screen.getByText(ar.home.tagline)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('lang', 'en');
  });

  it('404s for a locale outside the allow-list', async () => {
    await expect(HomePage({ params: Promise.resolve({ locale: 'fr' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});

describe('generateStaticParams', () => {
  it('pre-renders the page for every locale', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'ar' }, { locale: 'en' }]);
  });
});

describe('generateMetadata', () => {
  it.each(['en', 'ar'] as const)('localizes the title and description (%s)', async (locale) => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale }) });
    expect(metadata).toEqual({
      title: { absolute: messagesFor(locale).home.meta.title },
      description: messagesFor(locale).home.meta.description,
    });
  });

  it('returns nothing for an unknown locale', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'xx' }) })).resolves.toEqual(
      {},
    );
  });
});

describe('NotFound', () => {
  it.each([
    ['en', 'Page not found'],
    ['ar', 'الصفحة غير موجودة'],
  ] as const)('is localized (%s)', (locale, title) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
        <NotFound />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
  });
});

describe('catch-all route', () => {
  it('triggers the localized 404', () => {
    expect(() => {
      CatchAll();
    }).toThrow('NEXT_NOT_FOUND');
  });
});
