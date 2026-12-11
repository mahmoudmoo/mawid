'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { doctorErrorKey } from '@/lib/doctors/errors';
import {
  CreateDoctorSchema,
  VISIT_MINUTES_MAX,
  VISIT_MINUTES_MIN,
  VISIT_MINUTES_STEP,
  type AdminDoctor,
  type CreateDoctorInput,
  type Specialty,
} from '@mawid/shared';

const FIELDS = [
  'nameEn',
  'nameAr',
  'specialtyKey',
  'feeEgp',
  'visitMinutes',
  'bioEn',
  'bioAr',
] as const;
type Field = (typeof FIELDS)[number];
type FieldErrors = Partial<Record<Field, string>>;

type ErrorKey =
  'nameInvalid' | 'specialtyInvalid' | 'feeInvalid' | 'visitMinutesInvalid' | 'bioTooLong';

const VISIT_OPTIONS = Array.from(
  { length: (VISIT_MINUTES_MAX - VISIT_MINUTES_MIN) / VISIT_MINUTES_STEP + 1 },
  (_, index) => VISIT_MINUTES_MIN + index * VISIT_MINUTES_STEP,
);

export interface DoctorFormProps {
  specialties: readonly Specialty[];
  /** Present when editing; the form then starts from this doctor. */
  doctor?: AdminDoctor;
  submitLabel: string;
  pendingLabel: string;
  pending: boolean;
  /** The failed request of the last submit, shown above the button. */
  error: unknown;
  onSubmit: (input: CreateDoctorInput) => void;
  onCancel?: () => void;
}

/**
 * Add/edit form for a doctor. Validation uses the same Zod schema as the API, so the messages
 * the admin sees are exactly the rules the server enforces; the API's answer is the backstop.
 */
export function DoctorForm({
  specialties,
  doctor,
  submitLabel,
  pendingLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: DoctorFormProps) {
  const t = useTranslations('doctors');
  const tc = useTranslations('common');
  const locale = useLocale();
  const [values, setValues] = useState({
    nameEn: doctor?.nameEn ?? '',
    nameAr: doctor?.nameAr ?? '',
    specialtyKey: doctor?.specialty.key ?? '',
    feeEgp: doctor ? String(doctor.feeEgp) : '',
    visitMinutes: String(doctor?.visitMinutes ?? 30),
    bioEn: doctor?.bioEn ?? '',
    bioAr: doctor?.bioAr ?? '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});

  const set = (field: Field) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = CreateDoctorSchema.safeParse({
      ...values,
      // Empty text is not a number: it would otherwise coerce to 0 and show a misleading message.
      feeEgp: values.feeEgp.trim() === '' ? Number.NaN : Number(values.feeEgp),
      visitMinutes: Number(values.visitMinutes),
    });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = FIELDS.find((name) => name === issue.path[0]);
        // eslint-disable-next-line security/detect-object-injection -- `field` is one of the FIELDS literals
        if (field) next[field] ??= t(`errors.${issue.message as ErrorKey}`);
      }
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit(parsed.data);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t('form.nameEn')} error={errors.nameEn} required>
          <Input
            name="nameEn"
            dir="ltr"
            autoComplete="off"
            value={values.nameEn}
            onChange={(event) => {
              set('nameEn')(event.target.value);
            }}
          />
        </FormField>
        <FormField label={t('form.nameAr')} error={errors.nameAr} required>
          <Input
            name="nameAr"
            dir="rtl"
            autoComplete="off"
            value={values.nameAr}
            onChange={(event) => {
              set('nameAr')(event.target.value);
            }}
          />
        </FormField>
        <FormField label={t('form.specialty')} error={errors.specialtyKey} required>
          <Select
            name="specialtyKey"
            value={values.specialtyKey}
            onChange={(event) => {
              set('specialtyKey')(event.target.value);
            }}
          >
            <option value="">{t('form.specialtyPlaceholder')}</option>
            {specialties.map((specialty) => (
              <option key={specialty.key} value={specialty.key}>
                {locale === 'ar' ? specialty.nameAr : specialty.nameEn}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={t('form.fee')} error={errors.feeEgp} required>
          <Input
            name="feeEgp"
            type="number"
            inputMode="numeric"
            min={1}
            dir="ltr"
            className="text-start"
            value={values.feeEgp}
            onChange={(event) => {
              set('feeEgp')(event.target.value);
            }}
          />
        </FormField>
        <FormField label={t('form.visitMinutes')} error={errors.visitMinutes} required>
          <Select
            name="visitMinutes"
            value={values.visitMinutes}
            onChange={(event) => {
              set('visitMinutes')(event.target.value);
            }}
          >
            {VISIT_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {t('form.minutesOption', { minutes })}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <FormField label={t('form.bioEn')} error={errors.bioEn} hint={t('form.optional')}>
        <Textarea
          name="bioEn"
          dir="ltr"
          value={values.bioEn}
          onChange={(event) => {
            set('bioEn')(event.target.value);
          }}
        />
      </FormField>
      <FormField label={t('form.bioAr')} error={errors.bioAr} hint={t('form.optional')}>
        <Textarea
          name="bioAr"
          dir="rtl"
          value={values.bioAr}
          onChange={(event) => {
            set('bioAr')(event.target.value);
          }}
        />
      </FormField>

      {error ? (
        <p role="alert" className="text-danger rounded-md bg-red-50 px-3 py-2 text-sm">
          {t(`errors.${doctorErrorKey(error)}`)}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            {tc('cancel')}
          </Button>
        ) : null}
        <Button type="submit" loading={pending}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}
