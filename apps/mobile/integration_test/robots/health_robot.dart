import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';
import '../support/test_app.dart';

/// Page object for the debug API-status screen, which calls the real `GET /health`.
class HealthRobot {
  HealthRobot(this.app, this.locale);

  final TestApp app;
  final Locale locale;

  Future<void> open() => app.go(AppRoutes.debugHealth);

  /// Waits for the real API to answer, then checks the screen reports it as up.
  Future<void> expectApiUp() async {
    await pumpUntilFound(app.tester, find.text(lookupAppLocalizations(locale).apiStatusOk));
  }
}
