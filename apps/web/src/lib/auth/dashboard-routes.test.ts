import { describe, expect, it } from 'vitest';

import { DEFAULT_DASHBOARD_PATH, safeNextPath } from './dashboard-routes';

describe('safeNextPath', () => {
  it.each(['/overview', '/calendar', '/doctors', '/chats'])(
    'accepts the dashboard path %s',
    (p) => {
      expect(safeNextPath(p)).toBe(p);
    },
  );

  it.each([
    null,
    undefined,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/overview/../../x',
    '/login',
    '/unknown',
  ])('falls back to the overview for %s', (value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_DASHBOARD_PATH);
  });
});
