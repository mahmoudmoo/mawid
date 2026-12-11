'use client';

import { useTranslations } from 'next-intl';

import { DrawerContent } from '@/components/ui/drawer';
import type { AdminDoctor } from '@mawid/shared';

import { HoursEditor } from './hours-editor';
import { TimeOffPanel } from './time-off-panel';

/** Body of the schedule drawer: weekly hours, then time off, for one doctor. */
export function ScheduleDrawer({
  doctor,
  doctorName,
}: {
  doctor: AdminDoctor;
  doctorName: string;
}) {
  const t = useTranslations('schedule');
  return (
    <DrawerContent wide title={t('title', { name: doctorName })} description={t('description')}>
      <div className="flex flex-col gap-8">
        <HoursEditor doctor={doctor} />
        <TimeOffPanel doctorId={doctor.id} />
      </div>
    </DrawerContent>
  );
}
