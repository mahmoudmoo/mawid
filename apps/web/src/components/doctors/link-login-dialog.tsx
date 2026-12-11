'use client';

import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { doctorErrorKey } from '@/lib/doctors/errors';
import { useLinkUser } from '@/lib/doctors/queries';
import { LinkUserSchema, type AdminDoctor } from '@mawid/shared';

export interface LinkLoginDialogProps {
  doctor: AdminDoctor | null;
  /** Display name of the doctor in the current language. */
  doctorName: string;
  onClose: () => void;
}

/**
 * Two steps on purpose: type the email, then confirm. Linking changes an account's role for good
 * (the only way to grant the doctor role), so it must never happen on a single stray click.
 */
export function LinkLoginDialog({ doctor, doctorName, onClose }: LinkLoginDialogProps) {
  return (
    <Dialog
      open={doctor !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {doctor ? <LinkSteps doctor={doctor} doctorName={doctorName} onClose={onClose} /> : null}
    </Dialog>
  );
}

function LinkSteps({
  doctor,
  doctorName,
  onClose,
}: {
  doctor: AdminDoctor;
  doctorName: string;
  onClose: () => void;
}) {
  const t = useTranslations('doctors');
  const toast = useToast();
  const link = useLinkUser();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  function next(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = LinkUserSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(t('errors.emailInvalid'));
      return;
    }
    setEmailError(null);
    link.reset();
    setConfirmed(parsed.data.email);
  }

  function confirm(address: string) {
    link.mutate(
      { id: doctor.id, input: { email: address } },
      {
        onSuccess: () => {
          toast.show(t('toast.linked'));
          onClose();
        },
      },
    );
  }

  if (confirmed !== null) {
    return (
      <DialogContent
        title={t('linkDialog.confirmTitle', { email: confirmed })}
        description={t('linkDialog.confirmBody', { name: doctorName })}
      >
        {link.error ? (
          <p role="alert" className="text-danger mb-4 rounded-md bg-red-50 px-3 py-2 text-sm">
            {t(`errors.${doctorErrorKey(link.error)}`)}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            disabled={link.isPending}
            onClick={() => {
              link.reset();
              setConfirmed(null);
            }}
          >
            {t('linkDialog.back')}
          </Button>
          <Button
            loading={link.isPending}
            onClick={() => {
              confirm(confirmed);
            }}
          >
            {link.isPending ? t('linkDialog.linking') : t('linkDialog.confirm')}
          </Button>
        </div>
      </DialogContent>
    );
  }

  return (
    <DialogContent
      title={t('linkDialog.title')}
      description={t('linkDialog.description', { name: doctorName })}
    >
      <form onSubmit={next} noValidate className="flex flex-col gap-4">
        <FormField label={t('linkDialog.email')} error={emailError ?? undefined} required>
          <Input
            type="email"
            name="email"
            dir="ltr"
            autoComplete="off"
            className="text-start"
            placeholder={t('linkDialog.emailPlaceholder')}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit">{t('linkDialog.continue')}</Button>
        </div>
      </form>
    </DialogContent>
  );
}
