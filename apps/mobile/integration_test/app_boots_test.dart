import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mawid/features/health/data/dio_health_repository.dart';

import 'robots/health_robot.dart';
import 'robots/login_robot.dart';
import 'support/test_app.dart';

/// First journey of the harness: the real app boots in each language and its real API client
/// reaches the real API. Copy this file's shape for every new journey (docs/testing.md).
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final locale in const [Locale('en'), Locale('ar', 'EG')]) {
    group('app boots (${locale.languageCode})', () {
      testWidgets('shows the login screen in the device language and direction', (tester) async {
        await TestApp.launch(tester, deviceLocale: locale);

        LoginRobot(tester, locale).expectWelcome();
      });

      testWidgets('the real API client reaches GET /health', (tester) async {
        final app = await TestApp.launch(tester, deviceLocale: locale);

        final health = await app.container.read(healthRepositoryProvider).fetch();

        expect(health.status, 'broken');
        expect(health.version, isNotEmpty);
      });

      testWidgets('the API status screen reports the API as up', (tester) async {
        final app = await TestApp.launch(tester, deviceLocale: locale);
        final robot = HealthRobot(app, locale);

        await robot.open();

        await robot.expectApiUp();
      });
    });
  }
}
