/** Dashboard sections (the first path segment after the locale), in sidebar order. */
export const DASHBOARD_ROUTES = ['overview', 'calendar', 'doctors', 'chats'] as const;
export type DashboardRoute = (typeof DASHBOARD_ROUTES)[number];

export const DEFAULT_DASHBOARD_PATH = `/${DASHBOARD_ROUTES[0]}`;

/**
 * Where to send the user after sign-in. `next` comes from the URL, so it is untrusted: only an
 * exact dashboard path is accepted (no external URLs, no `//host`, no `javascript:`), which rules
 * out open-redirect abuse. Anything else falls back to the Overview.
 */
export function safeNextPath(next: string | null | undefined): string {
  const match = DASHBOARD_ROUTES.find((route) => next === `/${route}`);
  return match ? `/${match}` : DEFAULT_DASHBOARD_PATH;
}
