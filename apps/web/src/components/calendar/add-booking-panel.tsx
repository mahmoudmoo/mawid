'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { DrawerContent } from '@/components/ui/drawer';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { calendarErrorKey } from '@/lib/calendar/errors';
import { formatMinutes, formatDate, parseWallClock } from '@/lib/schedule/format';
import { AdminCreateBookingSchema, type CalendarDoctor, type CalendarSlot } from '@mawid/shared';

type Field = 'patientName' | 'patientPhone';
type FieldErrors = Partial<Record<Field, string>>;
type ErrorKey = 'fullNameTooShort' | 'fullNameTooLong' | 'phoneInvalid';

export interface AddBookingPanelProps {
  doctor: CalendarDoctor;
  slot: CalendarSlot;
  pending: boolean;
  /** The failed request of the last submit. */
  error: unknown;
  onSubmit: (input: { patientName: string; patientPhone: string }) => void;
}

/**
 * Side panel to book a free time for a caller on the phone. Doctor, date and time are fixed by
 * the cell that was clicked and shown read-only; only the patient is typed. Validation reuses the
 * API's schema so the rules cannot drift; the server's answer (e.g. SLOT_TAKEN) is the backstop.
 */
export function AddBookingPanel({ doctor, slot, pending, error, onSubmit }: AddBookingPanelProps) {
  const t = useTranslations('calendar');
  const ts = useTranslations('schedule');
  const locale = useLocale();
  const [values, setValues] = useState({ patientName: '', patientPhone: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const wall = parseWallClock(slot.startsAt);

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = AdminCreateBookingSchema.safeParse({
      doctorId: doctor.id,
      startsAt: slot.startsAt,
      ...values,
    });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'patientName' || field === 'patientPhone') {
          // eslint-disable-next-line security/detect-object-injection -- `field` is narrowed to the two literals above
          next[field] ??= t(`errors.${issue.message as ErrorKey}`);
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit({ patientName: parsed.data.patientName, patientPhone: parsed.data.patientPhone });
  }

  return (
    <DrawerContent title={t('add.title')} description={t('add.description')}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormField label={t('add.doctor')}>
          <Input readOnly value={locale === 'ar' ? doctor.nameAr : doctor.nameEn} />
        </FormField>
        <div className="grid grid-cols-2 gap-4">
          <FormField label={t('add.date')}>
            <Input readOnly value={formatDate(wall.date, locale)} />
          </FormField>
          <FormField label={t('add.time')}>
            <Input readOnly value={formatMinutes(wall.minutes, { am: ts('am'), pm: ts('pm') })} />
          </FormField>
        </div>
        <FormField label={t('add.patientName')} error={errors.patientName} required>
          <Input
            name="patientName"
            autoComplete="off"
            value={values.patientName}
            onChange={(event) => {
              setValues((current) => ({ ...current, patientName: event.target.value }));
            }}
          />
        </FormField>
        <FormField
          label={t('add.patientPhone')}
          hint={t('add.phoneHint')}
          error={errors.patientPhone}
          required
        >
          <Input
            name="patientPhone"
            type="tel"
            dir="ltr"
            autoComplete="off"
            inputMode="tel"
            placeholder="+20 100 123 4567"
            value={values.patientPhone}
            onChange={(event) => {
              setValues((current) => ({ ...current, patientPhone: event.target.value }));
            }}
          />
        </FormField>
        {error ? (
          <p role="alert" className="text-danger text-sm">
            {t(`errors.${calendarErrorKey(error)}`)}
          </p>
        ) : null}
        <Button type="submit" loading={pending}>
          {pending ? t('add.saving') : t('add.save')}
        </Button>
      </form>
    </DrawerContent>
  );
}
