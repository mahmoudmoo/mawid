'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiRequestError } from '@/lib/api/client';
import { googleClientId } from '@/lib/auth/google-identity';
import { useDemoLogin, useDemoMode, useGoogleLogin, useLogin, useMe } from '@/lib/auth/session';
import { LoginSchema } from '@mawid/shared';

import { GoogleSignInButton } from './google-sign-in-button';

/** API error codes with their own message; everything else is the generic one. */
const KNOWN_ERRORS = [
  'INVALID_CREDENTIALS',
  'RATE_LIMITED',
  'GOOGLE_TOKEN_INVALID',
  'GOOGLE_EMAIL_UNVERIFIED',
  'GOOGLE_SIGN_IN_DISABLED',
] as const;
type KnownError = (typeof KNOWN_ERRORS)[number];

function errorKey(error: Error): KnownError | 'generic' {
  const code = error instanceof ApiRequestError ? error.code : '';
  return KNOWN_ERRORS.find((known) => known === code) ?? 'generic';
}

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
  const locale = useLocale();
  const me = useMe();
  const login = useLogin();
  const google = useGoogleLogin();
  const demo = useDemoLogin();
  const demoMode = useDemoMode();
  const clientId = googleClientId();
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
    google.reset();
    demo.reset();
    // On success the session lands in the `me` cache, which triggers `onSignedIn` above.
    login.mutate(parsed.data);
  }

  const { reset: resetLogin } = login;
  const { mutate: googleSignIn } = google;
  const { reset: resetDemo } = demo;
  const signInWithGoogle = useCallback(
    (idToken: string) => {
      resetLogin();
      resetDemo();
      // Same as password sign-in: success lands in the `me` cache and triggers `onSignedIn`.
      googleSignIn({ idToken, locale: locale === 'ar' ? 'ar' : 'en' });
    },
    [resetLogin, resetDemo, googleSignIn, locale],
  );

  // Only the latest attempt's error is shown, whichever way the user tried to sign in.
  const failure = login.error ?? google.error ?? demo.error;
  const serverError = failure ? t(`errors.${errorKey(failure)}`) : null;

  return (
    <div className="flex flex-col gap-5">
      {clientId ? (
        <>
          <GoogleSignInButton clientId={clientId} onCredential={signInWithGoogle} />
          {google.isPending ? (
            <p role="status" className="text-muted-foreground text-center text-sm">
              {t('login.googleSigningIn')}
            </p>
          ) : null}
          <div className="text-muted-foreground flex items-center gap-3 text-sm" aria-hidden="true">
            <span className="bg-border h-px flex-1" />
            {t('login.or')}
            <span className="bg-border h-px flex-1" />
          </div>
        </>
      ) : null}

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

      {demoMode.data === true ? (
        <section aria-labelledby="demo-heading" className="flex flex-col gap-3 border-t pt-5">
          <h2 id="demo-heading" className="text-sm font-semibold">
            {t('login.demo.title')}
          </h2>
          <Button
            type="button"
            variant="secondary"
            loading={demo.isPending}
            onClick={() => {
              login.reset();
              google.reset();
              demo.mutate({ role: 'CLINIC_ADMIN' });
            }}
            className="w-full py-3 text-base"
          >
            {demo.isPending ? t('login.demo.signingIn') : t('login.demo.admin')}
          </Button>
          <p className="text-muted-foreground text-sm">{t('login.demo.note')}</p>
        </section>
      ) : null}

      <p className="text-muted-foreground text-sm">{t('login.adminsOnly')}</p>
    </div>
  );
}
