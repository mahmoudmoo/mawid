import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import DashboardLayout from './layout';

vi.mock('@/components/dashboard/dashboard-gate', () => ({
  DashboardGate: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="gate">{children}</div>
  ),
}));

describe('dashboard layout', () => {
  it('wraps every dashboard page in the sign-in gate', () => {
    render(
      <DashboardLayout>
        <p>page</p>
      </DashboardLayout>,
    );
    expect(screen.getByTestId('gate')).toContainElement(screen.getByText('page'));
  });
});
