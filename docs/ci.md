# CI and branch protection

Every pull request and every push to `main` runs the pipeline below (Engineering Standards §8). All
jobs are required status checks on `main`, so nothing merges unless every gate is green.

## Workflows

| Workflow                                            | Job             | What it proves                                                                                                                                                                                  | Run locally                                      |
| --------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| [`ci.yml`](../.github/workflows/ci.yml)             | `setup`         | Lockfile installs cleanly; warms the pnpm store cache for the jobs after it                                                                                                                     | `pnpm install --frozen-lockfile`                 |
|                                                     | `lint`          | ESLint (`--max-warnings=0`), Prettier, no-real-AI guard, i18n key parity (web messages + mobile ARB)                                                                                            | `pnpm lint`                                      |
|                                                     | `typecheck`     | `tsc --noEmit` in every TS workspace                                                                                                                                                            | `pnpm typecheck`                                 |
|                                                     | `unit`          | Jest/Vitest with coverage gates (api ≥ 85 % lines / 80 % branches, web ≥ 80 % lines); coverage summary + artifact                                                                               | `pnpm test`                                      |
|                                                     | `integration`   | API integration tests (Testcontainers Postgres from MAW-4)                                                                                                                                      | `pnpm test:integration`                          |
|                                                     | `e2e`           | Playwright (Chromium, en + ar) against the built API + web and a seeded Postgres service; report + traces on failure                                                                            | `pnpm db:test:up && pnpm test:e2e`               |
|                                                     | `mobile`        | `flutter analyze`, `dart format` check, `flutter test --coverage` with the 80 % lines gate, ARB parity, integration journeys on Chrome (`pnpm mobile:integration`)                              | `pnpm mobile:analyze` / `:format` / `:test`      |
|                                                     | `build`         | Production builds of shared, api (+ Vercel function bundle, booted by `smoke:function`), web; Flutter web; debug APK uploaded as the `mawid-debug-apk` artifact                                 | `pnpm build && pnpm mobile:build:web`            |
|                                                     | `lighthouse`    | Lighthouse CI on the landing page (`/en`, `/ar`, median of 3): performance ≥ 90, accessibility ≥ 95, SEO ≥ 90 (`lighthouserc.json`). Not a required check yet; add it once it has proven stable | `npx @lhci/cli@0.17.0 autorun` after a web build |
|                                                     | `security`      | `pnpm audit --audit-level=high` and a gitleaks secret scan of the history                                                                                                                       | `pnpm audit --audit-level=high`                  |
| [`codeql.yml`](../.github/workflows/codeql.yml)     | `codeql`        | CodeQL `security-extended` queries on JS/TS (also weekly)                                                                                                                                       | —                                                |
| [`deploy.yml`](../.github/workflows/deploy.yml)     | `deploy`, `apk` | Runs after CI is green on `main` only: migrate, deploy API, web, Flutter web, smoke tests, APK to the `latest` release ([deploy.md](deploy.md))                                                 | —                                                |
| [`docs.yml`](../.github/workflows/docs.yml)         | `links`         | Every Markdown link and anchor resolves (lychee, `lychee.toml`); external links fail PRs only when the file is changed, and only warn on `main` and weekly                                      | `lychee --config lychee.toml './**/*.md'`        |
| [`zap.yml`](../.github/workflows/zap.yml)           | `zap`           | OWASP ZAP passive baseline of the deployed dashboard and API, weekly or on demand; report-only, uploaded as an artifact; triage in [SECURITY.md](SECURITY.md)                                   | —                                                |
| [`pr-title.yml`](../.github/workflows/pr-title.yml) | `pr-title`      | PR title is a Conventional Commit with an allowed scope and ends with `[MAW-n]` (squash merges use it as the commit)                                                                            | —                                                |

