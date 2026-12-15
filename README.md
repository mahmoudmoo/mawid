# Mawid · موعد

**Clinic booking with an AI assistant that books, cancels and reschedules by chat, in Arabic and English, and never changes anything until the patient taps Confirm.**

[![CI](https://github.com/mahmoudmoo/mawid/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mahmoudmoo/mawid/actions/workflows/ci.yml)
[![CodeQL](https://github.com/mahmoudmoo/mawid/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/mahmoudmoo/mawid/actions/workflows/codeql.yml)
[![Deploy](https://github.com/mahmoudmoo/mawid/actions/workflows/deploy.yml/badge.svg)](https://github.com/mahmoudmoo/mawid/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22](https://img.shields.io/badge/node-22-339933)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Flutter](https://img.shields.io/badge/Flutter-Android%20%2B%20web-02569b)

Patients book a visit by picking a doctor, day and time, or by chatting with an assistant that searches
doctors, checks real availability and proposes the change. Doctors see their day in the same app. Clinic
admins run doctors, working hours, the calendar and the assistant's conversations from a web dashboard.
Everything is bilingual: Arabic (right to left) and English.

|                       |                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Landing page**      | [English](https://mawid-web-seven.vercel.app/en) · [العربية](https://mawid-web-seven.vercel.app/ar)        |
| **Clinic dashboard**  | [mawid-web-seven.vercel.app](https://mawid-web-seven.vercel.app)                                           |
| **Patient app (web)** | [mawid-mobile.vercel.app](https://mawid-mobile.vercel.app)                                                 |
| **Android app**       | [mawid.apk](https://github.com/mahmoudmoo/mawid/releases/download/latest/mawid.apk) (latest `main`)        |
| **API health**        | [mawid-api-omega.vercel.app/health](https://mawid-api-omega.vercel.app/health) (shows the deployed commit) |

The app and the dashboard have one-tap **demo logins** (patient, doctor, clinic admin) whenever the owner
turns demo mode on ([docs/deploy.md](docs/deploy.md#demo-mode)); the demo data is fake and resets every night.

## See it

Booking by chat in Arabic on the live app: one-tap demo login as a patient, the assistant finds free
dentist slots on Thursday afternoon, the patient picks one, confirms the card, and the visit shows up in
My bookings.

<p align="center">
  <img src="docs/media/booking-by-chat.gif" alt="Patient asks the assistant in Arabic for a dentist on Thursday afternoon, picks a 4:30 PM slot, taps Confirm, and the booking appears in My bookings" width="900">
</p>

Screenshots below are the approved design the app was built from
([prototype](https://claude.ai/artifact/C9MKqyJAozmaDxK6gaGoaS), source in
[docs/design/prototype](docs/design/prototype)).

|                        | English                                                                                    | العربية                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **Patient: assistant** | <img src="docs/design/m-agent-en.png" alt="The assistant proposing a booking" width="220"> | <img src="docs/design/m-agent-ar.png" alt="المساعد يقترح حجزًا" width="220"> |
| **Patient: home**      | <img src="docs/design/m-home-en.png" alt="Patient home" width="220">                       | <img src="docs/design/m-home-ar.png" alt="الرئيسية" width="220">            |
| **Doctor: today**      | <img src="docs/design/m-today-en.png" alt="Doctor's day" width="220">                      | <img src="docs/design/m-today-ar.png" alt="يوم الطبيب" width="220">         |

<p align="center">
  <img src="docs/design/d-overview-en.png" alt="Clinic dashboard overview" width="49%">
  <img src="docs/design/d-calendar-ar.png" alt="لوحة التقويم" width="49%">
</p>

## Features

- **Book in a few taps:** pick a specialty, doctor, day and a free slot; reschedule or cancel (up to 2 hours before).
- **AI assistant (Gemini function calling):** "Book me with a dentist tomorrow evening" in Arabic or English.
  It looks up doctors and slots with real tools and proposes the action; the patient confirms with a tap.
- **Doctors:** today's visits, mark attended / no-show, block time off.
- **Clinic dashboard:** overview stats and charts, calendar, doctor management, working hours,
  the assistant's conversations with every tool call (audit), in-app notifications.
- **Sign-in:** email and password or Google; web uses HttpOnly cookies, mobile uses bearer tokens.
- **Bilingual to the core:** every string in `en` and `ar`, logical CSS and RTL mirroring in both apps.

## Architecture

```mermaid
flowchart LR
    Patient([Patient / Doctor]) --> App[Flutter app<br/>Android + web]
    Admin([Clinic admin]) --> Web[Dashboard<br/>Next.js]
    App -->|"Bearer token"| API
    Web -->|"/api/* proxy, cookies"| API
    subgraph API [NestJS API]
        Auth[auth + roles]
        Avail[availability<br/>computed, not stored]
        Book[bookings<br/>idempotent]
        Agent[agent<br/>tools + pending actions]
    end
    Agent --> Avail
    Agent --> Book
    Book --> Avail
    API --> PG[(PostgreSQL 16<br/>btree_gist)]
    Agent -->|"function calling"| Gemini[[Gemini]]
```

Request flow, data model and sequence diagrams: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Decisions and
what was given up: [docs/adr](docs/adr/README.md).

### How the AI agent stays safe

The model is untrusted: it can ask for things, never do them. Full threat table in [docs/SECURITY.md](docs/SECURITY.md).

1. **Fixed tools, validated:** a small allow-list (search doctors, get availability, list my bookings,
   propose booking / cancel / reschedule). Every call is checked against a Zod schema; bad arguments are rejected, not "fixed".
2. **Runs as the patient:** tools only see public doctor data and that patient's own bookings; ids come from the
   session, never from the model.
3. **Proposals, not actions:** the three write tools only create a `PendingAgentAction` (expires in 10 minutes).
   The booking happens only through `POST /agent/actions/:id/confirm`, which the app calls when the patient taps
   **Confirm**. The model has no way to call it ([ADR 0007](docs/adr/0007-agent-pending-actions-human-confirmation.md)).
4. **Bounded:** at most 6 tool calls per turn, 1,000 input characters, capped output, 20 messages per minute per user.
5. **Data is data:** stored text such as doctor bios reaches the model in delimited blocks and is declared inert.
6. **Audited:** every tool call (name, validated args, result summary, latency) is stored and shown to the clinic admin.

### How double booking is prevented

Three layers, each covering what the others cannot ([ADR 0006](docs/adr/0006-double-booking-exclusion-constraint.md)):

1. **Constraint:** a Postgres exclusion constraint `EXCLUDE USING gist (doctor_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'CONFIRMED')`
   makes two overlapping visits impossible at any isolation level; the loser gets `409 SLOT_TAKEN`.
2. **Idempotency:** `POST /bookings` requires an `Idempotency-Key`, so a retry after a lost response returns the
   same booking instead of a second one.
3. **Fresh re-check:** availability is recomputed from the database (never the cache) right before the insert, so
   a stale screen gets a clean `409` / `422`.

A concurrency integration test fires parallel requests at one slot and asserts exactly one booking wins
(`apps/api/test/bookings`).

## Tech stack

| Area      | Choice                                                                          |
| --------- | ------------------------------------------------------------------------------- |
| Monorepo  | pnpm 9 workspaces + Turborepo, Node.js 22, TypeScript `strict`                  |
| API       | NestJS 12, Prisma 7, PostgreSQL 16 (+ `btree_gist`), Zod, pino                  |
| Dashboard | Next.js 16 App Router, Tailwind CSS v4, next-intl (ar/en + RTL), TanStack Query |
| Mobile    | Flutter 3.29+ (Riverpod, go_router, dio) — Android + web                        |
| AI        | Google Gemini function calling behind an `LlmProvider` (fake provider in tests) |
| Tests     | Jest, Vitest + Testing Library, Testcontainers, Playwright, flutter_test        |
| CI/CD     | GitHub Actions → Vercel (API, web, Flutter web) + Neon                          |

## Quick start

Requirements: Node 22, pnpm 9, Docker (for Postgres). Flutter 3.29.3 only for the mobile app.

```sh
pnpm i            # installs, generates the Prisma client and sets up the Git hooks
pnpm db:up        # Postgres 16 on localhost:5432 (docker compose)
pnpm db:migrate   # apply the migrations
pnpm db:seed      # Smile Care demo data (idempotent; logins use SEED_DEMO_PASSWORD)
pnpm dev          # API on http://localhost:4000, dashboard on http://localhost:3000
pnpm mobile:run:web   # the Flutter app on http://localhost:5000 (optional)
```

- `http://localhost:4000/health` → `{ "status": "ok", ... }`; `/health/ready` checks the database.
- `http://localhost:3000/ar` and `/en` → landing page and dashboard (Arabic is RTL).
- `http://localhost:4000/docs` → Swagger UI (outside production).
- The default `AI_PROVIDER=fake` in `.env.example` needs no key; set `AI_PROVIDER=gemini` and your own
  `GEMINI_API_KEY` in `.env` to talk to the real model (`pnpm agent:smoke` checks it).

## Environment variables

Defaults and every optional variable are documented in [.env.example](.env.example); production values
and the Vercel / GitHub secrets are listed in [docs/deploy.md](docs/deploy.md#environment-variables).

| Variable                        | Where | Purpose                                                                 |
| ------------------------------- | ----- | ----------------------------------------------------------------------- |
| `DATABASE_URL`, `DIRECT_URL`    | API   | Postgres (pooled) and the direct URL used only for migrations           |
| `JWT_ACCESS_SECRET`             | API   | Signs 15-minute access tokens; the placeholder is refused in production |
| `CORS_ORIGINS`                  | API   | Allow-list of dashboard / Flutter web origins                           |
| `AI_PROVIDER`, `GEMINI_API_KEY` | API   | `gemini` or `fake` (refused in production); the model key (secret)      |
| `GOOGLE_CLIENT_IDS`             | API   | Audiences accepted for Google sign-in (public ids, not secrets)         |
| `DEMO_MODE`                     | API   | `true` enables one-tap demo logins; off by default                      |
| `CRON_SECRET`                   | API   | Bearer secret for the daily cron route; unset closes it                 |
| `SEED_DEMO_PASSWORD`            | seed  | Password of the seeded demo logins (never defaulted in code)            |
| `NEXT_PUBLIC_API_URL`           | web   | Where the dashboard's `/api/*` proxy points (build time)                |
| `API_URL`, `DASHBOARD_URL`      | app   | Passed to Flutter builds as `--dart-define`                             |

## Testing

| Command                   | Layer       | What it covers                                                                                                                   |
| ------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`               | Unit        | Controllers, services, repositories, guards, pipes, hooks, components; coverage gates (API ≥ 85 % lines, web ≥ 80 %)             |
| `pnpm test:integration`   | Integration | The real Nest app over HTTP on a Testcontainers Postgres: scoping, 401/400/404 paths, booking races, the agent with a fake model |
| `pnpm test:e2e`           | End to end  | Playwright on production builds and a real Postgres, in `en` and `ar`, with axe accessibility checks                             |
| `pnpm mobile:test`        | Flutter     | Widget and unit tests in `en` and `ar`, gated at 80 % of `lib/`                                                                  |
| `pnpm mobile:integration` | Flutter     | `integration_test` journeys on Chrome against the real API                                                                       |
| `pnpm lint` / `typecheck` | Static      | ESLint (zero warnings), Prettier, i18n key parity (web + ARB), no-real-AI guard, `tsc --noEmit`                                  |

No test ever calls the real Gemini API: `scripts/check-no-real-ai.mjs` fails lint if one tries. See
[docs/testing.md](docs/testing.md).

## CI/CD

Every pull request must pass the required checks (`setup`, `lint`, `typecheck`, `unit`, `integration`, `e2e`,
`mobile`, `build`, `security`) plus CodeQL and the PR-title check. `security` runs `pnpm audit` and a gitleaks
scan. Markdown links are checked by lychee ([`docs.yml`](.github/workflows/docs.yml)) and an OWASP ZAP
baseline scan of the deployed sites runs weekly ([`zap.yml`](.github/workflows/zap.yml), report only). When CI is green
on `main`, the deploy workflow migrates Neon, releases the API, dashboard and Flutter web to Vercel, smoke-tests
them and publishes the APK. Details: [docs/ci.md](docs/ci.md), [docs/deploy.md](docs/deploy.md).

## Project structure

```
apps/
  api/      NestJS API: controller → service → repository → dto, per feature module
  web/      Next.js clinic dashboard and bilingual landing page
  mobile/   Flutter app for patients and doctors (Android + web; not a pnpm workspace)
  e2e/      Playwright end-to-end tests
packages/
  shared/   Zod schemas and types shared by the API and the dashboard
  config/   ESLint, Prettier and tsconfig presets
docs/
  ARCHITECTURE.md  Data model, booking and agent flows
  adr/             Architecture decision records
  SECURITY.md      Threat model, review results, how to report a vulnerability
  ENGINEERING.md   Standards: workflow, testing policy, Definition of Done
  ci.md, deploy.md, testing.md, launch-post.md, design/
```

<details>
<summary>Scripts and the mobile app</summary>

| Command                 | What it does                                                             |
| ----------------------- | ------------------------------------------------------------------------ |
| `pnpm lint`             | ESLint, Prettier check, i18n key parity, no-real-AI guard                |
| `pnpm typecheck`        | `tsc --noEmit` in every workspace                                        |
| `pnpm test`             | Unit tests with coverage gates                                           |
| `pnpm test:integration` | API integration tests against a throwaway Postgres (Testcontainers)      |
| `pnpm build`            | Production builds                                                        |
| `pnpm db:reset-demo`    | Restores the demo clinic's week (run nightly by CI when demo mode is on) |

`apps/mobile` is not a pnpm workspace: run it through the root `pnpm mobile:*` scripts, which work in
PowerShell and bash. Requirements: Flutter **3.29.3** (Dart 3.7); the Android SDK for APK builds.

| Command                         | What it does                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm mobile:run:web`           | Debug web server on port 5000 (`MOBILE_WEB_PORT` to change; add it to CORS)          |
| `pnpm mobile:gen`               | Regenerates l10n, freezed / json_serializable / Riverpod code, then formats it       |
| `pnpm mobile:analyze`           | `flutter analyze` (very_good_analysis) — must report zero issues                     |
| `pnpm mobile:format`            | `dart format --set-exit-if-changed .`                                                |
| `pnpm mobile:test`              | Widget + unit tests with coverage, gated at 80 % of `lib/` (generated code excluded) |
| `pnpm mobile:l10n:check`        | ARB key + placeholder parity between `app_en.arb` and `app_ar.arb`                   |
| `pnpm mobile:build:web`         | Release web build in `apps/mobile/build/web`                                         |
| `pnpm mobile:build:apk`         | Debug-signed APK in `apps/mobile/build/app/outputs/flutter-apk/`                     |
| `pnpm mobile:build:apk:release` | Release APK, as published to the `latest` release ([docs/deploy.md](docs/deploy.md)) |

- **API URL:** set `API_URL` before any run/build command (passed as `--dart-define`), e.g.
  `API_URL=http://10.0.2.2:4000 pnpm mobile:build:apk` for the Android emulator. Default `http://localhost:4000`.
- **Copy:** every string lives in `apps/mobile/lib/l10n/app_{en,ar}.arb`; run `pnpm mobile:gen` after editing.
- **Sign-in:** the app uses bearer mode (`X-Client: mobile`); patients land on Home · Assistant · Bookings, doctors
  on Today · Time off, clinic admins are pointed to the web dashboard (`DASHBOARD_URL`). Only the refresh token is
  stored, in the platform keystore.

</details>

## Roadmap

- Payments at booking (deposit or full fee)
- Push notifications and reminders (today: in-app notifications only)
- Multi-branch clinics and per-branch calendars
- Video visits
- A nonce-based Content-Security-Policy for the dashboard ([docs/SECURITY.md](docs/SECURITY.md#follow-ups))

## Contributing

One Linear issue = one branch = one PR. Commits follow Conventional Commits (enforced by a `commit-msg` hook)
and every PR uses the [template](.github/pull_request_template.md). See [docs/ENGINEERING.md](docs/ENGINEERING.md).
To report a vulnerability, follow [docs/SECURITY.md](docs/SECURITY.md).

## License

[MIT](LICENSE)

## Author

Built by [Mahmoud (mahmoudmoo)](https://github.com/mahmoudmoo) as an end-to-end portfolio project: product
design, API, dashboard, Flutter app, AI agent, CI/CD and deployment. Sister project:
[DocuBot](https://github.com/mahmoudmoo/docubot), whose foundations Mawid reuses
([ADR 0001](docs/adr/0001-monorepo-and-stack.md)). Feedback is welcome as
[GitHub issues](https://github.com/mahmoudmoo/mawid/issues).

LinkedIn: [Mahmoud Ashraf](https://www.linkedin.com/in/mahmoud-ashraf-dev/)
