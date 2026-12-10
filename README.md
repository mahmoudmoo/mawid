# Mawid · موعد

[![CI](https://github.com/mahmoudmoo/mawid/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mahmoudmoo/mawid/actions/workflows/ci.yml)
[![CodeQL](https://github.com/mahmoudmoo/mawid/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/mahmoudmoo/mawid/actions/workflows/codeql.yml)
[![Deploy](https://github.com/mahmoudmoo/mawid/actions/workflows/deploy.yml/badge.svg)](https://github.com/mahmoudmoo/mawid/actions/workflows/deploy.yml)

**Clinic booking with an AI assistant.** Patients book a visit by picking a doctor, day and time, or by
chatting with an assistant (Arabic or English) that searches doctors, checks availability and books,
cancels or reschedules — but never changes anything until the patient taps **Confirm**. Doctors see
their day in the same app; clinic admins run doctors, hours, the calendar and the assistant's
conversations from a web dashboard.

## Live

Every merge to `main` deploys all of these once CI is green ([docs/deploy.md](docs/deploy.md)).

| What                         | URL                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Clinic dashboard             | https://mawid-web-seven.vercel.app ([العربية](https://mawid-web-seven.vercel.app/ar) · [English](https://mawid-web-seven.vercel.app/en)) |
| Patient & doctor app (web)   | https://mawid-mobile.vercel.app                                                                                                          |
| Android APK (latest `main`)  | https://github.com/mahmoudmoo/mawid/releases/download/latest/mawid.apk                                                                   |
| API health (deployed commit) | https://mawid-api-omega.vercel.app/health                                                                                                |

- **Approved prototype:** https://claude.ai/artifact/C9MKqyJAozmaDxK6gaGoaS (mobile app + clinic dashboard)
- **Engineering standards:** [docs/ENGINEERING.md](docs/ENGINEERING.md)
- **CI and branch protection:** [docs/ci.md](docs/ci.md) · **Deployment:** [docs/deploy.md](docs/deploy.md)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · **Decisions:** [docs/adr](docs/adr/README.md)
- **Sister project:** [DocuBot](https://github.com/mahmoudmoo/docubot) — Mawid reuses its foundations
  ([ADR 0001](docs/adr/0001-monorepo-and-stack.md)).

## Stack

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

Requirements: Node 22, pnpm 9, Docker (for Postgres).

```sh
pnpm i            # installs, generates the Prisma client and sets up the Git hooks
pnpm db:up        # Postgres 16 on localhost:5432 (docker compose)
pnpm db:migrate   # apply the migrations
pnpm db:seed      # Smile Care demo data (idempotent; logins use SEED_DEMO_PASSWORD)
pnpm dev          # API on http://localhost:4000, dashboard on http://localhost:3000
```

- `http://localhost:4000/health` → `{ "status": "ok", ... }`; `/health/ready` checks the database.
- `http://localhost:3000/ar` and `/en` → the dashboard shell (Arabic is RTL).
- `http://localhost:4000/docs` → Swagger UI (outside production).

The API reads `.env`, falling back to the documented defaults in [.env.example](.env.example).

## Scripts

| Command                 | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `pnpm lint`             | ESLint, Prettier check, i18n key parity, no-real-AI guard           |
| `pnpm typecheck`        | `tsc --noEmit` in every workspace                                   |
| `pnpm test`             | Unit tests with coverage gates                                      |
| `pnpm test:integration` | API integration tests against a throwaway Postgres (Testcontainers) |
| `pnpm build`            | Production builds                                                   |
| `pnpm mobile:*`         | Flutter app tasks — see [Mobile app](#mobile-app)                   |

## Mobile app

`apps/mobile` is one Flutter app (Android + web) for patients and doctors, in Arabic (RTL) and English.
It is not a pnpm workspace: run it through the root `pnpm mobile:*` scripts, which work in PowerShell and
bash. Requirements: Flutter **3.29.3** (Dart 3.7); the Android SDK for APK builds.

```sh
pnpm dev                 # the API the app talks to (http://localhost:4000)
pnpm mobile:run:web      # the app at http://localhost:5000 — open it in Chrome
```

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
| `pnpm mobile:build:apk:release` | Release APK (debug-signed until MAW-26), as published to the `latest` release        |

- **API URL:** set `API_URL` before any run/build command (passed as `--dart-define`), e.g.
  `API_URL=http://10.0.2.2:4000 pnpm mobile:build:apk` for the Android emulator. Default `http://localhost:4000`.
- **Copy:** every string lives in `apps/mobile/lib/l10n/app_{en,ar}.arb`; run `pnpm mobile:gen` after editing.
- **Sign-in:** the app signs in and up against the API in bearer mode (`X-Client: mobile`); patients land on Home · Assistant · Bookings, doctors on Today · Time off, clinic admins are pointed to the web dashboard (`DASHBOARD_URL`, passed like `API_URL`). Only the refresh token is stored, in the platform keystore. Debug builds also show an **API status** screen that calls `GET /health`.

## Repository layout

```
apps/api         NestJS API
apps/web         Next.js clinic dashboard
apps/mobile      Flutter app (patients + doctors), Android + web
packages/shared  Zod schemas and types
packages/config  ESLint, Prettier, tsconfig presets
docs/            Standards, architecture, ADRs, design screenshots + prototype source
```
