'use client';

import { Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Drawer, DrawerContent } from '@/components/ui/drawer';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import {
  useAdminDoctors,
  useCreateDoctor,
  useSpecialties,
  useToggleAccepting,
  useUpdateDoctor,
} from '@/lib/doctors/queries';
import { summarizeHours } from '@/lib/schedule/hours-summary';
import type { AdminDoctor } from '@mawid/shared';

import { ScheduleDrawer } from '../schedule/schedule-drawer';
import { DoctorForm } from './doctor-form';
import { LinkLoginDialog } from './link-login-dialog';

/**
 * Clinic admin's doctors page: the table, the inline "Add doctor" form, the edit drawer and the
 * link-login dialog. Data comes from the admin API, which scopes everything to the admin's clinic.
 */
export function DoctorsPage() {
  const t = useTranslations('doctors');
  const tp = useTranslations('dashboard.pages.doctors');
  const tc = useTranslations('common');
  const locale = useLocale();
  const toast = useToast();
  const doctors = useAdminDoctors();
  const specialties = useSpecialties();
  const create = useCreateDoctor();
  const update = useUpdateDoctor();
  const toggle = useToggleAccepting();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AdminDoctor | null>(null);
  const [linking, setLinking] = useState<AdminDoctor | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const ts = useTranslations('schedule');

  const nameOf = (doctor: AdminDoctor) => (locale === 'ar' ? doctor.nameAr : doctor.nameEn);
  const specialtyList = specialties.data ?? [];
  const schedulingDoctor = doctors.data?.find((doctor) => doctor.id === scheduling);

  function toggleAccepting(doctor: AdminDoctor, accepting: boolean) {
    toggle.mutate(
      { id: doctor.id, accepting },
      {
        onError: () => {
          toast.show(t('toast.toggleFailed'), 'error');
        },
      },
    );
  }

  function renderBody() {
    if (doctors.isPending) {
      return (
        <div role="status" aria-label={tc('loading')} className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      );
    }
    if (doctors.isError) {
      return (
        <ErrorState
          title={t('loadError')}
          retryLabel={tc('retry')}
          onRetry={() => void doctors.refetch()}
        />
      );
    }
    if (doctors.data.length === 0) {
      return (
        <EmptyState
          title={t('empty.title')}
          description={t('empty.body')}
          action={
            <Button
              onClick={() => {
                setAdding(true);
              }}
            >
              {t('add')}
            </Button>
          }
        />
      );
    }
    return (
      <Table label={t('table.label')} className="[&_td]:px-2.5 [&_th]:px-2.5">
        <thead>
          <tr>
            <TableHeaderCell>{t('table.doctor')}</TableHeaderCell>
            <TableHeaderCell>{t('table.specialty')}</TableHeaderCell>
            <TableHeaderCell>{t('table.fee')}</TableHeaderCell>
            <TableHeaderCell>{t('table.visit')}</TableHeaderCell>
            <TableHeaderCell>{t('table.hours')}</TableHeaderCell>
            <TableHeaderCell>{t('table.bookings')}</TableHeaderCell>
            <TableHeaderCell>{t('table.actions')}</TableHeaderCell>
          </tr>
        </thead>
        <tbody>
          {doctors.data.map((doctor) => (
            <tr key={doctor.id}>
              <TableCell className="min-w-32">
                <p className="font-medium">{nameOf(doctor)}</p>
                <p
                  className="text-muted-foreground text-xs [overflow-wrap:anywhere]"
                  dir={doctor.linkedUser ? 'ltr' : undefined}
                >
                  {doctor.linkedUser
                    ? t('loginLinked', { email: doctor.linkedUser.email })
                    : t('loginMissing')}
                </p>
              </TableCell>
              <TableCell>
                {locale === 'ar' ? doctor.specialty.nameAr : doctor.specialty.nameEn}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {t('feeValue', { fee: doctor.feeEgp })}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {t('visitValue', { minutes: doctor.visitMinutes })}
              </TableCell>
              <TableCell>
                {doctor.workingHours.length === 0 ? (
                  <span className="text-muted-foreground">{t('hoursPending')}</span>
                ) : (
                  <ul className="flex flex-col gap-0.5 text-sm">
                    {summarizeHours(doctor.workingHours, locale, {
                      am: ts('am'),
                      pm: ts('pm'),
                    }).map((line) => (
                      <li key={line.ranges} className="flex flex-col">
                        <span>{line.days}</span>
                        <bdi className="text-muted-foreground whitespace-nowrap">{line.ranges}</bdi>
                      </li>
                    ))}
                  </ul>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={doctor.acceptingBookings}
                    aria-label={t('toggleLabel', { name: nameOf(doctor) })}
                    onCheckedChange={(checked) => {
                      toggleAccepting(doctor, checked);
                    }}
                  />
                  <Badge status={doctor.acceptingBookings ? 'success' : 'neutral'}>
                    {doctor.acceptingBookings ? t('acceptingOn') : t('acceptingOff')}
                  </Badge>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex flex-col items-stretch gap-1.5 xl:flex-row xl:items-center [&>button]:px-2.5 [&>button]:whitespace-nowrap">
                  <Button
                    variant="secondary"
                    aria-label={t('editLabel', { name: nameOf(doctor) })}
                    onClick={() => {
                      update.reset();
                      setEditing(doctor);
                    }}
                  >
                    {t('edit')}
                  </Button>
                  <Button
                    variant="secondary"
                    aria-label={ts('openLabel', { name: nameOf(doctor) })}
                    onClick={() => {
                      setScheduling(doctor.id);
                    }}
                  >
                    {ts('open')}
                  </Button>
                  {doctor.linkedUser ? null : (
                    <Button
                      variant="secondary"
                      aria-label={t('linkLabel', { name: nameOf(doctor) })}
                      onClick={() => {
                        setLinking(doctor);
                      }}
                    >
                      {t('link')}
                    </Button>
                  )}
                </div>
              </TableCell>
            </tr>
          ))}
        </tbody>
      </Table>
    );
  }

  return (
    <main>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{tp('title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{tp('description')}</p>
        </div>
        <Button
          aria-expanded={adding}
          onClick={() => {
            create.reset();
            setAdding((open) => !open);
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t('add')}
        </Button>
      </div>

      {adding ? (
        <Card className="mb-6 p-5">
          <h2 className="mb-4 text-lg font-semibold">{t('addTitle')}</h2>
          <DoctorForm
            specialties={specialtyList}
            submitLabel={t('form.create')}
            pendingLabel={t('form.creating')}
            pending={create.isPending}
            error={create.error}
            onCancel={() => {
              setAdding(false);
            }}
            onSubmit={(input) => {
              create.mutate(input, {
                onSuccess: () => {
                  toast.show(t('toast.created'));
                  setAdding(false);
                },
              });
            }}
          />
        </Card>
      ) : null}

      <Card className="p-4">{renderBody()}</Card>

      <Drawer
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing ? (
          <DrawerContent title={t('drawer.title')} description={t('drawer.description')}>
            <DoctorForm
              doctor={editing}
              specialties={specialtyList}
              submitLabel={t('form.save')}
              pendingLabel={t('form.saving')}
              pending={update.isPending}
              error={update.error}
              onCancel={() => {
                setEditing(null);
              }}
              onSubmit={(input) => {
                update.mutate(
                  { id: editing.id, changes: input },
                  {
                    onSuccess: () => {
                      toast.show(t('toast.updated'));
                      setEditing(null);
                    },
                  },
                );
              }}
            />
          </DrawerContent>
        ) : null}
      </Drawer>

      <Drawer
        open={scheduling !== null}
        onOpenChange={(open) => {
          if (!open) setScheduling(null);
        }}
      >
        {schedulingDoctor ? (
          <ScheduleDrawer doctor={schedulingDoctor} doctorName={nameOf(schedulingDoctor)} />
        ) : null}
      </Drawer>

      <LinkLoginDialog
        doctor={linking}
        doctorName={linking ? nameOf(linking) : ''}
        onClose={() => {
          setLinking(null);
        }}
      />
    </main>
  );
}
