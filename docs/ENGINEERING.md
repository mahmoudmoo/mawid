# Mawid — Engineering Standards

These rules apply to **every** Linear issue and every pull request. An issue is not done until everything here that applies to it is true. If an issue's own "Definition of Done" is stricter, the issue wins.

---

## 1. Product in one paragraph

Mawid is a clinic booking platform. Patients book visits in a **Flutter app**, either by picking a doctor, day and time, or by **chatting with an AI assistant** that uses real tools (search doctors, check availability, book, cancel, reschedule). The assistant **never** books or cancels on its own: every change becomes a _pending action_ that the patient confirms with a tap. The **same Flutter app** shows a doctor's view (today's patients, attended / no-show, time off) when the signed-in account is a doctor. Clinic admins manage doctors, working hours, the calendar and the assistant's conversations in a **Next.js dashboard**. Everything is bilingual: **Arabic (RTL) and English**.

- **Approved prototype (source of truth for UI):** https://claude.ai/artifact/C9MKqyJAozmaDxK6gaGoaS — two artboards: the mobile app (patient + doctor) and the clinic dashboard. Use the language toggle to see both directions.
- **Screens:** embedded in each Linear issue and saved under `docs/design/` (`m-*` = mobile, `d-*` = dashboard, `-ar`/`-en`). The prototype's own source is in `docs/design/prototype/*.dc.html` for exact copy, colors and spacing.
- **Sister project:** DocuBot (`mahmoudmoo/docubot`, local `C:\Users\mahmo\Projects\docubot`). Mawid **reuses its foundations** (monorepo config, CI, auth, config/validation/logging, i18n, Playwright harness, Vercel bundling). Copy and adapt — don't reinvent — and keep the same quality bar.

---

## 2. Tech stack (fixed — do not swap without an ADR)

| Area                    | Choice                                                                                                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo                | pnpm 9 workspaces + Turborepo, Node.js 22 LTS, TypeScript `strict: true` everywhere                                                                                                                                                      |
| API                     | NestJS 12 (`apps/api`), Prisma 7 ORM, PostgreSQL 16 (+ `btree_gist` extension)                                                                                                                                                           |
| Validation              | Zod schemas in `packages/shared`, used by the API (Zod pipe) and the web app (react-hook-form). The Flutter app mirrors the request/response shapes in typed Dart models (`freezed` + `json_serializable`)                               |
| AI                      | Google Gemini with **function calling** behind an `LlmProvider` interface; deterministic `FakeAiProvider` (scripted tool calls) for tests                                                                                                |
| Web dashboard + landing | Next.js 16 App Router (`apps/web`), Tailwind CSS v4, shadcn/ui, next-intl (ar/en + RTL), TanStack Query                                                                                                                                  |
| Mobile                  | Flutter 3.29+ / Dart 3.7 (`apps/mobile`): Riverpod, go_router, dio, `flutter_localizations` + ARB (ar/en), `flutter_secure_storage`, `google_sign_in`, `flutter_local_notifications`. Targets: **Android** (APK) and **web** (live demo) |
| Unit tests              | Jest (API), Vitest + RTL + MSW (web), `flutter_test` + `mocktail` (mobile)                                                                                                                                                               |
| Integration tests       | Jest + Supertest + Testcontainers (`postgres:16`)                                                                                                                                                                                        |
| E2E tests               | Playwright (`apps/e2e`, web dashboard) and Flutter `integration_test` run on Chrome (mobile app against a real API + Postgres, AI = fake)                                                                                                |
| CI/CD                   | GitHub Actions; API + web + Flutter web → Vercel; DB → Neon; APK → GitHub Releases                                                                                                                                                       |

## 3. Repository layout

```
apps/
  api/        NestJS API          (src/<module>/{*.controller,*.service,*.repository,*.module,dto}.ts)
  web/        Next.js dashboard + landing page
  mobile/     Flutter app (lib/{app,core,features/<feature>/{data,domain,presentation}}, test/, integration_test/)
  e2e/        Playwright tests (dashboard journeys)
packages/
  shared/     Zod schemas, shared types, constants (no runtime deps on Nest/React)
  config/     Shared ESLint, Prettier, tsconfig presets
docs/
  ENGINEERING.md, ARCHITECTURE.md, design/*.png, adr/*.md
```

