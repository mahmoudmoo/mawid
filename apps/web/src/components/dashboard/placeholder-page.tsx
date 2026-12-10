import { getTranslations } from 'next-intl/server';

import { EmptyState } from '@/components/ui/empty-state';
import type { DashboardRoute } from '@/lib/auth/dashboard-routes';

/** Empty page of a dashboard section until its feature issue lands. */
export async function PlaceholderPage({ route }: { route: DashboardRoute }) {
  const t = await getTranslations('dashboard');
  return (
    <main>
      <h1 className="text-2xl font-bold">{t(`pages.${route}.title`)}</h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">{t(`pages.${route}.description`)}</p>
      <EmptyState title={t('comingSoon')} description={t('comingSoonBody')} />
    </main>
  );
}
