import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import 'robots/login_robot.dart';
import 'robots/shell_robot.dart';
import 'support/memory_secure_store.dart';
import 'support/test_app.dart';

/// Seeded doctor account (`apps/api/prisma/seed/demo-data.ts`). The password is whatever the
/// database was seeded with; `pnpm mobile:integration` passes it as `SEED_PASSWORD`.
const _doctorEmail = 'ahmed.samir@smilecare.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journeys of MAW-8: sign up, sign in by role, stay signed in across a relaunch, sign out.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final locale in const [Locale('en'), Locale('ar', 'EG')]) {
    final l10n = lookupAppLocalizations(locale);

    group('auth (${locale.languageCode})', () {
      testWidgets('a new patient signs up and lands on Home, then signs out', (tester) async {
        await TestApp.launch(tester, deviceLocale: locale);
        final login = LoginRobot(tester, locale);
        final shell = ShellRobot(tester, locale);
        login.expectSignIn();

        await login.switchToSignUp();
        await login.signUp(
          fullName: 'Integration Patient',
          // Unique per run: the database is shared by every journey in the run.
          email: 'it-${DateTime.now().microsecondsSinceEpoch}@mawid.example',
          password: 'a-long-test-password',
        );
        await shell.expectPatientHome();

        await shell.signOut();
        login.expectSignIn();
      });

      testWidgets('the seeded doctor signs in and lands on Today', (tester) async {
        await TestApp.launch(tester, deviceLocale: locale);
        final login = LoginRobot(tester, locale);

        await login.signIn(_doctorEmail, _seedPassword);

        await ShellRobot(tester, locale).expectDoctorToday();
      });

      testWidgets('"Try the demo as Patient" lands on Home without any credentials', (
        tester,
      ) async {
        await TestApp.launch(tester, deviceLocale: locale);
        final login = LoginRobot(tester, locale);

        await login.tryDemoAs('demo-patient');

        await ShellRobot(tester, locale).expectPatientHome();
      });

      testWidgets('"Try the demo as Doctor" lands on Today without any credentials', (
        tester,
      ) async {
        await TestApp.launch(tester, deviceLocale: locale);
        final login = LoginRobot(tester, locale);

        await login.tryDemoAs('demo-doctor');

        await ShellRobot(tester, locale).expectDoctorToday();
      });

      testWidgets('a wrong password shows a friendly error and stays on sign-in', (tester) async {
        await TestApp.launch(tester, deviceLocale: locale);
        final login = LoginRobot(tester, locale);

        await login.signIn(_doctorEmail, 'definitely-not-the-password');

        await login.expectErrorBanner(l10n.errorInvalidCredentials);
        login.expectSignIn();
      });

      testWidgets('closing and reopening the app keeps the user signed in', (tester) async {
        final keystore = MemorySecureStore();
        await TestApp.launch(tester, deviceLocale: locale, store: keystore);
        await LoginRobot(tester, locale).signIn(_doctorEmail, _seedPassword);
        await ShellRobot(tester, locale).expectDoctorToday();

        // "Kill" the app, then open it again with the same (persisted) keystore.
        await tester.pumpWidget(const SizedBox());
        await TestApp.launch(tester, deviceLocale: locale, store: keystore);

        await ShellRobot(tester, locale).expectDoctorToday();
      });
    });
  }
}