- **API module pattern:** `controller` (HTTP only) → `service` (business logic) → `repository` (the only layer that touches Prisma) → `dto` (Zod schemas from `packages/shared`).
- **Flutter feature pattern:** `data/` (dio API client + DTOs + repository implementation) → `domain/` (models, repository interfaces) → `presentation/` (screens, widgets, Riverpod notifiers). Widgets never call dio directly.
- `apps/mobile` is **not** a pnpm workspace package; root scripts call Flutter through `pnpm mobile:*` wrappers (`mobile:analyze`, `mobile:test`, `mobile:integration`, `mobile:build:web`).

---

## 4. Git workflow

1. **One Linear issue = one branch = one PR.** Branch name = Linear's suggested branch name.
2. `main` is protected: no direct pushes, PR required, **all CI checks must pass**, branch up to date, squash merge.
3. **Commits:** Conventional Commits, enforced by commitlint + Husky. Scopes: `api`, `web`, `mobile`, `db`, `ai`, `auth`, `booking`, `ci`, `deploy`, `docs`, `repo`.
4. **PR title** = Conventional Commit + Linear ID: `feat(booking): create and cancel bookings [MAW-14]`.
5. Aim for < 600 changed lines (excluding lockfiles, generated Dart files `*.g.dart` / `*.freezed.dart`, and l10n output). Split if bigger.

## 5. Pull request description (`.github/pull_request_template.md`)

```md
## Summary

What this PR does and why, in 2–4 sentences. Closes MAW-XX.

## Changes

- Backend: …
- Web: …
- Mobile: …
- Database / migrations: …
- Infra / CI: …

## Screenshots (required for any UI change)

| Prototype | Implementation (EN) | Implementation (AR / RTL) |
| --------- | ------------------- | ------------------------- |

## How to test

1. `pnpm i && pnpm db:up && pnpm dev` (and `pnpm mobile:run:web` for the app)
2. Steps a reviewer can follow, with expected results.

## Tests added

- Unit: …
- Integration: …
- E2E (Playwright / Flutter integration_test): …
- Coverage: api __% · web __% · mobile __%

## Security considerations

Auth/roles, tenant scoping, input validation, agent safety, secrets, rate limits touched by this PR — or "None".

## Checklist

- [ ] Every item in the issue's Definition of Done is met
- [ ] CI is green (lint, typecheck, unit, integration, e2e, mobile, build, security)
- [ ] No `console.log` / `print`, commented-out code, `any` / `dynamic` without reason, or TODO without a Linear issue
- [ ] Both languages (ar/en) and RTL checked for UI changes
- [ ] Docs / README / .env.example updated if behaviour or config changed
```

## 6. Code comments

- Comment **why**, not what. Every exported service method, guard, notifier and non-obvious function gets a short doc comment (TSDoc / `///`).
- Security- and integrity-relevant decisions (role checks, clinic scoping, token handling, the exclusion constraint, agent confirmation, prompt-injection defenses) **must** have a comment naming the threat or failure they prevent.
- No commented-out code. A TODO must reference a Linear issue: `// TODO(MAW-31): …`.

---

## 7. Testing policy (non-negotiable)

**Every file with logic has a test file next to it** (`foo.service.ts` → `foo.service.spec.ts`; `Button.tsx` → `Button.test.tsx`; `lib/features/booking/data/booking_repository.dart` → `test/features/booking/data/booking_repository_test.dart`).

| What                              | Minimum tests                                                                                                                                                                                                                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Controllers**                   | Unit: right service call with validated input; error → HTTP code mapping. Integration (Supertest): happy path + 400 + 401 + 403 (wrong role) + 404 (other clinic's / other patient's resource) for every endpoint.                                                                                                         |
| **Services**                      | Unit with mocked repositories/providers: every branch, every thrown error.                                                                                                                                                                                                                                                 |
| **Repositories**                  | Integration against real Postgres (Testcontainers): queries, clinic/patient scoping always applied, ordering, constraint violations mapped to domain errors.                                                                                                                                                               |
| **Guards / pipes / interceptors** | Unit: allow + deny (missing/expired token, wrong role, malformed input).                                                                                                                                                                                                                                                   |
| **Availability engine**           | Pure unit tests: working hours, breaks, existing bookings, time off, past times, closed days, `Africa/Cairo` offset, slots crossing midnight, the clinic's DST rules (Egypt observes DST).                                                                                                                                 |
| **Booking integrity**             | Integration: **two parallel creates for the same doctor/time → exactly one 201, one 409**; idempotency key replay returns the same booking; cancel/reschedule state machine.                                                                                                                                               |
| **AI agent**                      | Unit with `FakeAiProvider`: tool selection, argument validation, max-steps cutoff, pending action created but **no booking until confirm**, language of reply, prompt-injection text in user input or doctor bios is treated as data. Never call the real AI API in tests.                                                 |
| **React components**              | Vitest + RTL: renders in **en and ar** (assert `dir="rtl"`), interactions, loading/empty/error states, validation messages. API mocked with MSW.                                                                                                                                                                           |
| **Flutter**                       | Widget tests for every screen in **en and ar** (assert `Directionality` is RTL for ar), interactions, loading/empty/error states, form validation; unit tests for every repository and notifier (dio mocked with `mocktail` / `http_mock_adapter`).                                                                        |
| **E2E**                           | Each user-facing issue adds or extends a journey: dashboard flows in Playwright (`apps/e2e`, both languages, `@axe-core/playwright`), mobile flows in `apps/mobile/integration_test` (run on Chrome with `pnpm mobile:integration` — `flutter drive` + chromedriver — against the real API; see [testing.md](testing.md)). |

