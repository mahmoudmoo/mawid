import {
  Bot,
  CalendarCheck,
  ExternalLink,
  LayoutDashboard,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getLandingLinks } from '@/lib/landing-links';
import { cn } from '@/lib/utils';

import { PhoneMockup } from './phone-mockup';

/** Shown as chips in "How it's built". Product names are not translated. */
export const STACK = [
  'NestJS',
  'Next.js',
  'Flutter',
  'PostgreSQL',
  'Prisma',
  'Zod',
  'Claude API',
  'Playwright',
  'GitHub Actions',
  'Vercel',
] as const;

const FEATURES = [
  { key: 'book', Icon: CalendarCheck, screen: 'm-doctor' },
  { key: 'assistant', Icon: Bot, screen: 'm-agent' },
  { key: 'noDouble', Icon: ShieldCheck, screen: 'm-today' },
] as const;

/**
 * The public landing page (`/[locale]`): one link that explains Mawid in seconds and gets people
 * into the demo. A server component; only the language switcher is interactive.
 */
export async function LandingPage({ locale }: Readonly<{ locale: string }>) {
  const t = await getTranslations('home');
  const links = getLandingLinks();
  const newTab = t('footer.openInNewTab');

  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <a
        href="#main"
        className="bg-background focus-visible:ring-ring sr-only rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-10 focus-visible:ring-2"
      >
        {t('nav.skip')}
      </a>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
        <span className="flex items-center gap-2 text-xl font-bold">
          <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md">
            <CalendarCheck className="size-5" aria-hidden="true" />
          </span>
          {t('nav.label')}
        </span>
        {/* The switcher reads the query string, which a statically generated page only knows in
            the browser; Suspense lets the rest of the page prerender. */}
        <Suspense fallback={null}>
          <LanguageSwitcher />
        </Suspense>
      </header>

      <main id="main" className="flex-1">
        <section className="bg-[#f4f7f6]">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 py-12 md:grid-cols-2 md:py-20">
            <div>
              <p className="text-primary-hover text-sm font-semibold">{t('hero.eyebrow')}</p>
              <h1 className="mt-3 text-4xl leading-tight font-bold text-balance md:text-5xl">
                {t('title')}
              </h1>
              <p className="text-muted-foreground mt-4 max-w-xl text-lg">{t('hero.subtitle')}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href={links.webApp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: 'primary' }), 'px-5 py-3 text-base')}
                >
                  <Smartphone className="size-5" aria-hidden="true" />
                  {t('hero.tryWeb')}
                  <span className="sr-only"> ({newTab})</span>
                </a>
                <a
                  href={links.apk}
                  className={cn(buttonVariants({ variant: 'secondary' }), 'px-5 py-3 text-base')}
                >
                  {t('hero.downloadApk')}
                </a>
                <Link
                  href="/login"
                  className={cn(buttonVariants({ variant: 'ghost' }), 'px-5 py-3 text-base')}
                >
                  <LayoutDashboard className="size-5" aria-hidden="true" />
                  {t('hero.dashboard')}
                </Link>
              </div>
              <p className="text-muted-foreground mt-4 text-sm">{t('hero.demoNote')}</p>
            </div>
            <PhoneMockup screen="m-home" locale={locale} alt={t('hero.phoneAlt')} preload />
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-6 py-16">
          <h2 className="text-3xl font-bold">{t('features.title')}</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {FEATURES.map(({ key, Icon, screen }) => {
              return (
                <article key={key} className="bg-background rounded-lg border p-6 shadow-sm">
                  <span className="bg-primary-soft text-primary flex size-10 items-center justify-center rounded-md">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-xl font-semibold">{t(`features.${key}.title`)}</h3>
                  <p className="text-muted-foreground mt-2">{t(`features.${key}.body`)}</p>
                  <PhoneMockup
                    screen={screen}
                    locale={locale}
                    alt={t(`features.${key}.alt`)}
                    className="mt-6 max-w-[220px]"
                  />
                </article>
              );
            })}
          </div>
        </section>

        <section className="bg-[#f4f7f6]">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 py-16 md:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold">{t('dashboard.title')}</h2>
              <p className="text-muted-foreground mt-3 text-lg">{t('dashboard.body')}</p>
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: 'primary' }), 'mt-6 px-5 py-3 text-base')}
              >
                {t('dashboard.cta')}
              </Link>
            </div>
            <Image
              src={`/landing/d-overview-${locale}.png`}
              alt={t('dashboard.alt')}
              width={locale === 'ar' ? 1568 : 941}
              height={locale === 'ar' ? 710 : 426}
              sizes="(min-width: 768px) 560px, 100vw"
              className="h-auto w-full rounded-lg border shadow-md"
            />
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-6 py-16">
          <h2 className="text-3xl font-bold">{t('stack.title')}</h2>
          <p className="text-muted-foreground mt-3 max-w-2xl text-lg">{t('stack.body')}</p>
          <ul className="mt-6 flex flex-wrap gap-2" dir="ltr">
            {STACK.map((item) => (
              <li
                key={item}
                className="bg-primary-soft text-primary-hover rounded-full px-3 py-1 text-sm font-medium"
              >
                {item}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm">
          <p className="text-muted-foreground">{t('footer.tagline')}</p>
          <nav className="flex gap-4">
            <a
              href={links.github}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-hover inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
            >
              {t('footer.github')}
              <ExternalLink className="size-3.5" aria-hidden="true" />
              <span className="sr-only"> ({newTab})</span>
            </a>
            {links.linkedin === null ? null : (
              <a
                href={links.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary-hover inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
              >
                {t('footer.linkedin')}
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span className="sr-only"> ({newTab})</span>
              </a>
            )}
          </nav>
        </div>
      </footer>
    </div>
  );
}
