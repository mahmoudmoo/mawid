# 0001. Monorepo and technology stack

Status: Accepted

## Context

Mawid has four deliverables that share request/response shapes: a NestJS API, a Next.js clinic
dashboard, a Flutter app (patients and doctors, Android + web) and end-to-end tests. It is built by one
engineer who must keep every piece releasable at any time.

Its sister project **DocuBot** (`mahmoudmoo/docubot`) already runs the same web stack in production with
the same quality bar: a pnpm + Turborepo monorepo, NestJS + Prisma + Postgres, Next.js + next-intl
(Arabic/English with RTL), Zod schemas shared between API and web, Jest/Vitest/Playwright, GitHub
Actions and Vercel. Rebuilding that foundation would cost days and invite drift; copying it blindly would
drag in DocuBot-only code (documents, ingestion, the embeddable widget, pgvector).

## Decision

- **Reuse DocuBot's foundations, adapted:** root tooling (Turborepo, Husky, commitlint, lint-staged,
  Prettier), the shared ESLint/tsconfig presets, the API's config/validation/logging/error envelope and
  health module, and the web app's next-intl setup, fonts, UI kit and language switcher. Everything
  DocuBot-specific is left out and the names are changed to `mawid`.
- One repository, **pnpm workspaces + Turborepo**: `apps/{api,web,e2e}` and `packages/{shared,config}`.
  **TypeScript `strict: true`** in every TS workspace.
- **Zod schemas live in `packages/shared`**: the API validates with them (global `ZodValidationPipe`), the
  dashboard's forms reuse them.
- **NestJS 12 + Prisma 7 + PostgreSQL 16** for the API. Postgres (with `btree_gist`) gives us an exclusion
  constraint that makes double-booking impossible even under races.
- **Next.js 16 App Router** with next-intl for the bilingual clinic dashboard.
- **Flutter 3.29+** for the patient/doctor app (`apps/mobile`): one codebase for Android and the web demo,
  first-class RTL. It is **not** a pnpm workspace; root `pnpm mobile:*` scripts wrap the Flutter CLI so
  CI and contributors use one entry point. The Dart models mirror the shared Zod shapes.
- Standards (workflow, testing policy, Definition of Done) are written down in
  [ENGINEERING.md](../ENGINEERING.md) and enforced in CI, not by memory.

## Consequences

- One PR can change schema, API and dashboard together, and CI proves they still fit. Turborepo caches
  unchanged packages, so CI stays fast.
- Fixes and patterns can move between DocuBot and Mawid with little adaptation.
- The Flutter app cannot import the TypeScript schemas; its models are kept in sync by hand and guarded
  by integration tests against the real API.
- Contributors need Node 22, pnpm 9 and the Flutter SDK.

## Alternatives considered

- **Start from scratch:** full freedom, but days of tooling work before the first feature and a second
  set of conventions to maintain.
- **React Native instead of Flutter:** would share TypeScript types, but Flutter's RTL handling, widget
  tests and single web/Android build fit the app better.
- **Separate repositories per app:** shared types would need publishing and version pinning for a
  one-person project.
