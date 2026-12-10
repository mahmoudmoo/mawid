import { DashboardGate } from '@/components/dashboard/dashboard-gate';

import type { ReactNode } from 'react';

/** Everything under (dashboard) is clinic-admin only; the gate enforces it in the browser, the API on the server. */
export default function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <DashboardGate>{children}</DashboardGate>;
}
