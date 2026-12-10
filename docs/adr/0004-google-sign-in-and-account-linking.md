# 0004. Google sign-in and account linking

Status: Accepted

The issue (MAW-10) named this record `0003-…`, but that number was already taken by the session ADR,
so this one is 0004.

## Context

Patients should be able to start with one tap on "Continue with Google", on the Android app, the
Flutter web build and the dashboard. Google sign-in is also the easiest way to take over someone
else's account if it is done carelessly: by trusting an email the client sends, by accepting a token
minted for another app, or by linking accounts on an address Google never verified. Standards §10
sets the rules: the client sends a Google **ID token**, the API verifies it, accounts are linked by
verified email through `AuthIdentity(provider, subject)`, and new accounts are always `PATIENT`.

## Decision

1. **The API verifies, the clients only carry.** Clients send `{ idToken, locale? }` to
   `POST /auth/google`, which answers exactly like `/auth/login` (cookie or bearer mode, ADR 0003).
   `google-auth-library` checks the RS256 signature against Google's certificates, `aud` ∈
   `GOOGLE_CLIENT_IDS` (our web and Android client ids only), `iss` ∈ {`accounts.google.com`,
   `https://accounts.google.com`} and `exp`. The API re-checks `iss`/`aud` itself as defence in depth.
   Name and email are read from the verified token, never from the request body.
2. **Identity is Google's `sub`, not the email.** The lookup order is:
   1. an `AuthIdentity(GOOGLE, sub)` exists → sign into its user (whatever email the token carries
      today, since Google emails can change);
   2. else, if `email_verified === true`, a user with that email exists → link a new identity to it.
      The password, role and clinic stay as they are;
   3. else → create a `PATIENT` with `passwordHash = null`, with the name from the token and the
      client's UI language.

   `email_verified !== true` is refused with 403 `GOOGLE_EMAIL_UNVERIFIED` before any lookup.

3. **One Google account per user.** If the email's user already has a _different_ Google identity,
   the API answers 409 `CONFLICT` and links nothing. A Workspace or custom-domain address can be
   re-issued to a new person (with a new `sub`), and auto-linking would hand them the old account.
4. **Google never grants staff rights.** The repository hard-codes `role: PATIENT, clinicId: null` on
   creation. A clinic admin can still use Google, but only on the account an admin created for them:
   their role comes from the database row.
5. **Races are settled by the database.** Two taps can both reach "not found → create". The unique
   keys on `User.email` and `AuthIdentity(provider, subject)` let one write win. The loser re-reads
   once and signs into the winner's row.
6. **Off until configured.** `GOOGLE_CLIENT_IDS`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` and
   `GOOGLE_WEB_CLIENT_ID` are optional. Without them:
   - the API boots and answers 503 `GOOGLE_SIGN_IN_DISABLED`;
   - the dashboard and the app hide the button.

   A deploy that runs before the Google console is set up degrades instead of breaking.

7. **Testable without Google.** Verification sits behind the abstract `GoogleTokenVerifier`.
   - Unit tests mock it.
   - Integration tests override the provider.
   - The production verifier's tests sign JWTs with a local RSA key and stub only the certificate
     download.
   - E2E runs the API with `GOOGLE_TOKEN_VERIFIER=fake`, which accepts unsigned `fake-google.<claims>`
     tokens. The env schema refuses `fake` unless `NODE_ENV=test`, and the provider factory also
     falls back to the real verifier outside tests.
   - Playwright serves a stub for the GIS script, so no test talks to Google.
8. **Clients use Google's own UI.**
   - Dashboard and Flutter web: the Google Identity Services button (`renderButton`, popup or FedCM).
     Google draws it, so branding and the localized label are Google's.
   - Android: `google_sign_in` 7 (Credential Manager), with the **web** client id as
     `serverClientId`, so its tokens carry an audience the API accepts. The app draws a white button
     with the four-colour "G" and the localized label.
   - A cancelled picker is silent. Other failures map to localized messages by error code.

## Consequences

- Good: one endpoint and one session model for three clients; no Google secret anywhere (ID tokens
  need no client secret); account takeover through email or a foreign token is closed by design and
  covered by tests.
- Good: merging before the OAuth clients exist is safe; the feature turns itself on when the ids are
  set.
- Bad: on the web, GIS renders inside its own iframe, so its label ("Continue with Google" /
  "المتابعة باستخدام Google") is Google's wording, not ours.
- Bad: the Android client is matched by signing-key SHA-1. Until the release keystore lands (MAW-26),
  the deploy workflow restores one stable debug keystore from the `ANDROID_DEBUG_KEYSTORE_BASE64`
  secret; without it every APK gets a new SHA-1 and Google sign-in fails on it
  ([deploy.md](../deploy.md#google-sign-in-setup)).
- Bad: a user whose Google email changes keeps signing into the same account (by `sub`), but the
  Mawid email is not updated automatically.

## Alternatives considered

- **OAuth authorization-code flow on the server** (redirects, client secret): more moving parts and a
  secret to manage, for no benefit here; we only need identity, not Google API access.
- **Trusting the email from the client or from Google's userinfo endpoint**: forgeable or unverified.
- **Linking any verified email without the "one Google account" rule**: simpler, but exposes
  accounts on re-issued addresses.
- **Firebase Authentication**: another vendor and token format, and it duplicates the session model
  of ADR 0003.