- **Coverage gates (CI fails below):** `apps/api` ≥ 85 % lines / 80 % branches; `apps/web` ≥ 80 % lines on `src/**`; `apps/mobile` ≥ 80 % lines on `lib/**` (excluding generated files and `main.dart`).
- Deterministic tests only: no real network, no real AI, no real Google sign-in, no sleeps (fake timers / `fakeAsync` / Playwright auto-waiting), seeded data via factories, fixed clock injected where time matters.
- A bug-fix PR starts with a failing test that reproduces the bug.

## 8. CI pipeline (GitHub Actions — all required for merge)

Runs on every PR and on `main`:

1. `install` — pnpm store cache + Turborepo cache; Flutter SDK cache (`subosito/flutter-action`, pinned version).
2. `lint` — ESLint (+ `eslint-plugin-security`, `jsx-a11y`) + Prettier check + i18n key parity check (web messages and mobile ARB files).
3. `typecheck` — `tsc --noEmit` in every TS workspace.
4. `unit` — Jest + Vitest with coverage thresholds; coverage uploaded as an artifact.
5. `integration` — API integration tests against Testcontainers Postgres.
6. `e2e` — build API + web, migrate + seed a CI Postgres service, Playwright (Chromium, en + ar). HTML report + traces uploaded on failure.
7. `mobile` — `flutter analyze` (very_good_analysis, zero warnings) → `dart format --set-exit-if-changed` → `flutter test --coverage` (gate) → `flutter test integration_test -d web-server` against the API started in the job.
8. `build` — production build of API, web, Flutter web and a release APK (uploaded as an artifact).
9. `security` — `pnpm audit --audit-level=high`, gitleaks, CodeQL (JS/TS).
10. `pr-title` — Conventional Commit + `[MAW-n]` check.

Dependabot: npm, pub and GitHub Actions, weekly; majors grouped and reviewed by hand.

## 9. CD (deploy on merge to `main`)

- Three Vercel projects: `mawid-api` (one serverless function, bundled as in DocuBot ADR 0006, region `fra1` next to Neon), `mawid-web`, `mawid-app` (the Flutter web build, static). Git deploys of `main` are disabled; PRs get Preview URLs.
- **Production** comes only from `.github/workflows/deploy.yml` after CI succeeds on `main`: `prisma migrate deploy` against Neon (direct URL) → deploy API → web → Flutter web → poll `GET /health` until it reports the merge SHA (fail after 10 min).
- **APK:** on every merge to `main`, the release APK is attached to a rolling GitHub Release `latest` (signed with a release keystore from secrets once MAW-26 lands; debug-signed before that).
- **Cron:** Vercel Hobby allows one run per day → a daily housekeeping endpoint (`/internal/cron/daily`, `Authorization: Bearer $CRON_SECRET`) expires stale pending agent actions and marks past bookings `COMPLETED`. Reminders are **on-device** local notifications, so they need no server push.
- **Secrets** live only in GitHub Actions secrets / Vercel env — never in the repo. `.env.example` documents every variable; `docs/deploy.md` lists where each is set.

---

## 10. Security baseline (applies to every issue)

- **Auth:** passwords hashed with **argon2id**. Access token = JWT, 15 min. Refresh token = opaque, 30 days, stored **hashed**, rotated on every use, reuse detection revokes the family, revoked on logout.
  - **Web dashboard:** tokens in `httpOnly`, `Secure`, `SameSite=Lax` cookies + `Origin` check on state-changing routes. No tokens in `localStorage`.
  - **Mobile app:** `Authorization: Bearer` access token; refresh token in `flutter_secure_storage` (Keychain/Keystore; on Flutter web, session storage — documented trade-off in an ADR).
  - **Google sign-in:** the client sends a Google **ID token**; the API verifies signature, `iss`, `aud` (our client IDs only), `exp` and `email_verified` with `google-auth-library`, then creates or links the account by verified email via an `AuthIdentity(provider, subject)` row. The API never trusts an email or name sent by the client.
