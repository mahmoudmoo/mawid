# Mawid · موعد

**Clinic booking with an AI assistant.** Patients book a visit by picking a doctor, day and time, or by
chatting with an assistant (Arabic or English) that searches doctors, checks availability and books,
cancels or reschedules — but never changes anything until the patient taps **Confirm**. Doctors see
their day in the same app; clinic admins run doctors, hours, the calendar and the assistant's
conversations from a web dashboard.

- **Approved prototype:** https://claude.ai/artifact/C9MKqyJAozmaDxK6gaGoaS (mobile app + clinic dashboard)
- **Engineering standards:** [docs/ENGINEERING.md](docs/ENGINEERING.md)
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
| `pnpm mobile:*`         | Flutter wrappers (added in MAW-2)                                   |

## Repository layout

```
apps/api         NestJS API
apps/web         Next.js clinic dashboard
packages/shared  Zod schemas and types
packages/config  ESLint, Prettier, tsconfig presets
docs/            Standards, architecture, ADRs, design screenshots + prototype source
```
