'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiRequestError } from '@/lib/api/client';
import { useLogin, useMe } from '@/lib/auth/session';
import { LoginSchema } from '@mawid/shared';

import { GoogleIcon } from './google-icon';

interface LoginFormProps {
  /** Called once a session exists (after sign-in, or when the visitor was already signed in). */
  onSignedIn: () => void;
}

type FieldErrors = Partial<Record<'email' | 'password', string>>;

/**
 * Email + password sign-in for the dashboard (cookie mode). Validation uses the same Zod schema
 * as the API; the API's answer is mapped to a localized message by its stable error code, and
 * wrong-email and wrong-password look identical (no account enumeration).
 */
export function LoginForm({ onSignedIn }: LoginFormProps) {
  const t = useTranslations('auth');
  const me = useMe();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Someone who opens /login while already signed in goes straight on.
  const alreadySignedIn = me.data != null;
  useEffect(() => {
    if (alreadySignedIn) onSignedIn();
  }, [alreadySignedIn, onSignedIn]);

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = LoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === 'email' ? 'email' : 'password';
        // eslint-disable-next-line security/detect-object-injection -- `field` is one of two literals
        errors[field] ??= t(`errors.${issue.message}` as 'errors.emailInvalid');
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    // On success the session lands in the `me` cache, which triggers `onSignedIn` above.
    login.mutate(parsed.data);
  }

  const serverError =
    login.error instanceof ApiRequestError && login.error.code === 'INVALID_CREDENTIALS'
      ? t('errors.INVALID_CREDENTIALS')
      : login.error instanceof ApiRequestError && login.error.code === 'RATE_LIMITED'
        ? t('errors.RATE_LIMITED')
        : login.error
          ? t('errors.generic')
          : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Enabled by the "Sign in with Google" issue (MAW-10). */}
      <Button
        variant="secondary"
        disabled
        title={t('login.googleSoon')}
        className="w-full gap-3 py-3 text-base font-semibold"
      >
        <GoogleIcon />
        {t('login.google')}
      </Button>

      <div className="text-muted-foreground flex items-center gap-3 text-sm" aria-hidden="true">
        <span className="bg-border h-px flex-1" />
        {t('login.or')}
        <span className="bg-border h-px flex-1" />
      </div>

      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormField label={t('login.email')} error={fieldErrors.email}>
          <Input
            type="email"
            name="email"
            autoComplete="username"
            dir="ltr"
            placeholder={t('login.emailPlaceholder')}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
            className="py-3 text-start"
          />
        </FormField>
        <FormField label={t('login.password')} error={fieldErrors.password}>
          <Input
            type="password"
            name="password"
            autoComplete="current-password"
            dir="ltr"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
            className="py-3 text-start"
          />
        </FormField>

        {serverError ? (
          <p role="alert" className="text-danger rounded-md bg-red-50 px-3 py-2 text-sm">
            {serverError}
          </p>
        ) : null}

        <Button type="submit" loading={login.isPending} className="w-full py-3 text-base">
          {login.isPending ? t('login.submitting') : t('login.submit')}
        </Button>
      </form>

      <p className="text-muted-foreground text-sm">{t('login.adminsOnly')}</p>
    </div>
  );
}
