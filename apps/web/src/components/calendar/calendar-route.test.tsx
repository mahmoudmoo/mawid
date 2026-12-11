import { describe, expect, it, vi } from 'vitest';

import { CalendarPage } from './calendar-page';
import { CalendarRoute } from './calendar-route';

const { setRequestLocale } = vi.hoisted(() => ({
  setRequestLocale: vi.fn<(locale: string) => void>(),
}));
vi.mock('next-intl/server', () => ({ setRequestLocale }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('CalendarRoute', () => {
  it('renders the page for a known locale', async () => {
    const element = await CalendarRoute({ params: Promise.resolve({ locale: 'ar' }) });
    expect(element.type).toBe(CalendarPage);
    expect(setRequestLocale).toHaveBeenCalledWith('ar');
  });

  it('404s an unknown locale', async () => {
    await expect(CalendarRoute({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});