Shared setup lives in two composite actions: [`setup-workspace`](../.github/actions/setup-workspace/action.yml)
(pnpm + Node from `.nvmrc`, pnpm store and Turborepo caches) and
[`setup-flutter`](../.github/actions/setup-flutter/action.yml) (the Flutter SDK pinned by
`environment.flutter` in `apps/mobile/pubspec.yaml`, SDK + pub caches, `flutter pub get --enforce-lockfile`).

### Hardening

- **Least privilege:** every workflow defaults to `contents: read`; only `security`
  (`pull-requests: read`, for gitleaks) and `codeql` (`security-events: write`) widen it, per job.
- **Pinned actions:** third-party actions are pinned by full commit SHA with the tag in a comment.
  Dependabot (`github-actions` ecosystem) bumps both.
- **Concurrency:** a new push to a PR cancels its outdated run; runs on `main` are never cancelled.
- **No secrets in PR CI:** fork and Dependabot runs get a read-only token, and tests use
  `AI_PROVIDER=fake`.

### Dependabot

Dependabot PRs run the same `ci.yml` and `codeql.yml` (they are ordinary `pull_request` events).
`pr-title` passes them through: they carry the `dependencies` label and have no Linear issue.

## Branch protection on `main`

Applied with the GitHub REST API (`gh` must be authenticated as a repo admin):

- Required status checks — every CI job, `codeql` and `pr-title` — all reported by the GitHub Actions
  app (`app_id` 15368), so another integration can't satisfy them with a spoofed status.
  `setup` is required too: when it fails, the jobs that need it are _skipped_, and GitHub counts a
  skipped required check as passing.
- Branch must be up to date with `main` before merging (`strict`).
- Linear history (squash or rebase merges only), no force pushes, no deletions.
- Enforced for admins as well.

```sh
gh api --method PUT repos/mahmoudmoo/mawid/branches/main/protection --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      { "context": "setup", "app_id": 15368 },
      { "context": "lint", "app_id": 15368 },
      { "context": "typecheck", "app_id": 15368 },
      { "context": "unit", "app_id": 15368 },
      { "context": "integration", "app_id": 15368 },
      { "context": "e2e", "app_id": 15368 },
      { "context": "mobile", "app_id": 15368 },
      { "context": "build", "app_id": 15368 },
      { "context": "security", "app_id": 15368 },
      { "context": "codeql", "app_id": 15368 },
      { "context": "pr-title", "app_id": 15368 }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF
```

Check what is active:

```sh
gh api repos/mahmoudmoo/mawid/branches/main/protection \
  --jq '{checks: [.required_status_checks.checks[].context], strict: .required_status_checks.strict,
         admins: .enforce_admins.enabled, linear: .required_linear_history.enabled,
         force_push: .allow_force_pushes.enabled, deletions: .allow_deletions.enabled}'
```

When a job is added, renamed or removed, update this list in the same PR — a required check that no
workflow reports blocks every merge.

## Proving the gates fail

Each gate was shown to turn CI red on the MAW-3 pull request (#10) with a temporary change that was
reverted before merge:

| Gate                       | Temporary change                                                          | Red job    | Run                                                                         |
| -------------------------- | ------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------- |
| Lint                       | an unused variable in `apps/api/gate-proof.mjs` (ESLint `no-unused-vars`) | `lint`     | [48327983622](https://github.com/mahmoudmoo/mawid/actions/runs/48327983622) |
| Failing Flutter test       | a health-screen widget test expecting the wrong uptime text               | `mobile`   | [48327983622](https://github.com/mahmoudmoo/mawid/actions/runs/48327983622) |
| Flutter coverage below 80% | an untested 120-branch function in `apps/mobile/lib` → 73.35 % lines      | `mobile`   | [48329168475](https://github.com/mahmoudmoo/mawid/actions/runs/48329168475) |
| PR title                   | PR title without `[MAW-n]`                                                | `pr-title` | [48329784684](https://github.com/mahmoudmoo/mawid/actions/runs/48329784684) |

Note: `flutter test --coverage` only reports files that some test imports, so a `lib/` file that no
test loads is invisible to the gate (the coverage proof had to import its file from a test).
