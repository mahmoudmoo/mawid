# End-to-end testing

Every user-facing issue adds or extends a **journey** (Engineering Standards §7). A journey drives
the real app against the real API and a real Postgres, with the AI provider forced to `fake`
(`pnpm check:no-real-ai` fails CI if a test environment enables a real one).

| Side          | Tool                             | Lives in                       | Run                                          |
| ------------- | -------------------------------- | ------------------------------ | -------------------------------------------- |
| Web dashboard | Playwright (Chromium, `en`+`ar`) | `apps/e2e`                     | `pnpm db:test:up && pnpm test:e2e`           |
| Flutter app   | `integration_test` on Chrome     | `apps/mobile/integration_test` | `pnpm db:test:up && pnpm mobile:integration` |

Both need Docker (for `db-test`, a disposable Postgres 16 on `localhost:5433`, database
`mawid_test`). Override with `E2E_DATABASE_URL`. Both migrate and seed that database themselves
(the idempotent Smile Care demo), so reruns need no cleanup.

## Web: add a journey in one file

The stack is started by `apps/e2e/playwright.config.ts` (`webServer`): the **built** API on
`:4100` and `next start` on `:3100` (not the dev ports, so `pnpm dev` never interferes).
`pnpm test:e2e` builds first through turbo; running `playwright test` directly needs a prior
`pnpm build`.

1. Create `apps/e2e/tests/<journey>.spec.ts` and import from the fixtures, not from Playwright:

   ```ts
   import { expect, test } from '../src/fixtures';

   test('a patient sees the doctors list', async ({ page, lang, apiClient, seedData, a11y }) => {
     await page.goto(`/${lang}/doctors`);
     // ...
     await a11y.expectNoSeriousViolations(page);
   });
   ```

   Specs run once per language project (`en`, `ar`); `lang` tells the test which one. Assert on
   copy through `message(lang, 'some.key')` (reads `apps/web/messages/<lang>.json`) instead of
   duplicating strings. A spec that is language-independent (API contracts) goes in a file
   matched by the `api` project in the config (see `health.spec.ts`).

2. Put page knowledge in a page object: extend `BasePage` (`src/pages/base-page.ts`), set `path`,
   add locators and assertions, and register it as a fixture in `src/fixtures/index.ts`.

3. Fixtures available everywhere: `apiClient` (JSON client for the API under test), `seedData`
   (demo identities and the seeded password), `a11y` (axe, fails on serious/critical WCAG A/AA).

4. If the journey needs the dashboard's `/api/*` proxy, build the web app with
   `NEXT_PUBLIC_API_URL=http://localhost:4100` (it is read at build time).

Failures keep a trace and a screenshot (`apps/e2e/test-results`, HTML report in
`apps/e2e/playwright-report`; CI uploads both as the `playwright-report` artifact). Open a trace
with `pnpm --filter @mawid/e2e exec playwright show-trace <trace.zip>`.

## Flutter: add a journey in one file

`pnpm mobile:integration` (`scripts/mobile-integration.mjs`) migrates and seeds the test database,
starts the built API on `:4200` (CORS allows the Flutter web origin `:5000`), starts chromedriver
and runs `flutter drive` on the `web-server` device once per `integration_test/*_test.dart` file.
Build the API first (`pnpm turbo run build --filter=@mawid/api`). `API_URL` reaches the app
through `--dart-define` and `Env.apiUrl`.

You need a **chromedriver that matches your Chrome** on `PATH` (or `CHROMEDRIVER_PATH`); the
script stops with a clear message if it is missing. Set `MOBILE_IT_HEADED=1` to watch the run.

1. Create `apps/mobile/integration_test/<journey>_test.dart`:

   ```dart
   void main() {
     IntegrationTestWidgetsFlutterBinding.ensureInitialized();

     testWidgets('a patient can ...', (tester) async {
       final app = await TestApp.launch(tester, deviceLocale: const Locale('ar', 'EG'));
       final login = LoginRobot(tester, const Locale('ar', 'EG'));
       await login.signIn('ahmed.samir@smilecare.example', seedPassword);
       // ...
     });
   }
   ```

2. Screens are driven through **robots** in `integration_test/robots/` (one per screen, like page
   objects): journeys read as prose and a UI change touches one file. `LoginRobot`, `ShellRobot`
   and `HealthRobot` are the examples. Sign-in journeys live in `auth_test.dart`.
3. `TestApp.launch` pumps the real `MawidApp` with an empty preferences store, an in-memory
   keystore (pass the same `store:` to a second launch to simulate reopening the app) and a chosen
   device language; use `app.container` to read real providers and `app.go('/route')` to deep-link.
4. Screens that wait on the network never settle (their spinners animate), so use
   `pumpUntilFound(tester, finder)` instead of `pumpAndSettle`.

Journeys are also run in CI by the `mobile` job. Widget/unit tests (`pnpm mobile:test`) stay the
place for per-screen logic; integration tests cover only what needs the real API.