- **Roles:** `PATIENT`, `DOCTOR`, `CLINIC_ADMIN`, enforced by a `RolesGuard` on every route. New sign-ups (email or Google) are always `PATIENT`; only a `CLINIC_ADMIN` can link an account to a doctor profile. Role and clinic come from the authenticated user — never from the request body.
- **Scoping:** clinic data is scoped by the admin's/doctor's `clinicId`; patient data by the patient's own `userId`. Another clinic's or another patient's resource returns **404**. Covered by integration tests.
- **Booking integrity:** a Postgres **exclusion constraint** (`btree_gist`, `EXCLUDE USING gist (doctor_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('CONFIRMED'))`) makes double-booking impossible even under races; violations map to `409 SLOT_TAKEN`. `POST /bookings` requires an `Idempotency-Key` header.
- **AI agent safety:**
  - Tools are a fixed allow-list, each with a Zod schema; invalid arguments are rejected, not "fixed".
  - Tools run **as the authenticated patient**: they can only see public doctor data and that patient's own bookings.
  - Mutating tools (`book`, `cancel`, `reschedule`) only create a `PendingAgentAction` (expires in 10 min). The change happens only through `POST /agent/actions/:id/confirm`, called by the patient's tap — the model can never confirm.
  - Max 6 tool calls per turn; max 1 000 input chars; output length capped; per-user rate limit (20 messages/min).
  - Doctor bios and other stored text are passed to the model inside delimited blocks and treated as data (prompt-injection defense).
  - Every tool call (name, validated args, result summary, latency) is stored in `AgentToolCall` for the dashboard audit view. No PII beyond what the patient typed.
- **Validation:** every body, query and param validated with Zod; unknown keys stripped. Dates are ISO-8601 with offset; the server converts to UTC.
- **HTTP hardening:** Helmet, strict CORS allow-list (dashboard origin, Flutter web origin), `@nestjs/throttler` (auth: 5/min/IP; agent: 20/min/user; bookings: 30/min/user).
- **Data & logs:** no PII in logs (emails and phones masked); structured logs with request id; errors return a generic message + request id, never stack traces.
- **Secrets:** gitleaks in CI; `.env*`, `key.properties`, `*.jks`, `google-services.json` git-ignored.

## 11. UI rules

- Match the prototype (`docs/design/`): layout, spacing, hierarchy, copy. Deviations need a note + screenshot in the PR.
- **Web:** every string from next-intl (`messages/en.json`, `messages/ar.json`); logical CSS (`ms-*`, `me-*`, `start`, `end`) only; shadcn/ui; Playwright runs axe on every page.
- **Mobile:** every string from ARB files (`lib/l10n/app_en.arb`, `app_ar.arb`); use `EdgeInsetsDirectional`, `AlignmentDirectional`, `PositionedDirectional` — never left/right; directional icons flip in RTL; `Semantics` labels on icon-only buttons; 48 dp touch targets; text scales to 1.3× without overflow.
- Fonts: Inter (Latin) + IBM Plex Sans Arabic (Arabic). Accent teal `#0F766E`; WCAG AA contrast.
- Every data view has loading (skeleton), empty and error (with retry) states.
- Web responsive down to 375 px; mobile tested at 360×800 and 412×915.
- Times are always shown in the clinic's time zone with the localized 12-hour format (`4:00 PM` / `4:00 م`).

## 12. Global Definition of Done (in addition to each issue's own DoD)

- [ ] Acceptance criteria met and demonstrated in the PR.
- [ ] Tests per §7 written and passing; coverage gates pass.
- [ ] CI fully green; PR description complete per §5.
- [ ] UI matches the prototype in **en** and **ar/RTL** (web at desktop + 375 px; mobile at phone size, checked in the Flutter web build in Chrome).
- [ ] Security baseline §10 respected; scoping and roles tested for every new endpoint.
- [ ] No new lint warnings, no `any`/unjustified `dynamic`, no `console.log`/`print`.
- [ ] Docs / `.env.example` / README updated where relevant.
- [ ] Merged to `main` and **deployed**; the feature works on the live URLs.
