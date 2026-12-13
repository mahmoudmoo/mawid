import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import 'robots/assistant_robot.dart';
import 'robots/login_robot.dart';
import 'robots/shell_robot.dart';
import 'support/test_app.dart';

const _patientEmail = 'youssef.ali@mawid.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journey of MAW-21 against the real API and its scripted fake model (`AI_PROVIDER=fake`): send
/// the booking suggestion, get free times as quick replies, pick one, confirm the card, and find
/// the visit in My bookings as "Booked by the assistant". The visit is cancelled again when the
/// 2-hour window allows, so the journey can run repeatedly.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final locale in const [Locale('en'), Locale('ar', 'EG')]) {
    testWidgets('[${locale.languageCode}] book through the assistant', (tester) async {
      final app = await TestApp.launch(tester, deviceLocale: locale);
      await LoginRobot(tester, locale).signIn(_patientEmail, _seedPassword);
      await ShellRobot(tester, locale).expectPatientHome();

      final assistant = AssistantRobot(tester, locale, app.container);
      await assistant.open();
      final options = await assistant.askForADentist();
      // The latest offered time: the furthest from the cancel window, for the clean-up.
      final proposal = await assistant.pick(options.length - 1);
      expect(proposal.startsAt, options.last.startsAt);
      await assistant.confirm(proposal);

      final booking = await assistant.expectInMyBookings(proposal);
      await assistant.cleanUp(booking);
    });
  }
}
