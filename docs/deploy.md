# Deployment

Implements [Engineering Standards §9](ENGINEERING.md#9-cd-deploy-on-merge-to-main). Merging to `main`
deploys everything; nothing reaches production any other way.

| What                | Where                                                                | Live URL                                                                                                                       |
| ------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| API (NestJS)        | Vercel project `mawid-api`, root `apps/api` (one function)           | https://mawid-api-omega.vercel.app — [`/health`](https://mawid-api-omega.vercel.app/health)                                    |
| Dashboard (Next.js) | Vercel project `mawid-web`, root `apps/web`                          | https://mawid-web-seven.vercel.app ([ar](https://mawid-web-seven.vercel.app/ar) · [en](https://mawid-web-seven.vercel.app/en)) |
| App (Flutter web)   | Vercel project `mawid-mobile`, root `apps/mobile`, preset Other      | https://mawid-mobile.vercel.app                                                                                                |
| App (Android APK)   | GitHub Release `latest` (rolling)                                    | https://github.com/mahmoudmoo/mawid/releases/download/latest/mawid.apk                                                         |
| Database            | Neon project `mawid`, region Frankfurt (`fra1` functions next to it) | —                                                                                                                              |
| Vercel account      | Hobby                                                                | —                                                                                                                              |

The issue and the Standards call the Flutter web project `mawid-app`; the Vercel project is named
`mawid-mobile`. Its id lives in the `VERCEL_PROJECT_ID_APP` secret.

## Environments

| Environment    | Triggered by                                                            | Database           |
| -------------- | ----------------------------------------------------------------------- | ------------------ |
| **Production** | `.github/workflows/deploy.yml` after CI is green on a push to `main`    | Neon `main` branch |
| **Preview**    | Vercel's Git integration, on pushes to PR branches — **dashboard only** | none (see below)   |
| **Local**      | `pnpm dev` (+ `pnpm mobile:run:web`)                                    | Docker `db`        |

### Which Vercel projects build from Git

Vercel's dashboard no longer shows an "Ignored Build Step" setting, so each app's `vercel.json` decides
with `git.deploymentEnabled`:

| Project        | `git.deploymentEnabled` | Why                                                                                                                                                                                                                                     |
| -------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mawid-web`    | `{ "main": false }`     | `main` never builds on its own; PR branches get a Preview URL (Vercel comments it on the PR). A preview is the dashboard UI only: without a Preview `NEXT_PUBLIC_API_URL` its `/api/*` proxy points at `localhost`, so data calls fail. |
| `mawid-api`    | `false`                 | No Git builds at all. A preview API would need its own database: pointing it at the production Neon database would let unreviewed code read and write production data, and without Preview env vars it crashes at boot anyway.          |
| `mawid-mobile` | `false`                 | Vercel's build image has no Flutter SDK; the app is built in GitHub Actions and uploaded prebuilt.                                                                                                                                      |

A separate Neon branch per preview (with its own `DATABASE_URL`) is the later improvement that would
let API previews come back.

Production therefore only comes from `deploy.yml`, which runs **after** the `CI` workflow concluded with
`success` for that exact commit. A red CI on `main` produces a skipped `Deploy` run and nothing ships.

## The deploy workflow

`.github/workflows/deploy.yml`, two jobs.

**`deploy`** (GitHub environment `production`):

1. **Gate.** Trigger `workflow_run` of `CI` (`completed`). Runs only if that run concluded `success` and
   was a `push` to `main` in this repository. `workflow_dispatch` re-deploys `main` by hand (refused on
   other branches).
2. **Checkout** the exact `head_sha` CI tested, install from the lockfile.
3. **Migrate.** `pnpm --filter @mawid/api db:migrate` (`prisma migrate deploy`) with `DIRECT_URL`. Only
   this step sees `DIRECT_URL`.
4. **API.** `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod --env APP_VERSION=<sha>`
   (region `fra1`, set in `apps/api/vercel.json`).
5. **API smoke tests.** `scripts/wait-for-health.mjs` polls `/health` every 10 s until it answers 200
   **and** `version` equals the deployed SHA (fails after 10 minutes). Then `GET /health/ready` must answer
   200 (the new build reaches Neon through the pooled URL), and `GET /internal/cron/daily` without a token
   must answer **401**.
6. **Dashboard.** The same three Vercel commands for `mawid-web`, then `/en` and `/ar` must answer 200 with
   `<html lang="en" dir="ltr">` and `<html lang="ar" dir="rtl">`.
7. **Flutter web.** `pnpm mobile:build:web` with `API_URL=https://mawid-api-omega.vercel.app` (compiled in as
   `--dart-define`), then the three Vercel commands for `mawid-mobile`. `apps/mobile/vercel.json` only checks
   that `build/web/index.html` exists and serves `build/web` as static files. Smoke test: the page and
   `flutter_bootstrap.js` answer 200.

**`apk`** (after `deploy` succeeded; the only job with `contents: write`): builds the release APK
(`pnpm mobile:build:apk:release`, signed with the keystore from `ANDROID_DEBUG_KEYSTORE_BASE64` until MAW-26, see
[Android signing](#android-signing)), moves the tag `latest` to the deployed commit
(or creates the release the first time) and uploads `mawid.apk` with `gh release upload --clobber`. The
download URL never changes.

Runs are serialized (`concurrency: deploy-production`, never cancelled half-way through a migration).

### Required reviewers (optional)

The `deploy` job uses the GitHub environment `production`. To require a manual approval before each
release: _Settings → Environments → production → Required reviewers_, optionally a wait timer and
"Deployment branches: `main` only". The secrets below can also move into that environment so only this
job can read them (delete the repo-level copies afterwards).

## Environment variables

Values are never committed. [`.env.example`](../.env.example) documents every variable with a safe local
default.

### Vercel — `mawid-api` (Production; mark secrets _Sensitive_)

| Variable                                         | Value / notes                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                       | `production`                                                                                                                                                                                                                                                                                           |
| `LOG_LEVEL`                                      | `info`                                                                                                                                                                                                                                                                                                 |
| `DATABASE_URL`                                   | **Secret.** Neon **pooled** connection string (`…-pooler….neon.tech/…?sslmode=require`). The app never uses the direct URL.                                                                                                                                                                            |
| `DATABASE_POOL_MAX` / `DATABASE_POOL_TIMEOUT_MS` | Not set: 10 connections per instance, and a request waits at most 10 s for one before it gets a retryable 503 `SERVICE_BUSY`.                                                                                                                                                                          |
| `CORS_ORIGINS`                                   | `https://mawid-web-seven.vercel.app,https://mawid-mobile.vercel.app` — the dashboard and the Flutter web app. Exact origins only; broad patterns such as `https://*.vercel.app` are rejected at boot.                                                                                                  |
| `CRON_SECRET`                                    | **Secret**, ≥ 16 chars. Vercel Cron sends it as `Authorization: Bearer …` to `GET /internal/cron/daily` (03:00 UTC). Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Unset: that route answers 401 to everyone (fail closed) and the daily job never runs. |
| `DEMO_MODE`                                      | Optional, default off. Exactly `true` enables the one-tap demo logins (`POST /auth/demo`, see "Demo mode"). Anything else keeps the route a 404.                                                                                                                                                       |
| `JWT_ACCESS_SECRET`                              | **Secret, required** (the API refuses to boot without it), ≥ 32 chars; the `.env.example` placeholder is refused in production. Signs the 15-minute access tokens. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.                                         |
| `JWT_ACCESS_SECRET_PREVIOUS`                     | Optional. Only during a rotation (see below).                                                                                                                                                                                                                                                          |
| `AUTH_RATE_LIMIT`                                | Not set: defaults to 5 signup/login attempts per minute per IP; production refuses anything higher.                                                                                                                                                                                                    |
| `AUTH_COOKIE_PATH_PREFIX`                        | Not set: defaults to `/api`, the dashboard's proxy prefix, which the refresh cookie's path must include.                                                                                                                                                                                               |
| `APP_VERSION`                                    | **Not set in the dashboard.** The workflow passes the commit SHA per deployment (`--env`); a Git-built deployment would fall back to Vercel's `VERCEL_GIT_COMMIT_SHA`; locally it is the package version.                                                                                              |

| `GOOGLE_CLIENT_IDS` | Comma-separated Google OAuth client ids: the **web** client id and the **Android** client id (`…apps.googleusercontent.com`). Public identifiers, not secrets. ID tokens whose `aud` is not in this list are refused. Unset: `POST /auth/google` answers 503 `GOOGLE_SIGN_IN_DISABLED`, the rest of the API works. See [Google sign-in setup](#google-sign-in-setup). |

Never set `GOOGLE_TOKEN_VERIFIER` in Vercel: it exists for the E2E harness only and the API refuses
`fake` unless `NODE_ENV=test`.

AI agent (MAW-20):

| Variable            | Value / notes                                                                                                                                                                                                               |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AI_PROVIDER`       | Not set: defaults to `gemini`. `fake` (the scripted test model) is refused when `NODE_ENV=production`.                                                                                                                      |
| `GEMINI_API_KEY`    | **Secret.** Google AI Studio API key for the agent chat. Unset: the API still boots and `POST /agent/messages` answers 503 `AI_UNAVAILABLE`; everything else works. Sent only in the `x-goog-api-key` header, never logged. |
| `GEMINI_CHAT_MODEL` | Not set: `gemini-3.5-flash-lite`. Any Gemini model id with function calling.                                                                                                                                                |

Later issues add their variables here when they land. `VERCEL=1` is set by Vercel and makes the API trust
`X-Forwarded-For` (Vercel's edge overwrites it). `API_PORT` is ignored on Vercel (the runtime owns the
socket).

### Vercel — `mawid-web` (Production)

| Variable                       | Value / notes                                                                                                                                                                                                                          |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`          | `https://mawid-api-omega.vercel.app` — destination of the `/api/*` proxy, baked in at build time (redeploy after changing it). A plain variable, never _Sensitive_: sensitive values are not available to the prebuilt `vercel build`. |
| `NEXT_PUBLIC_SITE_URL`         | **Optional — leave unset.** Public origin for absolute metadata URLs; defaults to `https://mawid-web-seven.vercel.app`.                                                                                                                |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | The Google OAuth **web** client id. Baked in at build time (redeploy after setting it); a plain variable, never _Sensitive_. Unset: the dashboard hides "Continue with Google".                                                        |

### Vercel — `mawid-mobile`

None. The API URL is compiled into the Flutter build by `deploy.yml` (`API_URL` in the workflow's `env`).

### GitHub — repository secrets (Settings → Secrets and variables → Actions)

| Secret                          | Used by                                | How to get it                                                                                                                                                                                                                  |
| ------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VERCEL_TOKEN`                  | `deploy.yml` (Vercel CLI)              | Vercel → Account Settings → Tokens (scope: the account that owns the 3 projects)                                                                                                                                               |
| `VERCEL_ORG_ID`                 | `deploy.yml`                           | Vercel → Settings → General → Team/User ID                                                                                                                                                                                     |
| `VERCEL_PROJECT_ID_API`         | `deploy.yml`                           | `mawid-api` → Settings → General → Project ID                                                                                                                                                                                  |
| `VERCEL_PROJECT_ID_WEB`         | `deploy.yml`                           | `mawid-web` → Settings → General → Project ID                                                                                                                                                                                  |
| `VERCEL_PROJECT_ID_APP`         | `deploy.yml`                           | `mawid-mobile` → Settings → General → Project ID                                                                                                                                                                               |
| `DIRECT_URL`                    | `deploy.yml`, migration step only      | Neon → Connection details → **un**-pooled connection string                                                                                                                                                                    |
| `GOOGLE_WEB_CLIENT_ID`          | `deploy.yml`, Flutter web + APK builds | The Google OAuth **web** client id (same value as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`). Unset: the app hides Google sign-in.                                                                                                        |
| `ANDROID_KEYSTORE_BASE64`       | `deploy.yml`, APK build (release)      | Base64 of the **release** keystore. When set, the APK is release-signed with it and the four `ANDROID_*` secrets are required. Unset: the pinned debug keystore below is used. See [Release signing](#release-signing-maw-26). |
| `ANDROID_KEY_ALIAS`             | `deploy.yml`, APK build (release)      | Key alias of the release keystore (`mawid-release` in the command below). Required with `ANDROID_KEYSTORE_BASE64`.                                                                                                             |
| `ANDROID_STORE_PASSWORD`        | `deploy.yml`, APK build (release)      | Store password of the release keystore. Required with `ANDROID_KEYSTORE_BASE64`.                                                                                                                                               |
| `ANDROID_KEY_PASSWORD`          | `deploy.yml`, APK build (release)      | Key password of the release keystore. Required with `ANDROID_KEYSTORE_BASE64`.                                                                                                                                                 |
| `ANDROID_DEBUG_KEYSTORE_BASE64` | `deploy.yml`, APK build (fallback)     | Base64 of one fixed debug keystore, so every APK has the SHA-1 registered in Google Cloud. See [Google sign-in setup](#google-sign-in-setup). Unset: the APK still builds, but Google sign-in fails on it.                     |
| `MAWID_KEYSTORE_PASSWORD`       | `deploy.yml`, APK build (optional)     | Store password of the pinned debug keystore. Unset: `android`. Ignored when `ANDROID_KEYSTORE_BASE64` is set.                                                                                                                  |
| `MAWID_KEY_ALIAS`               | `deploy.yml`, APK build (optional)     | Key alias. Unset: `androiddebugkey`.                                                                                                                                                                                           |
| `MAWID_KEY_PASSWORD`            | `deploy.yml`, APK build (optional)     | Key password. Unset: `android`.                                                                                                                                                                                                |

The `apk` job uses the workflow's own `GITHUB_TOKEN`. CI on pull requests uses none of these.

## Google sign-in setup

"Continue with Google" (MAW-10, [ADR 0004](adr/0004-google-sign-in-and-account-linking.md)) needs
two OAuth clients in Google Cloud Console (project "Mawid"). Until they exist every app hides or
disables Google sign-in on its own, so nothing breaks.

1. **OAuth consent screen**: External, app name Mawid, scopes `openid email profile`; add test users
   while the app is in testing mode.
2. **Web client** (type _Web application_). Authorized JavaScript origins (no paths, no trailing
   slash; no redirect URIs are needed, both apps use the popup/FedCM flow):
   - `https://mawid-web-seven.vercel.app` (dashboard)
   - `https://mawid-mobile.vercel.app` (Flutter web)
   - `http://localhost:3000` (dashboard, `pnpm dev`)
   - `http://localhost:5000` (Flutter web, `pnpm mobile:run:web`)
   - `http://localhost` (Google requires the bare origin next to localhost ports for FedCM/One Tap)
3. **Android client** (type _Android_): package `com.mawid.app` and the SHA-1 of the signing key.
   Until MAW-26 the release APK is signed with a **debug keystore**, and a fresh CI runner creates a
   new one on every build, so its SHA-1 would never match. Pin one keystore instead (see
   [Android signing](#android-signing) for how the build picks it up):
   - Use your local `~/.android/debug.keystore` (created by any local `flutter build apk`), or create
     one: `keytool -genkeypair -v -keystore debug.keystore -alias androiddebugkey -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"`.
   - Read its SHA-1: `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android` and register it on the Android client.
   - Store it as the GitHub secret `ANDROID_DEBUG_KEYSTORE_BASE64`
     (`base64 -w0 ~/.android/debug.keystore`, or in PowerShell
     `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.android\debug.keystore"))`). The
     `apk` job restores it and prints its SHA-1 in the log, so you can check the two match.
   - Never commit a keystore (`*.jks`/`*.keystore` are git-ignored). The release keystore
     ([Release signing](#release-signing-maw-26)) needs its own Android client.
4. Set the ids: `GOOGLE_CLIENT_IDS` = `<web id>,<android id>` in `mawid-api`;
   `NEXT_PUBLIC_GOOGLE_CLIENT_ID` = `<web id>` in `mawid-web`; GitHub secret
   `GOOGLE_WEB_CLIENT_ID` = `<web id>`. Then re-run the deploy (the web ids are baked in at build).

The Android app sends the **web** client id as `serverClientId`, so its ID tokens carry the web id as
audience; the Android client id is what lets Google accept the app (package + SHA-1).

### Android signing

`apps/mobile/android/app/build.gradle.kts` signs the **release** build with an explicit keystore
when these environment variables are set, and with the normal local debug key otherwise (local
builds and CI's `mobile` job need no secrets):

| Variable                  | Default           | Meaning                                                      |
| ------------------------- | ----------------- | ------------------------------------------------------------ |
| `MAWID_KEYSTORE_PATH`     | _(unset)_         | Keystore file. Unset: debug signing. Set but missing: fails. |
| `MAWID_KEYSTORE_PASSWORD` | `android`         | Store password.                                              |
| `MAWID_KEY_ALIAS`         | `androiddebugkey` | Key alias.                                                   |
| `MAWID_KEY_PASSWORD`      | `android`         | Key password.                                                |

The `apk` job decodes `ANDROID_DEBUG_KEYSTORE_BASE64` to `$RUNNER_TEMP/mawid-signing.keystore`,
exports `MAWID_KEYSTORE_PATH`, builds, and then fails unless the APK's signing-certificate SHA-1
equals that keystore's. Relying on Gradle's implicit debug key was the MAW-34 bug: Gradle signed
with a different debug key than the one restored to `~/.android/debug.keystore`.

### Release signing (MAW-26)

The `apk` job picks the keystore like this:

1. `ANDROID_KEYSTORE_BASE64` is set → the **release** keystore, with `ANDROID_KEY_ALIAS`,
   `ANDROID_STORE_PASSWORD` and `ANDROID_KEY_PASSWORD` (all three are required; the job fails with a
   clear error if one is missing). The `MAWID_*` secrets are ignored.
2. Otherwise → exactly the previous behaviour: the pinned debug keystore from
   `ANDROID_DEBUG_KEYSTORE_BASE64` (+ the optional `MAWID_*` secrets), so the APK keeps the SHA-1
   already registered on the Google Android OAuth client.

Until you add the release secrets nothing changes. To switch (in this order, otherwise **Google
sign-in on the phone breaks** because the new APK's SHA-1 is not registered yet):

1. Create the keystore on your own machine (keep the file and passwords out of the repo; `*.jks` and
   `*.keystore` are git-ignored):

   ```sh
   keytool -genkeypair -v -keystore mawid-release.jks -alias mawid-release \
     -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Mawid,O=Mawid,C=EG"
   ```

   `keytool` asks for the store password and the key password. Back the file up somewhere safe:
   losing it means users can never update the app in place.

2. Read its SHA-1: `keytool -list -v -keystore mawid-release.jks -alias mawid-release`.
3. **First**, register that SHA-1 on Google Cloud → APIs & Services → Credentials. An Android OAuth client
   holds a single SHA-1, so create a second _Android_ client (package `com.mawid.app`, the release
   SHA-1) next to the existing debug one and keep both. If `GOOGLE_CLIENT_IDS` in `mawid-api` lists the
   Android client id, add the new id there too. Wait a few minutes.
4. **Then** add the GitHub repository secrets (Settings → Secrets and variables → Actions):
   `ANDROID_KEYSTORE_BASE64` (`base64 -w0 mawid-release.jks`, or in PowerShell
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("mawid-release.jks"))`), `ANDROID_KEY_ALIAS`
   (`mawid-release`), `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_PASSWORD`.
5. Re-run the **Deploy** workflow on `main`. The `apk` job logs "Signing with the RELEASE keystore" and
   the certificate SHA-1, and fails if the APK is not signed with that keystore. Phones with the old
   (debug-signed) app must uninstall it once: Android refuses an update signed with a different key.

To check a local build: `MAWID_KEYSTORE_PATH=/path/to/test.keystore pnpm mobile:build:apk:release`,
then `apksigner verify --print-certs apps/mobile/build/app/outputs/flutter-apk/app-release.apk`
must show the same SHA-1 as `keytool -list -v -keystore /path/to/test.keystore`.

### When Google sign-in fails on the phone

The app never fails silently (MAW-34): only closing Google's picker yourself is quiet. Any other
failure shows a red banner with a friendly message and a **Details** line (selectable, so it can be
copied). The `apk` job also prints the SHA-1 of the certificate the APK is _actually_ signed with
and fails if it differs from the restored keystore.

| Details line starts with                                                                                                   | Meaning                                                                                                                                                                                             | What to check                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `googleMisconfigured · google.canceled: [16] Account reauth failed.` (or another `[16] …` that is not "Cancelled by user") | Google refused **this app** after the account was picked. This was the silent failure.                                                                                                              | In the **same** Google Cloud project: an _Android_ client with package `com.mawid.app` and the SHA-1 the `apk` job prints; the _Web_ client whose id is in `GOOGLE_WEB_CLIENT_ID` (not the Android id); the consent screen lists the account as a test user. A new or edited client can take minutes (sometimes hours) to apply. |
| `googleMisconfigured · google.providerConfigurationError` / `clientConfigurationError`                                     | Credential Manager or Play Services can't serve Google sign-in, or the `serverClientId` is missing/invalid ("Developer console is not set up correctly" is the same SHA-1/client problem as above). | Update Google Play services on the phone; the same Cloud checks as above.                                                                                                                                                                                                                                                        |
| `googleInterrupted · …`                                                                                                    | The flow was cut off (app sent to the background, process killed).                                                                                                                                  | Try again.                                                                                                                                                                                                                                                                                                                       |
| `googleUnavailable · google.unknownError: No credential available …`                                                       | The phone has no Google account to offer.                                                                                                                                                           | Add a Google account in Android settings.                                                                                                                                                                                                                                                                                        |
| `googleUnavailable · …` (anything else)                                                                                    | Google returned something unexpected (or no ID token).                                                                                                                                              | Send the full line.                                                                                                                                                                                                                                                                                                              |
| `HTTP 401 · GOOGLE_TOKEN_INVALID · …`                                                                                      | The token reached the API, which rejected it. The API logs `Google ID token rejected` with the reason (`wrong audience` = the token's `aud` is not in `GOOGLE_CLIENT_IDS`).                         | `GOOGLE_CLIENT_IDS` in `mawid-api` contains the **web** client id the APK was built with; redeploy after changing it.                                                                                                                                                                                                            |
| `HTTP 403 · GOOGLE_EMAIL_UNVERIFIED`                                                                                       | Google hasn't verified the account's email.                                                                                                                                                         | Verify the email with Google.                                                                                                                                                                                                                                                                                                    |
| `HTTP 409 · CONFLICT`                                                                                                      | The email belongs to a Mawid account linked to a different Google account.                                                                                                                          | Sign in with email and password.                                                                                                                                                                                                                                                                                                 |
| `HTTP 503 · GOOGLE_SIGN_IN_DISABLED` / `SERVICE_BUSY`                                                                      | `GOOGLE_CLIENT_IDS` is unset in `mawid-api` / the database was saturated.                                                                                                                           | Set the variable and redeploy / retry.                                                                                                                                                                                                                                                                                           |
| `network · …`                                                                                                              | The phone couldn't reach the API.                                                                                                                                                                   | Connection; `API_URL` the APK was built with (shown in the release notes).                                                                                                                                                                                                                                                       |

Each API line ends with `request <id>`: search the Vercel logs of `mawid-api` for it.

## Serverless constraints (API on Vercel)

The Nest app runs as a single Vercel Function (zero-config NestJS preset; `app.listen()` is intercepted
by the runtime). `apps/api/vercel.json` runs the API's Turborepo build (`@mawid/shared`, then
`nest build`, then `scripts/bundle-function.mjs`) and sets `"outputDirectory": "dist/function"`, so the
preset takes the bundled `dist/function/main.cjs` as the entrypoint instead of compiling `src/main.ts`
itself. Vercel traces the few packages left outside the bundle (Prisma, `pg`, `argon2`, `pino`,
`pino-http`, `swagger-ui-dist`). Locally (`pnpm dev`, `pnpm start`) the unbundled `nest build` output
runs. Why: [ADR 0002](adr/0002-bundle-api-function-for-vercel.md).

- **No `require(esm)` inside the function.** NestJS 12 is ESM-only and the API compiles to CommonJS.
  Vercel's launcher breaks `require()` of ES modules (`500 FUNCTION_INVOCATION_FAILED`), so the bundle
  inlines NestJS and the CommonJS packages that require it (`nestjs-pino`). CI's `build` job runs
  `pnpm --filter @mawid/api smoke:function`, which boots the bundle with `--no-experimental-require-module`
  and fails if it still needs `require(esm)`. A new ESM-only dependency must be inlined (the default),
  not added to `EXTERNAL`.
- **Request body limit: 4.5 MB** per request (Vercel platform limit).
- **No in-memory state across requests.** Instances can disappear at any time and run in parallel:
  rate limits, sessions and caches live in Postgres or cookies.
- **Database connections:** the Neon **pooled** URL (`DATABASE_URL`); migrations need the direct URL.
- **Cron:** Hobby allows one run per day. `vercel.json` schedules `GET /internal/cron/daily` at 03:00 UTC;
  Vercel only runs crons on production deployments. The route is a stub for now (reports `tasks: []`);
  expiring stale pending agent actions and completing past bookings join it with those features.
- **Cold starts:** the first request after idle boots Nest (~1–2 s).
- **Streaming (agent chat, MAW-20):** `POST /agent/messages` answers Server-Sent Events. Node.js Vercel
  Functions stream `res.write()` chunks as they are written (no special runtime or config needed); the
  route sets `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no` so nothing buffers or
  compresses it, and writes a `: ping` comment every 15 s. A turn is capped at 25 s by the API itself, well
  inside the default function duration (300 s on Hobby with Fluid compute), so `maxDuration` is not set.
  A client that disconnects aborts the model call.

### Checking the real model (`pnpm agent:smoke`)

Tests never call Gemini. After setting `GEMINI_API_KEY` (Vercel `mawid-api`, or `.env` with
`AI_PROVIDER=gemini` locally), run the three demo prompts against a running API:

```sh
SMOKE_API_URL=https://<mawid-api host> SMOKE_PASSWORD=<demo password> pnpm agent:smoke
```

It signs in as the seeded patient (`SMOKE_EMAIL`, default `rana.samy@mawid.example`), sends a booking
request in English, the same in Arabic, then picks the first offered time, and a cancel request — printing
every event. Expect `tool` events for `search_doctors`/`get_availability`, an `options` event, an `action`
card for the pick and the cancel, answers in the language asked, and **no booking** until Confirm is
tapped in the app. Not run in CI.

## Sessions across Vercel projects

Dashboard and API are different **sites** (`vercel.app` is on the Public Suffix List), so cookies the API
set on its own host would be third-party for the dashboard. The dashboard therefore proxies
**`/api/*` → API** (`rewrites` in `apps/web/next.config.ts`): the browser only talks to the web origin and
the session cookies (MAW-7) are first-party there. The Flutter web app calls the API directly with a
Bearer token, which is why its origin is in `CORS_ORIGINS`.

## Rollback

- **Code:** `vercel rollback` points the production domain back at the previous production deployment
  in seconds, without a rebuild:

  ```sh
  vercel rollback --token "$VERCEL_TOKEN" --scope <team-or-user>        # in a folder linked to mawid-api
  vercel rollback <deployment-url> --token "$VERCEL_TOKEN"               # to a specific deployment
  ```

  The same is in the dashboard: project → Deployments → last good production deployment → **Instant
  Rollback**. Do it per project (`mawid-api`, `mawid-web`, `mawid-mobile`). Then revert the bad commit on
  `main` through a PR so the next deploy does not bring it back. After a rollback Vercel stops assigning
  the production domain to new deployments until you `vercel promote <url>` (or **Undo Rollback**); until
  then `deploy.yml` still deploys, but its health check times out.

- **APK:** the `latest` release always holds the newest build. To hand out an older one, re-run the
  Deploy workflow for that commit or download the `mawid-debug-apk` artifact of its CI run.
- **Database:** migrations are **not** rolled back automatically. Write them expand → migrate → contract
  (add new columns/tables first, remove old ones in a later release) so the previous API version keeps
  working against the new schema and a rollback is always safe. If a migration itself is wrong, fix
  forward with a new migration; for data loss, use Neon's point-in-time restore (branch from a timestamp,
  verify, then swap the connection strings).

## Secret rotation

Env var changes apply only to new deployments: after each change run _Actions → Deploy → Run workflow_
on `main`.

1. **Neon password:** Neon → Roles → reset password. Update `DATABASE_URL` (pooled) in Vercel `mawid-api`
   and `DIRECT_URL` in GitHub, then redeploy.
2. **Vercel token:** create a new token, update `VERCEL_TOKEN` in GitHub, run the Deploy workflow once to
   prove it works, then delete the old token.
3. **`CRON_SECRET`:** generate a new value, replace it in Vercel `mawid-api`, redeploy. Vercel Cron picks
   up the new value automatically; nothing else stores it.
4. **`JWT_ACCESS_SECRET`:** copy the current value to `JWT_ACCESS_SECRET_PREVIOUS`, set a new
   `JWT_ACCESS_SECRET`, redeploy. Access tokens signed with the old key keep working for their last
   ≤ 15 minutes; after that, delete `JWT_ACCESS_SECRET_PREVIOUS` and redeploy. If the old key leaked,
   skip the grace period (everyone refreshes once; refresh tokens are not JWTs and stay valid).

If a secret leaked into Git history: rotate it first, then clean history; gitleaks in CI blocks new leaks.

## Verifying a release

```sh
curl -s https://mawid-api-omega.vercel.app/health          # {"status":"ok","version":"<merge commit sha>",...}
curl -s https://mawid-api-omega.vercel.app/health/ready    # {"status":"ok","database":"ok"} (503 if Neon is unreachable)
curl -s -o /dev/null -w '%{http_code}\n' https://mawid-api-omega.vercel.app/internal/cron/daily   # 401
gh run list --workflow=deploy.yml --limit 5                # success after green CI, skipped after red CI
gh release view latest                                     # mawid.apk, notes name the deployed commit
```

The cron with the real secret: Vercel → `mawid-api` → Settings → Cron Jobs → **Run** next to
`/internal/cron/daily`, then Logs → the request answered 200 with `"status":"ok"`. A 401 there means
`CRON_SECRET` is missing in the Production environment (or was added after the last deploy).

## Demo mode

Lets a recruiter try Mawid as a patient, a doctor or the clinic admin in one tap (MAW-25).

- **Switch:** set `DEMO_MODE=true` in Vercel `mawid-api` (Production) and redeploy. Unset, or any value other than
  `true`/`false`, keeps it off: `GET/POST /auth/demo` answer 404 and the sign-in screens show no demo buttons.
  Only turn it on for a deployment whose database holds fake data only.
- **Accounts:** the three logins flagged `User.isDemo` by the seed (`pnpm db:seed`; the migration also flags the
  seeded ones). Demo users cannot change name or phone (`403 DEMO_RESTRICTED`) and may send 30 assistant messages
  per rolling 24 hours (`429 DEMO_QUOTA_EXCEEDED`). They are staff of / patients at the demo clinic only.
- **Nightly reset:** `.github/workflows/reset-demo.yml` (01:30 UTC, or _Run workflow_) runs `pnpm db:reset-demo`
  against `DIRECT_URL`: it deletes the demo clinic's bookings, time off, assistant conversations and the demo users'
  notifications and sessions, restores the demo profiles and re-creates the week around today. It needs the
  `DIRECT_URL` secret (already set for deploys) and no `CRON_SECRET`.
