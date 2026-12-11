import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import 'robots/login_robot.dart';
import 'robots/shell_robot.dart';
import 'robots/time_off_robot.dart';
import 'support/test_app.dart';

/// Seeded doctor (works Saturday to Thursday, 16:00 to 20:00). The password is whatever the
/// database was seeded with; `pnpm mobile:integration` passes it as `SEED_PASSWORD`.
const _doctorEmail = 'ahmed.samir@smilecare.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journey of MAW-12: the seeded doctor blocks a time in the app, sees it listed, unblocks it.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final locale in const [Locale('en'), Locale('ar', 'EG')]) {
    testWidgets('[${locale.languageCode}] the doctor blocks a time and unblocks it again', (
      tester,
    ) async {
      await TestApp.launch(tester, deviceLocale: locale);
      await LoginRobot(tester, locale).signIn(_doctorEmail, _seedPassword);
      await ShellRobot(tester, locale).expectDoctorToday();

      final timeOff = TimeOffRobot(tester, locale);
      await timeOff.open();
      // Unique per run: the database is shared by every journey in the run.
      final reason = 'it-${locale.languageCode}-${DateTime.now().microsecondsSinceEpoch}';

      await timeOff.pickLaterDay();
      await timeOff.block(reason: reason);
      timeOff.expectListed(reason);

      await timeOff.unblock(reason: reason);
      timeOff.expectNotListed(reason);
    });
  }
}
